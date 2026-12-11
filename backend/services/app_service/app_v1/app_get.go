package app_v1

import (
	"context"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// appGetColumns is the list's row — the app, its icon URL, its newest version — plus Cara pakai, which only AppGet reads.
const appGetColumns = appListColumns + `, apps.usage`

// AppGet reads one app for its detail page (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *who sees it*): the
// list's row — icon, newest version with its uploader, version count — and its Cara pakai (`usage`), which no other
// read fills.
//
// WHO SEES IT is exactly AppList's rule, from the SAME code: viewOf decides the view by the scoped team's type (a
// monitor refused) and view.apps narrows the query — the one SQL fragment the list reads — so Root in the root team sees
// every app and anyone else only an app ticked for the scoped team's type that has a version, or a built-in connector
// ticked for it (the-mcp-is-a-built-in-app). An app the view does not
// show answers NOT_FOUND, never PERMISSION_DENIED: a hidden app's existence does not leak. One query for the app and
// its newest version (the list's LEFT JOIN), one names ask.
func (s *Service) AppGet(
	ctx context.Context,
	req *connect.Request[appv1.AppGetRequest],
) (*connect.Response[appv1.AppGetResponse], error) {
	msg := req.Msg

	v, err := s.viewOf(ctx, msg.GetTeamId())
	if err != nil {
		return nil, err
	}

	if v.none() {
		return nil, appNotFound()
	}

	var rows []appListRow

	err = v.apps(s.db.WithContext(ctx).Table("apps")).
		Select(appGetColumns).
		Joins("LEFT JOIN app_versions lv ON lv.id = apps.latest_version_id").
		Where("apps.id = ?", msg.GetAppId()).
		Limit(1).
		Scan(&rows).
		Error
	if err != nil {
		return nil, internal(err)
	}

	if len(rows) == 0 {
		return nil, appNotFound()
	}

	row := &rows[0]
	latest := row.latest()

	names, err := s.namesOf(ctx, []*app_service_models.AppVersion{latest})
	if err != nil {
		return nil, err
	}

	var newest *appv1.AppVersion
	if latest != nil {
		newest = versionToProto(latest, names)
	}

	app := appToProto(&row.App, newest)
	app.Usage = row.Usage

	return connect.NewResponse(&appv1.AppGetResponse{App: app}), nil
}
