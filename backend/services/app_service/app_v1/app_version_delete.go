package app_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppVersionDelete deletes one version and its file — Root alone, any version, the newest included: the one before it
// becomes the newest (the decision's *deleting a version* row). NOT_FOUND for an unknown version.
//
// THE ORDER (files first, then rows; no row lock held across a store call):
//
//  1. read the version, delete its file (AppFileDelete — idempotent, so a retry after a failure finds the row still
//     there and deletes again);
//  2. one transaction: take the app row (FOR UPDATE — the lock every version write holds), delete the version, recompute
//     the app's newest version and count from what is left.
func (s *Service) AppVersionDelete(
	ctx context.Context,
	req *connect.Request[appv1.AppVersionDeleteRequest],
) (*connect.Response[appv1.AppVersionDeleteResponse], error) {
	err := requireRoot(ctx)
	if err != nil {
		return nil, err
	}

	db := s.db.WithContext(ctx)

	var versions []app_service_models.AppVersion

	err = db.
		Where("id = ?", req.Msg.GetVersionId()).
		Limit(1).
		Find(&versions).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(versions) == 0 {
		return nil, versionNotFound()
	}

	version := versions[0]

	err = s.files.AppFileDelete(ctx, version.DocumentID)
	if err != nil {
		return nil, internal(err)
	}

	err = db.Transaction(func(tx *gorm.DB) error {
		app, err := lockApp(tx, version.AppID)
		if err != nil {
			return err
		}

		// The app was deleted meanwhile, and the version with it.
		if app == nil {
			return nil
		}

		err = tx.
			Where("id = ?", version.ID).
			Delete(&app_service_models.AppVersion{}).
			Error
		if err != nil {
			return err
		}

		return recomputeNewest(tx, app.ID)
	})
	if err != nil {
		return nil, internal(err)
	}

	return connect.NewResponse(&appv1.AppVersionDeleteResponse{}), nil
}
