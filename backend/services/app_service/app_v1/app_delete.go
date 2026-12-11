package app_v1

import (
	"context"
	"slices"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppDelete deletes an app with every version, every version's file and its icon's file — Root alone (the decision's
// *deleting an app* row; the icon: apps-get-a-detail-page-an-icon-and-a-markdown-guide). NOT_FOUND for an unknown app.
// A BUILT-IN CONNECTOR is never deleted (the-mcp-is-a-built-in-app, *what Root may change*): FAILED_PRECONDITION before
// anything — file or row — is touched, so every database keeps it. Its kind is written once by the migration that made
// it and never changed, so the check needs no lock.
//
// THE ORDER (files first, then rows; no row lock held across a store call):
//
//  1. collect the versions' files and the icon, and delete them (AppFileDelete / AppIconDelete — idempotent, so a retry
//     after a failure finds the rows still there and deletes again);
//  2. in one transaction: take the app row (FOR UPDATE — a version create and an update wait on it), re-read its
//     versions' files and its icon (one set between 1 and 2 is LATE), and delete the app — its versions go with it (ON
//     DELETE CASCADE);
//  3. after the commit, delete the late files.
//
// A version create that waited on the lock finds the app gone and deletes its own file (AppVersionCreate), so neither a
// version row nor a live file is left behind.
func (s *Service) AppDelete(
	ctx context.Context,
	req *connect.Request[appv1.AppDeleteRequest],
) (*connect.Response[appv1.AppDeleteResponse], error) {
	err := requireRoot(ctx)
	if err != nil {
		return nil, err
	}

	appID := req.Msg.GetAppId()
	db := s.db.WithContext(ctx)

	app, err := findApp(db, appID)
	if err != nil {
		return nil, err
	}

	if app == nil {
		return nil, appNotFound()
	}

	if app.IsConnector() {
		return nil, connectorKept()
	}

	files, err := versionFiles(db, appID)
	if err != nil {
		return nil, err
	}

	err = s.files.AppFileDelete(ctx, files...)
	if err != nil {
		return nil, internal(err)
	}

	icons := iconsOf(app)

	err = s.files.AppIconDelete(ctx, icons...)
	if err != nil {
		return nil, internal(err)
	}

	var late, lateIcons []string

	err = db.Transaction(func(tx *gorm.DB) error {
		locked, err := lockApp(tx, appID)
		if err != nil {
			return err
		}

		// Deleted meanwhile by another call: its files went with it.
		if locked == nil {
			return nil
		}

		now, err := versionFiles(tx, appID)
		if err != nil {
			return err
		}

		for _, file := range now {
			if !slices.Contains(files, file) {
				late = append(late, file)
			}
		}

		for _, icon := range iconsOf(locked) {
			if !slices.Contains(icons, icon) {
				lateIcons = append(lateIcons, icon)
			}
		}

		return tx.
			Where("id = ?", appID).
			Delete(&app_service_models.App{}).
			Error
	})
	if err != nil {
		return nil, internal(err)
	}

	err = s.files.AppFileDelete(ctx, late...)
	if err != nil {
		return nil, internal(err)
	}

	err = s.files.AppIconDelete(ctx, lateIcons...)
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&appv1.AppDeleteResponse{}), nil
}

// iconsOf is the app's icon file as a list — none or one.
func iconsOf(app *app_service_models.App) []string {
	if app.IconDocumentID == nil {
		return nil
	}

	return []string{*app.IconDocumentID}
}

// versionFiles is every file an app's versions hold.
func versionFiles(db *gorm.DB, appID uint64) ([]string, error) {
	var files []string

	err := db.
		Model(&app_service_models.AppVersion{}).
		Where("app_id = ?", appID).
		Order("id").
		Pluck("document_id", &files).
		Error
	if err != nil {
		return nil, internal(err)
	}

	return files, nil
}
