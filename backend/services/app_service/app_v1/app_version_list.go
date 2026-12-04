package app_v1

import (
	"context"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppVersionList pages an app's history, newest first (the decision's *the history* row) — shown to everyone who sees
// the app, each version with its note, date and uploader. NOT_FOUND when the app is not shown to the caller: another
// team type's app, or one with no version for anyone but Root in the root team.
//
// The count and the page read ONE scope — the app's rows on the history index (app_versions_history).
func (s *Service) AppVersionList(
	ctx context.Context,
	req *connect.Request[appv1.AppVersionListRequest],
) (*connect.Response[appv1.AppVersionListResponse], error) {
	msg := req.Msg
	page := msg.GetPage()

	v, err := s.viewOf(ctx, msg.GetTeamId())
	if err != nil {
		return nil, err
	}

	if v.none() {
		return nil, appNotFound()
	}

	db := s.db.WithContext(ctx)

	app, err := findApp(db, msg.GetAppId())
	if err != nil {
		return nil, err
	}

	if app == nil || !v.shows(app) {
		return nil, appNotFound()
	}

	history := func() *gorm.DB {
		return db.
			Model(&app_service_models.AppVersion{}).
			Where("app_id = ?", app.ID)
	}

	var total int64

	err = history().
		Count(&total).
		Error
	if err != nil {
		return nil, internal(err)
	}

	var versions []*app_service_models.AppVersion

	err = history().
		Order("created_at DESC, id DESC").
		Offset(pageOffset(page)).
		Limit(int(page.GetLimit())).
		Find(&versions).
		Error
	if err != nil {
		return nil, internal(err)
	}

	names, err := s.namesOf(ctx, versions)
	if err != nil {
		return nil, err
	}

	items := make([]*appv1.AppVersion, 0, len(versions))
	for _, version := range versions {
		items = append(items, versionToProto(version, names))
	}

	return connect.NewResponse(&appv1.AppVersionListResponse{
		Items:    items,
		PageInfo: pageInfo(page, total),
	}), nil
}
