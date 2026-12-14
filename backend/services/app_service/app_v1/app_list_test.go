package app_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// listWorld is one app per corner of the matrix: ticked Root, Selling, Warehouse, all three — each with a version — and
// one ticked all three with NO version yet.
func listWorld(t *testing.T) *world {
	t.Helper()

	w := newWorld(t, san_testdb.DB(t))

	rootApp := w.app(t, "Root Tool", showRoot)
	w.version(t, rootApp.GetId(), "1.0.0", "doc-l1")

	sellingApp := w.app(t, "Seller Tool", showSelling)
	w.version(t, sellingApp.GetId(), "1.0.0", "doc-l2")

	warehouseApp := w.app(t, "Gudang Tool", showWarehouse)
	w.version(t, warehouseApp.GetId(), "1.0.0", "doc-l3")

	everyone := w.app(t, "San Warehouse Extension", showRoot, showSelling, showWarehouse)
	w.version(t, everyone.GetId(), "1.0.0", "doc-l4")
	w.version(t, everyone.GetId(), "1.1.0", "doc-l5")

	w.app(t, "Draft", showRoot, showSelling, showWarehouse)

	return w
}

// WHAT EACH CALLER SEES — by the SCOPED TEAM'S TYPE, never the role (*what a team sees*, *what Root sees*): Root in the
// root team sees every app, the no-version draft first; the root team's Administrator what is ticked Root with a
// version; every selling role the Selling ticks; every warehouse role the Warehouse ticks; Root acting INSIDE a selling
// team the selling view; an admin-type or unknown team nothing.
func TestAppList_EachTeamTypeSeesItsTicks(t *testing.T) {
	w := listWorld(t)

	selling := []string{"San Warehouse Extension", "Seller Tool"}
	warehouse := []string{"San Warehouse Extension", "Gudang Tool"}

	cases := []struct {
		who   string
		scope uint64
		role  role_basev1.Role
		want  []string
	}{
		{"Root in the root team", rootTeam, role_basev1.Role_ROLE_ROOT, []string{"Draft", "San Warehouse Extension", "Gudang Tool", "Seller Tool", "Root Tool"}},
		{"the root team's Administrator", rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR, []string{"San Warehouse Extension", "Root Tool"}},
		{"a selling owner", sellingTeam, role_basev1.Role_ROLE_SELLING_OWNER, selling},
		{"a selling admin", sellingTeam, role_basev1.Role_ROLE_SELLING_ADMIN, selling},
		{"a selling CS", sellingTeam, role_basev1.Role_ROLE_SELLING_CS, selling},
		{"a warehouse owner", warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_OWNER, warehouse},
		{"a warehouse admin", warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_ADMIN, warehouse},
		{"warehouse staff", warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF, warehouse},
		{"Root acting inside a selling team", sellingTeam, role_basev1.Role_ROLE_UNSPECIFIED, selling},
		{"Root acting inside a warehouse", warehouseTeam, role_basev1.Role_ROLE_UNSPECIFIED, warehouse},
		{"Root acting inside the admin team", adminTeam, role_basev1.Role_ROLE_UNSPECIFIED, []string{}},
		{"an unknown team", unknownTeam, role_basev1.Role_ROLE_UNSPECIFIED, []string{}},
	}

	for _, c := range cases {
		res := w.list(t, as(rootUser, c.scope, c.role), "")

		got := names(res.GetItems())
		if len(got) != len(c.want) || res.GetPageInfo().GetTotalItems() != uint64(len(c.want)) {
			t.Fatalf("%s sees %v (total %d), want %v", c.who, got, res.GetPageInfo().GetTotalItems(), c.want)
		}

		for i := range got {
			if got[i] != c.want[i] {
				t.Fatalf("%s sees %v, want %v (newest version first)", c.who, got, c.want)
			}
		}
	}
}

// A ROW CARRIES ITS NEWEST VERSION — the version, its date and uploader — and its count, read with the row.
func TestAppList_ARowCarriesItsNewestVersion(t *testing.T) {
	w := listWorld(t)

	items := w.list(t, as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), "extension").GetItems()
	if len(items) != 1 {
		t.Fatalf("search 'extension' = %v", names(items))
	}

	latest := items[0].GetLatestVersion()
	if latest.GetVersion() != "1.1.0" || latest.GetUploadedByName() != "Root" || latest.GetUploadedAtUnix() == 0 ||
		latest.GetFilename() != "san-extension.zip" || items[0].GetVersionCount() != 2 {
		t.Fatalf("row = %+v — want 1.1.0 by Root, 2 versions", items[0])
	}

	if len(items[0].GetShowTo()) != 3 || items[0].GetDescription() != "" {
		t.Fatalf("row = %+v — want its three ticks", items[0])
	}
}

// THE SEARCH reads the name in any case, its wildcards literal; the PAGE pages the same set the count counts.
func TestAppList_SearchAndPage(t *testing.T) {
	w := listWorld(t)

	tools := names(w.list(t, root(), "TOOL").GetItems())
	if len(tools) != 3 {
		t.Fatalf("search TOOL = %v, want the three tools", tools)
	}

	wildcard := names(w.list(t, root(), "%").GetItems())
	if len(wildcard) != 0 {
		t.Fatalf("search %% = %v, want none — a wildcard is a character", wildcard)
	}

	res, err := w.svc.AppList(root(), connect.NewRequest(&appv1.AppListRequest{
		TeamId: rootTeam, Page: &commonv1.CommonPagination{Page: 2, Limit: 2},
	}))
	if err != nil {
		t.Fatalf("AppList page 2: %v", err)
	}

	info := res.Msg.GetPageInfo()
	got := names(res.Msg.GetItems())

	if len(got) != 2 || got[0] != "Gudang Tool" || info.GetTotalItems() != 5 || info.GetTotalPage() != 3 || info.GetCurrentPage() != 2 {
		t.Fatalf("page 2 = %v, info %+v — want [Gudang Tool, Seller Tool] of 5 in 3 pages", got, info)
	}
}

// THE ADMIN TEAM MONITORING a selling or warehouse team is refused — the apps are not its to read.
func TestAppList_AMonitorIsRefused(t *testing.T) {
	w := listWorld(t)

	for _, scope := range []uint64{sellingTeam, warehouseTeam} {
		_, err := w.svc.AppList(monitor(scope), connect.NewRequest(&appv1.AppListRequest{
			TeamId: scope, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
		}))
		wantCode(t, "a monitor", err, connect.CodePermissionDenied)
	}
}
