package document_v1

import (
	"context"
	"errors"
	"io"
	"net/http"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_service_models"
)

// AppIconInfo is what the app service copies onto an app when Root sets its icon: the icon's stable PUBLIC URL (an
// <img src>, signed once by the signer's PublicURL at confirm time, as a profile picture's), its type and its size.
type AppIconInfo struct {
	PublicURL string
	MimeType  string
	SizeBytes int64
}

// The two typed answers AppIcon gives for an id that is not a usable icon — the app service turns either into
// INVALID_ARGUMENT, nothing written.
var (
	// ErrAppIconNotFound: no CONFIRMED document of the root team has the id — a pending upload, another team's file,
	// an id nothing holds. Wrapped in a NotFound.
	ErrAppIconNotFound = errors.New("no confirmed app icon has this id — upload it again")
	// ErrNotAnAppIcon: the id is a confirmed document of the root team, but of another type (an app's version file, a
	// general document). Wrapped in an InvalidArgument.
	ErrNotAnAppIcon = errors.New("the document is not an app icon")
)

// The app icons' door (apps-get-a-detail-page-an-icon-and-a-markdown-guide), beside the app files' (app_file.go): Root
// uploads an icon as a PUBLIC APP_ICON of the root team (RequestUpload refuses anyone else, and anything but a PNG,
// JPEG or WebP up to 1 MiB), and the APP SERVICE reads and deletes it through the two methods below — Go methods reached
// in-process through the composition root, never RPCs. Public, so no signing: anyone holding the URL opens the image.

// AppIcon answers what a confirmed app icon is, for the app service to check an icon before it sets it on an app
// (AppCreate / AppUpdate): its public URL, type and size. A NotFound wrapping ErrAppIconNotFound for anything but an
// ACTIVE document of the root team; an InvalidArgument wrapping ErrNotAnAppIcon for one of another type.
func (s *Service) AppIcon(ctx context.Context, documentID string) (AppIconInfo, error) {
	var docs []document_service_models.Document

	err := s.db.
		WithContext(ctx).
		Select("id", "resource_type", "object_key", "public_url", "mime_type", "size_bytes").
		Where("id = ? AND team_id = ? AND status = ?", documentID, san_auth.RootTeamID, statusActive).
		Limit(1).
		Find(&docs).
		Error
	if err != nil {
		return AppIconInfo{}, connect.NewError(connect.CodeInternal, err)
	}

	if len(docs) == 0 {
		return AppIconInfo{}, connect.NewError(connect.CodeNotFound, ErrAppIconNotFound)
	}

	doc := docs[0]

	if doc.ResourceType != resourceAppIcon {
		return AppIconInfo{}, connect.NewError(connect.CodeInvalidArgument, ErrNotAnAppIcon)
	}

	publicURL := doc.PublicURL
	if publicURL == "" {
		publicURL = s.signer.PublicURL(doc.ObjectKey)
	}

	return AppIconInfo{PublicURL: publicURL, MimeType: doc.MimeType, SizeBytes: doc.SizeBytes}, nil
}

// AppIconDelete deletes app icons — each stored object (its thumbnail too) and its row — when Root replaces or removes
// an app's icon, or deletes the app. AppFileDelete GENERALISED (deleteRootTeamFiles), not copied: only an `app_icon` of
// the root team is touched — any other id is skipped, so an app's version file can never be deleted as an icon — files
// first, then the rows, idempotent, no lock held across a store call.
func (s *Service) AppIconDelete(ctx context.Context, documentIDs ...string) error {
	return s.deleteRootTeamFiles(ctx, resourceAppIcon, documentIDs)
}

// sniffBytes is how much of a landed file http.DetectContentType reads.
const sniffBytes = 512

// requireLandedContentType holds a type's own content types (requireContentType) on the bytes that landed — today only
// an app icon's: its first bytes must sniff as a PNG, JPEG or WebP whatever type the browser declared. InvalidArgument
// for anything else; every other type passes unread.
func (s *Service) requireLandedContentType(doc document_service_models.Document) error {
	if doc.ResourceType != resourceAppIcon {
		return nil
	}

	src, err := s.store.Open(doc.ObjectKey)
	if err != nil {
		return connect.NewError(connect.CodeFailedPrecondition, errors.New("the file was not uploaded to storage"))
	}
	defer src.Close()

	head := make([]byte, sniffBytes)

	n, err := io.ReadFull(src, head)
	if err != nil && !errors.Is(err, io.ErrUnexpectedEOF) && !errors.Is(err, io.EOF) {
		return connect.NewError(connect.CodeInternal, err)
	}

	return requireContentType(doc.ResourceType, http.DetectContentType(head[:n]))
}
