package app_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppList pages the apps the scoped team sees (the decision's *what a team sees* / *what Root sees* rows): Root in the
// root team every app, an app with no version first; any other caller the apps ticked for the scoped team's type with
// at least one version, and the built-in connectors ticked for it, which have none (the-mcp-is-a-built-in-app). The
// connectors first (*its place in the list*), then newest version first, then the newest created (appOrder). Each row
// carries its newest version, read in the SAME query (the row's latest_version_id), and one names ask serves the whole
// page.
//
// The count and the page read ONE scope (appScope) — a team's view on its own partial index (apps_<type>_list).
func (s *Service) AppList(
	ctx context.Context,
	req *connect.Request[appv1.AppListRequest],
) (*connect.Response[appv1.AppListResponse], error) {
	msg := req.Msg
	page := msg.GetPage()

	v, err := s.viewOf(ctx, msg.GetTeamId())
	if err != nil {
		return nil, err
	}

	pattern := likePattern(msg.GetQ())
	db := s.db.WithContext(ctx)

	appScope := func() *gorm.DB {
		query := v.apps(db.Table("apps"))
		if pattern != "" {
			query = query.Where("apps.name ILIKE ?", pattern)
		}

		return query
	}

	var total int64

	err = appScope().
		Count(&total).
		Error
	if err != nil {
		return nil, internal(err)
	}

	var rows []appListRow

	err = appScope().
		Select(appListColumns).
		Joins("LEFT JOIN app_versions lv ON lv.id = apps.latest_version_id").
		Order(appOrder).
		Offset(pageOffset(page)).
		Limit(int(page.GetLimit())).
		Scan(&rows).
		Error
	if err != nil {
		return nil, internal(err)
	}

	latest := make([]*app_service_models.AppVersion, 0, len(rows))
	for i := range rows {
		latest = append(latest, rows[i].latest())
	}

	names, err := s.namesOf(ctx, latest)
	if err != nil {
		return nil, err
	}

	items := make([]*appv1.App, 0, len(rows))

	for i := range rows {
		var newest *appv1.AppVersion
		if latest[i] != nil {
			newest = versionToProto(latest[i], names)
		}

		items = append(items, appToProto(&rows[i].App, newest))
	}

	return connect.NewResponse(&appv1.AppListResponse{
		Items:    items,
		PageInfo: pageInfo(page, total),
	}), nil
}

// appColumns is an app row WITHOUT its Cara pakai (`usage`, up to 5000 characters): a page of apps never reads the
// guides — only AppGet adds the column (appGetColumns).
const appColumns = `apps.id, apps.name, apps.description, apps.kind, apps.key, apps.show_root, apps.show_selling,
	apps.show_warehouse, apps.latest_version_id, apps.latest_version_at, apps.version_count, apps.icon_document_id,
	apps.icon_url, apps.created_by_id, apps.created_at, apps.updated_at`

// appListColumns is an app row and its newest version's columns, read in one query.
const appListColumns = appColumns + `,
	lv.id AS lv_id, lv.version AS lv_version, lv.note AS lv_note, lv.filename AS lv_filename,
	lv.size_bytes AS lv_size_bytes, lv.created_by_id AS lv_created_by_id, lv.created_at AS lv_created_at`

// appListRow is one row of the list's query: the app, and its newest version when it has one.
type appListRow struct {
	app_service_models.App

	LvID          *uint64    `gorm:"column:lv_id"`
	LvVersion     *string    `gorm:"column:lv_version"`
	LvNote        *string    `gorm:"column:lv_note"`
	LvFilename    *string    `gorm:"column:lv_filename"`
	LvSizeBytes   *int64     `gorm:"column:lv_size_bytes"`
	LvCreatedByID *uint64    `gorm:"column:lv_created_by_id"`
	LvCreatedAt   *time.Time `gorm:"column:lv_created_at"`
}

// latest is the row's newest version, or nil.
func (r *appListRow) latest() *app_service_models.AppVersion {
	if r.LvID == nil {
		return nil
	}

	return &app_service_models.AppVersion{
		ID:          *r.LvID,
		AppID:       r.ID,
		Version:     deref(r.LvVersion),
		Note:        deref(r.LvNote),
		Filename:    deref(r.LvFilename),
		SizeBytes:   deref(r.LvSizeBytes),
		CreatedByID: deref(r.LvCreatedByID),
		CreatedAt:   deref(r.LvCreatedAt),
	}
}

func deref[T any](value *T) T {
	var zero T
	if value == nil {
		return zero
	}

	return *value
}
