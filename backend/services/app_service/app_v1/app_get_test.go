package app_v1_test

import (
	"context"
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// AppGet — the detail page's read (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *who sees it*): whoever sees
// the app in the list sees its page, from the same rule; anyone else gets NOT_FOUND.

func (w *world) get(ctx context.Context, appID uint64) (*appv1.App, error) {
	res, err := w.svc.AppGet(ctx, connect.NewRequest(&appv1.AppGetRequest{TeamId: san_auth.GetScope(ctx), AppId: appID}))
	if err != nil {
		return nil, err
	}

	return res.Msg.GetApp(), nil
}

// THE PAGE carries the list's row — icon, newest version with its uploader, count — and Cara pakai, which the list
// leaves "" for the same app.
func TestAppGet_FillsCaraPakaiTheListLeavesOut(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	app := w.appWithIcon(t, "Ext", "icon-1", showSelling)
	w.version(t, app.GetId(), "1.0", "doc-1")
	newest := w.version(t, app.GetId(), "1.1", "doc-2")

	selling := as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS)

	got, err := w.get(selling, app.GetId())
	if err != nil {
		t.Fatalf("AppGet: %v", err)
	}

	if got.GetUsage() != "## Pasang\n\n1. Unduh\n2. Muat" || got.GetIconUrl() != app.GetIconUrl() || got.GetIconUrl() == "" ||
		got.GetVersionCount() != 2 || got.GetLatestVersion().GetId() != newest.GetId() ||
		got.GetLatestVersion().GetUploadedByName() != "Root" || got.GetName() != "Ext" {
		t.Fatalf("AppGet = %+v — want the guide, the icon, 2 versions with 1.1 newest by Root", got)
	}

	listed := w.list(t, selling, "").GetItems()
	if len(listed) != 1 || listed[0].GetUsage() != "" || listed[0].GetIconUrl() != got.GetIconUrl() {
		t.Fatalf("listed %+v — want the same row with NO guide", listed)
	}
}

// WHO SEES IT — exactly the list's rule, by the scoped team's type: an app ticked for another type, an app with no
// version (for anyone but Root in the root team), an unknown id, an admin or unknown team: NOT_FOUND, never
// PERMISSION_DENIED, so a hidden app's existence does not leak. A monitor is refused as AppList refuses it.
func TestAppGet_SeenByWhoeverSeesItInTheList(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	sellerOnly := w.app(t, "Seller Only", showSelling)
	w.version(t, sellerOnly.GetId(), "1.0", "doc-s")
	warehouseOnly := w.app(t, "Warehouse Only", showWarehouse)
	w.version(t, warehouseOnly.GetId(), "1.0", "doc-w")
	rootTicked := w.app(t, "Root Ticked", showRoot)
	w.version(t, rootTicked.GetId(), "1.0", "doc-r")
	draft := w.app(t, "Draft", showRoot, showSelling, showWarehouse)

	for _, c := range []struct {
		who   string
		ctx   context.Context
		shown map[uint64]bool
	}{
		{"Root in the root team", root(), map[uint64]bool{sellerOnly.GetId(): true, warehouseOnly.GetId(): true, rootTicked.GetId(): true, draft.GetId(): true}},
		{"the root team's Administrator", administrator(), map[uint64]bool{rootTicked.GetId(): true}},
		{"a selling CS", as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), map[uint64]bool{sellerOnly.GetId(): true}},
		{"Root acting in a selling team", as(rootUser, sellingTeam, role_basev1.Role_ROLE_UNSPECIFIED), map[uint64]bool{sellerOnly.GetId(): true}},
		{"a warehouse staff", as(241_012, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), map[uint64]bool{warehouseOnly.GetId(): true}},
		{"the admin team in its own team", as(241_099, adminTeam, role_basev1.Role_ROLE_ADMIN_OWNER), map[uint64]bool{}},
		{"an unknown team", as(241_013, unknownTeam, role_basev1.Role_ROLE_SELLING_OWNER), map[uint64]bool{}},
	} {
		listed := map[uint64]bool{}

		res, err := w.svc.AppList(c.ctx, connect.NewRequest(&appv1.AppListRequest{
			TeamId: san_auth.GetScope(c.ctx), Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
		}))
		if err != nil {
			t.Fatalf("%s · AppList: %v", c.who, err)
		}

		for _, app := range res.Msg.GetItems() {
			listed[app.GetId()] = true
		}

		for _, appID := range []uint64{sellerOnly.GetId(), warehouseOnly.GetId(), rootTicked.GetId(), draft.GetId(), 9_999_999} {
			got, err := w.get(c.ctx, appID)

			if listed[appID] != c.shown[appID] {
				t.Fatalf("%s · app %d: the list shows it = %v, the case says %v", c.who, appID, listed[appID], c.shown[appID])
			}

			if c.shown[appID] {
				if err != nil || got.GetId() != appID {
					t.Errorf("%s · AppGet(%d): %v — want it, as the list shows it", c.who, appID, err)
				}

				continue
			}

			if connect.CodeOf(err) != connect.CodeNotFound {
				t.Errorf("%s · AppGet(%d): %v — want NotFound (hidden, never PermissionDenied)", c.who, appID, err)
			}
		}
	}

	_, err := w.get(monitor(sellingTeam), sellerOnly.GetId())
	wantCode(t, "the admin team monitoring a selling team", err, connect.CodePermissionDenied)
}
