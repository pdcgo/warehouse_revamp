package app_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// AN UPDATE REPLACES THE APP WHOLE — name, description, ticks — and answers it with its newest version. Renaming an app
// to its own name in another case is no clash.
func TestAppUpdate_ReplacesWhole(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showRoot, showSelling)
	newest := w.version(t, app.GetId(), "1.0.0", "doc-u1")

	res, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: app.GetId(), Name: " EXTENSION ", Description: "How to install", ShowTo: []teamv1.TeamType{showWarehouse},
	}))
	if err != nil {
		t.Fatalf("AppUpdate: %v", err)
	}

	got := res.Msg.GetApp()
	if got.GetName() != "EXTENSION" || got.GetDescription() != "How to install" {
		t.Fatalf("app = %+v — want the new name and description", got)
	}

	ticks := got.GetShowTo()
	if len(ticks) != 1 || ticks[0] != showWarehouse {
		t.Fatalf("show_to = %v — want the ticks replaced by [WAREHOUSE]", ticks)
	}

	if got.GetLatestVersion().GetId() != newest.GetId() || got.GetLatestVersion().GetUploadedByName() != "Root" || got.GetVersionCount() != 1 {
		t.Fatalf("latest = %+v count %d — want the newest version kept", got.GetLatestVersion(), got.GetVersionCount())
	}
}

// A TICK TAKEN OFF HOLDS FROM THE NEXT READ (*a change of ticks*): the selling team no longer lists the app, reads its
// history or gets a new link; the warehouse it is now shown to does.
func TestAppUpdate_ATickTakenOffHoldsFromTheNextRead(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showSelling)
	version := w.version(t, app.GetId(), "1.0.0", "doc-u2")
	seller := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	if len(w.list(t, seller, "").GetItems()) != 1 {
		t.Fatalf("the selling team does not see its app before the change")
	}

	_, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: app.GetId(), Name: "Extension", ShowTo: []teamv1.TeamType{showWarehouse},
	}))
	if err != nil {
		t.Fatalf("AppUpdate: %v", err)
	}

	items := w.list(t, seller, "").GetItems()
	if len(items) != 0 {
		t.Fatalf("the selling team still lists %v", names(items))
	}

	_, err = w.svc.AppVersionList(seller, connect.NewRequest(&appv1.AppVersionListRequest{
		TeamId: sellingTeam, AppId: app.GetId(), Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	wantCode(t, "the history after the tick went", err, connect.CodeNotFound)
	wantRefusal(t, err, "app_not_found")

	_, err = w.svc.AppVersionDownloadUrl(seller, connect.NewRequest(&appv1.AppVersionDownloadUrlRequest{
		TeamId: sellingTeam, VersionId: version.GetId(),
	}))
	wantCode(t, "a new link after the tick went", err, connect.CodeNotFound)
	wantRefusal(t, err, "version_not_found")

	warehouse := as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF)
	if len(w.list(t, warehouse, "").GetItems()) != 1 {
		t.Fatalf("the warehouse does not see the app it is now shown to")
	}
}

// REFUSALS: the Administrator and anyone but Root; an unknown app; a name another app holds, whatever the case; a blank
// name; no tick. Nothing changes.
func TestAppUpdate_Refusals(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.app(t, "Extension", showRoot)
	w.app(t, "Other", showRoot)

	update := func(ctxName string, req *appv1.AppUpdateRequest, code connect.Code) {
		t.Helper()

		ctx := root()
		if ctxName == "administrator" {
			ctx = administrator()
		}

		_, err := w.svc.AppUpdate(ctx, connect.NewRequest(req))
		wantCode(t, ctxName+" "+req.GetName(), err, code)
	}

	update("administrator", &appv1.AppUpdateRequest{AppId: app.GetId(), Name: "By admin", ShowTo: []teamv1.TeamType{showRoot}}, connect.CodePermissionDenied)
	update("root", &appv1.AppUpdateRequest{AppId: 9_999_999, Name: "Nobody", ShowTo: []teamv1.TeamType{showRoot}}, connect.CodeNotFound)
	update("root", &appv1.AppUpdateRequest{AppId: app.GetId(), Name: "oTHER", ShowTo: []teamv1.TeamType{showRoot}}, connect.CodeAlreadyExists)
	update("root", &appv1.AppUpdateRequest{AppId: app.GetId(), Name: " ", ShowTo: []teamv1.TeamType{showRoot}}, connect.CodeInvalidArgument)
	update("root", &appv1.AppUpdateRequest{AppId: app.GetId(), Name: "No tick"}, connect.CodeInvalidArgument)

	got := names(w.list(t, root(), "").GetItems())
	if len(got) != 2 || got[0] != "Other" || got[1] != "Extension" {
		t.Fatalf("apps = %v — want both unchanged", got)
	}
}
