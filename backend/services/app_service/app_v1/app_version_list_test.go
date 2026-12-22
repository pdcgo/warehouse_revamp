package app_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// THE HISTORY (*the history*): every version, newest first, each with its version, note, date and uploader — shown to
// everyone who sees the app, and paged.
func TestAppVersionList_NewestFirst(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	w.version(t, app.GetId(), "1.0.0", "doc-h1")
	w.version(t, app.GetId(), "1.1.0", "doc-h2")
	w.version(t, app.GetId(), "2.0.0", "doc-h3")

	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	res, err := w.svc.AppVersionList(seller, connect.NewRequest(&appv1.AppVersionListRequest{
		TeamId: sellingTeam, AppId: app.GetId(), Page: &commonv1.CommonPagination{Page: 1, Limit: 2},
	}))
	if err != nil {
		t.Fatalf("AppVersionList: %v", err)
	}

	items := res.Msg.GetItems()
	if len(items) != 2 || items[0].GetVersion() != "2.0.0" || items[1].GetVersion() != "1.1.0" {
		t.Fatalf("page 1 = %+v — want 2.0.0, 1.1.0", items)
	}

	if items[0].GetNote() != "what changed" || items[0].GetUploadedByName() != "Root" || items[0].GetUploadedAtUnix() == 0 {
		t.Fatalf("row = %+v — want its note, uploader and date", items[0])
	}

	info := res.Msg.GetPageInfo()
	if info.GetTotalItems() != 3 || info.GetTotalPage() != 2 {
		t.Fatalf("page info = %+v — want 3 in 2 pages", info)
	}
}

// AN APP THE CALLER MAY NOT SEE IS NOT FOUND: another team type's app, an app with no version for anyone but Root in the
// root team, an unknown app; the admin team monitoring is refused. Root in the root team reads an empty history.
func TestAppVersionList_NotShownIsNotFound(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	sellingApp := w.app(t, "Seller Tool", showSelling)
	w.version(t, sellingApp.GetId(), "1.0.0", "doc-h4")

	draft := w.app(t, "Draft", showRoot)

	page := &commonv1.CommonPagination{Page: 1, Limit: 20}

	for _, c := range []struct {
		who   string
		scope uint64
		role  role_basev1.Role
		appID uint64
	}{
		{"a warehouse, a selling app", warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_OWNER, sellingApp.GetId()},
		{"the Administrator, a selling app", rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR, sellingApp.GetId()},
		{"the Administrator, a draft", rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR, draft.GetId()},
		{"a seller, an unknown app", sellingTeam, role_basev1.Role_ROLE_SELLING_OWNER, 9_999_999},
		{"Root inside the admin team", adminTeam, role_basev1.Role_ROLE_UNSPECIFIED, sellingApp.GetId()},
	} {
		_, err := w.svc.AppVersionList(as(rootUser, c.scope, c.role), connect.NewRequest(&appv1.AppVersionListRequest{
			TeamId: c.scope, AppId: c.appID, Page: page,
		}))
		wantCode(t, c.who, err, connect.CodeNotFound)
		wantRefusal(t, err, "app_not_found")
	}

	_, err := w.svc.AppVersionList(monitor(sellingTeam), connect.NewRequest(&appv1.AppVersionListRequest{
		TeamId: sellingTeam, AppId: sellingApp.GetId(), Page: page,
	}))
	wantCode(t, "a monitor", err, connect.CodePermissionDenied)

	res, err := w.svc.AppVersionList(root(), connect.NewRequest(&appv1.AppVersionListRequest{
		TeamId: rootTeam, AppId: draft.GetId(), Page: page,
	}))
	if err != nil || len(res.Msg.GetItems()) != 0 || res.Msg.GetPageInfo().GetTotalItems() != 0 {
		t.Fatalf("Root's draft history = %v (%v) — want an empty page", res, err)
	}
}
