package app_v1

import (
	"context"
	"errors"
	"log/slog"
	"strings"

	"connectrpc.com/connect"

	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// The icon and Cara pakai the writes share (apps-get-a-detail-page-an-icon-and-a-markdown-guide).

var (
	errNotAppIcon   = errors.New("the icon is not a confirmed app icon of the root team — upload it again")
	errIconTaken    = errors.New("this icon is already another app's")
	errIconBothWays = errors.New("an update either replaces the icon or removes it, not both")
)

// iconDeleteFailed is the log line of a replaced icon's file that could not be deleted.
const iconDeleteFailed = "deleting a replaced app icon failed — its file is left in storage"

// icon is an app's icon as the row keeps it: document_service's id and its public URL. The zero value is none.
type icon struct {
	documentID *string
	url        string
}

// iconOf checks a named icon with document_service (AppIcon) BEFORE any row is written — no lock is held across the
// call: a confirmed app icon of the root team gives its public URL; anything else (a pending upload, an app's version
// file, another type, an id nothing holds) is INVALID_ARGUMENT, and the caller writes nothing.
func (s *Service) iconOf(ctx context.Context, documentID string) (icon, error) {
	info, err := s.files.AppIcon(ctx, documentID)
	if err != nil {
		code := connect.CodeOf(err)
		if code == connect.CodeNotFound || code == connect.CodeInvalidArgument {
			return icon{}, connect.NewError(connect.CodeInvalidArgument, errNotAppIcon)
		}

		return icon{}, internal(err)
	}

	return icon{documentID: &documentID, url: info.PublicURL}, nil
}

// iconTaken answers whether another app than appID holds the icon — what tells a taken icon from a taken name when the
// insert or update trips a unique index (appID 0 = any app).
func (s *Service) iconTaken(ctx context.Context, documentID string, appID uint64) (bool, error) {
	var held int64

	err := s.db.
		WithContext(ctx).
		Model(&app_service_models.App{}).
		Where("icon_document_id = ? AND id <> ?", documentID, appID).
		Count(&held).
		Error
	if err != nil {
		return false, internal(err)
	}

	return held > 0, nil
}

// alreadyExists answers a write a unique index refused: the icon is another app's, or else the name is taken.
func (s *Service) alreadyExists(ctx context.Context, newIcon icon, appID uint64) error {
	if newIcon.documentID != nil {
		taken, err := s.iconTaken(ctx, *newIcon.documentID, appID)
		if err != nil {
			return err
		}

		if taken {
			return connect.NewError(connect.CodeAlreadyExists, errIconTaken)
		}
	}

	return connect.NewError(connect.CodeAlreadyExists, errNameTaken)
}

// dropReplacedIcon deletes an icon's file once the app row that held it has COMMITTED without it (a replace or a
// remove). Run after the transaction, never inside it: the row already names the new icon (or none), so a failed delete
// is logged and leaves an unreferenced file — it never fails the write Root just made. An icon some app holds again by
// now (a request naming it on another app) is kept.
func (s *Service) dropReplacedIcon(ctx context.Context, documentID string) {
	held, err := s.iconTaken(ctx, documentID, 0)
	if err != nil {
		slog.WarnContext(ctx, iconDeleteFailed, slog.String("document_id", documentID), slog.String("err", err.Error()))

		return
	}

	if held {
		return
	}

	err = s.files.AppIconDelete(ctx, documentID)
	if err != nil {
		slog.WarnContext(ctx, iconDeleteFailed, slog.String("document_id", documentID), slog.String("err", err.Error()))
	}
}

// usageOf is Cara pakai as stored: as typed, or "" when it holds only blanks (the screen then draws no guide block).
func usageOf(usage string) string {
	if strings.TrimSpace(usage) == "" {
		return ""
	}

	return usage
}
