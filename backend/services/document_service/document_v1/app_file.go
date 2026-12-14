package document_v1

import (
	"context"
	"fmt"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/docstore"
	"github.com/pdcgo/warehouse_revamp/backend/services/document_service/document_service_models"
)

// AppFileInfo is what the app service copies onto a version when Root creates it: the file's own name, its stored
// size and the type the browser declared.
type AppFileInfo struct {
	Filename  string
	SizeBytes int64
	MimeType  string
}

// The app files' door (root-publishes-apps-and-the-teams-download-them): Root uploads a version's file as a private
// APP_FILE of the root team (RequestUpload refuses anyone else), and the APP SERVICE — once it has checked that the
// caller's team type is ticked on the app — reads, signs and deletes it through the three methods below. They are Go
// methods reached in-process through the composition root, like LabelURL — NOT RPCs: no browser can call them, and no
// request names a file another team may open.
//
// ⚠ NARROW ON PURPOSE, as LabelURL is: only an `app_file`, only of the ROOT TEAM, and — for AppFile and AppFileURL —
// only an ACTIVE (confirmed) one. Anything else answers NotFound, exactly as GetDownloadUrl does, so a payment proof,
// a receipt or another team's file can never be read, signed or deleted through here. No `document_shares` row is
// written: "every selling team, including ones made later" and a tick taken off are the app service's rules, which a
// share (one team per call, never withdrawn) cannot express.

// AppFile answers what a confirmed app file is, for the app service to check a version's file before it records it
// (AppVersionCreate). NotFound for anything but an active `app_file` of the root team — another type, another team, a
// pending upload, an id nothing holds.
func (s *Service) AppFile(ctx context.Context, documentID string) (AppFileInfo, error) {
	doc, err := s.activeAppFile(ctx, documentID)
	if err != nil {
		return AppFileInfo{}, err
	}

	return AppFileInfo{Filename: doc.Filename, SizeBytes: doc.SizeBytes, MimeType: doc.MimeType}, nil
}

// AppFileURL signs a short-lived link to a confirmed app file, for the app service once it has checked the caller may
// download the version (the team type is ticked, or Root). The link carries downloadName as the file's name — the app
// service passes `<app name>-<version>.<ext>` — so it downloads as that (a-download-keeps-its-files-name); an empty
// name keeps the file's own. The same gate as AppFile: NotFound for anything but an active `app_file` of the root team.
func (s *Service) AppFileURL(ctx context.Context, documentID, downloadName string) (url string, expiresAt time.Time, err error) {
	doc, err := s.activeAppFile(ctx, documentID)
	if err != nil {
		return "", time.Time{}, err
	}

	if downloadName == "" {
		downloadName = doc.Filename
	}

	expiresAt = time.Now().Add(s.cfg.URLTTL)

	return s.signer.SignedGetURL(doc.ObjectKey, downloadName), expiresAt, nil
}

// AppFileDelete deletes app files — each stored object and its row — when Root deletes a version or an app, or when a
// version create is refused after the upload. Only an `app_file` of the root team is touched: any other id (another
// type, another team, one nothing holds) is skipped, never deleted. A pending upload is deleted too.
//
// The FILES go first, then the rows, as ProfilePictureErase does: a file that fails to delete stops the call with its
// row still in place, so a retry finds it again; a file already gone is not an error (the store ignores a missing key).
// The reverse order would leave a 50 MB file no row points to. Every key the row may have is removed — the object where
// it is now, its incoming and asset keys (a pending upload's bytes sit under incoming/) and a thumbnail if any.
//
// Idempotent: a second call finds no row and does nothing. No lock is held across a store call — the rows are read
// without one, and deleted in one transaction after every file is gone.
func (s *Service) AppFileDelete(ctx context.Context, documentIDs ...string) error {
	return s.deleteRootTeamFiles(ctx, resourceAppFile, documentIDs)
}

// deleteRootTeamFiles is AppFileDelete's body for any one type the root team keeps for its apps — `app_file` (a
// version's file) or `app_icon` (AppIconDelete): only documents of THAT type in the root team are touched, files first,
// then the rows, idempotent.
func (s *Service) deleteRootTeamFiles(ctx context.Context, resourceText string, documentIDs []string) error {
	if len(documentIDs) == 0 {
		return nil
	}

	var docs []document_service_models.Document

	err := s.db.
		WithContext(ctx).
		Select("id", "team_id", "object_key", "filename", "thumbnail_key").
		Where("id IN ? AND team_id = ? AND resource_type = ?", documentIDs, san_auth.RootTeamID, resourceText).
		Find(&docs).
		Error
	if err != nil {
		return connect.NewError(connect.CodeInternal, err)
	}

	if len(docs) == 0 {
		return nil
	}

	ids := make([]string, 0, len(docs))

	for _, doc := range docs {
		for _, key := range appFileKeys(doc) {
			err = s.store.Delete(key)
			if err != nil {
				return connect.NewError(connect.CodeInternal, fmt.Errorf("deleting an %s: %w", resourceText, err))
			}
		}

		ids = append(ids, doc.ID)
	}

	// A share of an app file (Root may share a team-1 file like any other) is held by its share rows (ON DELETE
	// RESTRICT); it goes with the file.
	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		err := tx.
			Where("document_id IN ?", ids).
			Delete(&document_service_models.DocumentShare{}).
			Error
		if err != nil {
			return err
		}

		return tx.
			Where("id IN ? AND team_id = ? AND resource_type = ?", ids, san_auth.RootTeamID, resourceText).
			Delete(&document_service_models.Document{}).
			Error
	})
	if err != nil {
		return connect.NewError(connect.CodeInternal, err)
	}

	return nil
}

// activeAppFile is the one gate the read seams share: an ACTIVE `app_file` of the ROOT TEAM, else NotFound.
func (s *Service) activeAppFile(ctx context.Context, documentID string) (document_service_models.Document, error) {
	var docs []document_service_models.Document

	err := s.db.
		WithContext(ctx).
		Select("id", "object_key", "filename", "size_bytes", "mime_type").
		Where("id = ? AND team_id = ? AND resource_type = ? AND status = ?",
			documentID, san_auth.RootTeamID, resourceAppFile, statusActive).
		Limit(1).
		Find(&docs).
		Error
	if err != nil {
		return document_service_models.Document{}, connect.NewError(connect.CodeInternal, err)
	}

	if len(docs) == 0 {
		return document_service_models.Document{}, notFound()
	}

	return docs[0], nil
}

// appFileKeys is every object key one app file may have in the store, each once: where the row says it is now, its
// incoming key (a pending upload) and its asset key (a confirmed one), and its thumbnail if it has one.
func appFileKeys(doc document_service_models.Document) []string {
	candidates := []string{
		doc.ObjectKey,
		objectKey(docstore.IncomingPrefix, doc.TeamID, doc.ID, doc.Filename),
		objectKey(docstore.AssetPrefix, doc.TeamID, doc.ID, doc.Filename),
		doc.ThumbnailKey,
	}

	keys := make([]string, 0, len(candidates))
	seen := make(map[string]bool, len(candidates))

	for _, key := range candidates {
		if key == "" || seen[key] {
			continue
		}

		seen[key] = true
		keys = append(keys, key)
	}

	return keys
}
