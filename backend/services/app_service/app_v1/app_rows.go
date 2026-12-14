package app_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// The rows the RPCs share — the app read and lock, the newest-version recompute, the orphan file sweep.

// findApp reads one app, or nil when no app has the id.
func findApp(db *gorm.DB, appID uint64) (*app_service_models.App, error) {
	var apps []app_service_models.App

	err := db.
		Where("id = ?", appID).
		Limit(1).
		Find(&apps).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(apps) == 0 {
		return nil, nil
	}

	return &apps[0], nil
}

// lockApp takes the app row (`SELECT … FOR UPDATE`) inside a version write's transaction — the one lock every version
// write holds, so two writes on one app's versions run one after the other and its newest version and count stay true.
// nil when the app is gone (deleted meanwhile).
func lockApp(tx *gorm.DB, appID uint64) (*app_service_models.App, error) {
	var apps []app_service_models.App

	err := tx.
		Clauses(clause.Locking{Strength: "UPDATE"}).
		Where("id = ?", appID).
		Limit(1).
		Find(&apps).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(apps) == 0 {
		return nil, nil
	}

	return &apps[0], nil
}

// newestOf recomputes an app's newest version — the first row of its history (created_at DESC, id DESC) — and its
// count, from what the table holds. Run under the app row lock.
const newestOf = `
UPDATE apps
SET (latest_version_id, latest_version_at) = (
        SELECT v.id, v.created_at
        FROM app_versions v
        WHERE v.app_id = apps.id
        ORDER BY v.created_at DESC, v.id DESC
        LIMIT 1
    ),
    version_count = (SELECT count(*) FROM app_versions v WHERE v.app_id = apps.id),
    updated_at = now()
WHERE id = ?`

func recomputeNewest(tx *gorm.DB, appID uint64) error {
	err := tx.
		Exec(newestOf, appID).
		Error
	if err != nil {
		return internal(err)
	}

	return nil
}

// latestOf reads an app's newest version with its uploader's name — nil when it has none.
func (s *Service) latestOf(ctx context.Context, app *app_service_models.App) (*appv1.AppVersion, error) {
	if app.LatestVersionID == nil {
		return nil, nil
	}

	var versions []*app_service_models.AppVersion

	err := s.db.
		WithContext(ctx).
		Where("id = ?", *app.LatestVersionID).
		Limit(1).
		Find(&versions).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(versions) == 0 {
		return nil, nil
	}

	names, err := s.namesOf(ctx, versions)
	if err != nil {
		return nil, err
	}

	return versionToProto(versions[0], names), nil
}

// dropOrphan deletes a refused version's uploaded file — unless a version holds it (a second create naming a file that
// is already a version must never take that version's file). No row lock is held: it runs after the transaction.
func (s *Service) dropOrphan(ctx context.Context, documentID string) error {
	held, err := s.fileHeld(ctx, documentID)
	if err != nil {
		return err
	}

	if held {
		return nil
	}

	err = s.files.AppFileDelete(ctx, documentID)
	if err != nil {
		return internal(err)
	}

	return nil
}

// fileHeld answers whether a version holds the file.
func (s *Service) fileHeld(ctx context.Context, documentID string) (bool, error) {
	var held int64

	err := s.db.
		WithContext(ctx).
		Model(&app_service_models.AppVersion{}).
		Where("document_id = ?", documentID).
		Count(&held).
		Error
	if err != nil {
		return false, internal(err)
	}

	return held > 0, nil
}

func appNotFound() error {
	return connect.NewError(connect.CodeNotFound, errAppNotFound)
}

func versionNotFound() error {
	return connect.NewError(connect.CodeNotFound, errVersionNotFound)
}

var (
	errConnectorKept       = errors.New("a built-in app is never deleted")
	errConnectorNoVersions = errors.New("a built-in app has no versions")
)

// connectorKept refuses deleting a built-in connector (the-mcp-is-a-built-in-app): every database keeps it.
func connectorKept() error {
	return connect.NewError(connect.CodeFailedPrecondition, errConnectorKept)
}

// connectorNoVersions refuses uploading or deleting a version of a built-in connector (the-mcp-is-a-built-in-app).
func connectorNoVersions() error {
	return connect.NewError(connect.CodeFailedPrecondition, errConnectorNoVersions)
}
