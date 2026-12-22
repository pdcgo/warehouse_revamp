package app_v1_test

import (
	"testing"

	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
)

// THE BUILT-IN CONNECTOR (the-mcp-is-a-built-in-app): a second kind of app — no file and no versions — shown to its ticked
// team types WITHOUT a version, first in every list, never deleted, never given a version; Root edits it as any app.
// app_service 00003 makes the real one (key `mcp`, TestMigration00003_TheMCPApp); newWorld empties `apps`, so these
// tests put their own connector in the test's transaction, as the migration's INSERT does.

const mcpName = "Agen AI (MCP)"

// connector inserts a built-in connector as a migration does — kind `connector`, its key, no version, made by no one.
func (w *world) connector(t *testing.T, key, name string, show ...teamv1.TeamType) uint64 {
	t.Helper()

	var root, selling, warehouse bool

	for _, teamType := range show {
		switch teamType {
		case showRoot:
			root = true
		case showSelling:
			selling = true
		case showWarehouse:
			warehouse = true
		}
	}

	var id uint64

	err := w.db.
		Raw(`INSERT INTO apps (kind, key, name, description, show_root, show_selling, show_warehouse, usage, created_by_id)
			VALUES ('connector', ?, ?, 'Hubungkan agen.', ?, ?, ?, '## Cara pakai', 0) RETURNING id`,
			key, name, root, selling, warehouse).
		Scan(&id).
		Error
	if err != nil {
		t.Fatalf("insert connector %q: %v", key, err)
	}

	return id
}

// connectorWorld is listWorld's apps plus the MCP connector, ticked every type.
func connectorWorld(t *testing.T) (*world, uint64) {
	t.Helper()

	w := listWorld(t)
	mcp := w.connector(t, "mcp", mcpName, showRoot, showSelling, showWarehouse)

	return w, mcp
}

// AppList — EVERY TEAM TYPE ticked sees the connector although it has no version, FIRST; an uploaded app with no version
// (the Draft) stays Root's alone; the admin team and an unknown team still see nothing.
func TestAppList_AConnectorIsShownToItsTypesWithoutAVersionFirst(t *testing.T) {
	w, _ := connectorWorld(t)
	// A draft made AFTER the connector (as every draft is after the migration's row) still comes after it for Root.
	w.app(t, "Later Draft", showRoot)

	selling := []string{mcpName, "San Warehouse Extension", "Seller Tool"}
	warehouse := []string{mcpName, "San Warehouse Extension", "Gudang Tool"}

	cases := []struct {
		who   string
		scope uint64
		role  role_basev1.Role
		want  []string
	}{
		{"Root in the root team", rootTeam, role_basev1.Role_ROLE_ROOT, []string{mcpName, "Later Draft", "Draft", "San Warehouse Extension", "Gudang Tool", "Seller Tool", "Root Tool"}},
		{"the root team's Administrator", rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR, []string{mcpName, "San Warehouse Extension", "Root Tool"}},
		{"a selling CS", sellingTeam, role_basev1.Role_ROLE_SELLING_CS, selling},
		{"a selling owner", sellingTeam, role_basev1.Role_ROLE_SELLING_OWNER, selling},
		{"warehouse staff", warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF, warehouse},
		{"Root acting inside a selling team", sellingTeam, role_basev1.Role_ROLE_UNSPECIFIED, selling},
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
				t.Fatalf("%s sees %v, want %v (the connector first)", c.who, got, c.want)
			}
		}
	}
}

// AppList — A ROW SAYS WHAT IT IS: the connector's kind CONNECTOR and key `mcp`, no newest version, no count; every
// uploaded app's kind DOWNLOAD and key "".
func TestAppList_ARowCarriesItsKindAndKey(t *testing.T) {
	w, mcp := connectorWorld(t)

	for _, app := range w.list(t, as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), "").GetItems() {
		if app.GetId() == mcp {
			if app.GetKind() != appv1.AppKind_APP_KIND_CONNECTOR || app.GetKey() != "mcp" || app.GetLatestVersion() != nil ||
				app.GetVersionCount() != 0 || len(app.GetShowTo()) != 3 || app.GetUsage() != "" {
				t.Fatalf("the connector's row = %+v — want CONNECTOR `mcp`, no version, three ticks, no guide in a list", app)
			}

			continue
		}

		if app.GetKind() != appv1.AppKind_APP_KIND_DOWNLOAD || app.GetKey() != "" {
			t.Fatalf("%s: kind %v key %q — want DOWNLOAD and no key", app.GetName(), app.GetKind(), app.GetKey())
		}
	}

	made := w.app(t, "Fresh Tool", showRoot)
	if made.GetKind() != appv1.AppKind_APP_KIND_DOWNLOAD || made.GetKey() != "" {
		t.Fatalf("AppCreate answered kind %v key %q — want DOWNLOAD, no key", made.GetKind(), made.GetKey())
	}
}

// AppList — ITS TICKS STILL DECIDE: a connector ticked Selling alone is not a warehouse's, nor the root team's
// Administrator's; the count and the page both hold it, and the search reads its name.
func TestAppList_AConnectorFollowsItsTicksCountAndSearch(t *testing.T) {
	w := listWorld(t)
	w.connector(t, "seller_link", "Seller Link", showSelling)

	if got := names(w.list(t, as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), "").GetItems()); len(got) != 2 {
		t.Fatalf("a warehouse sees %v — want only its two uploaded apps", got)
	}

	if got := names(w.list(t, administrator(), "").GetItems()); len(got) != 2 {
		t.Fatalf("the Administrator sees %v — want only the two Root-ticked apps with a version", got)
	}

	if got := names(w.list(t, as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), "link").GetItems()); len(got) != 1 || got[0] != "Seller Link" {
		t.Fatalf("search 'link' = %v", got)
	}

	res, err := w.svc.AppList(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), connect.NewRequest(&appv1.AppListRequest{
		TeamId: sellingTeam, Page: &commonv1.CommonPagination{Page: 2, Limit: 2},
	}))
	if err != nil {
		t.Fatalf("AppList page 2: %v", err)
	}

	got := names(res.Msg.GetItems())
	if len(got) != 1 || got[0] != "Seller Tool" || res.Msg.GetPageInfo().GetTotalItems() != 3 || res.Msg.GetPageInfo().GetTotalPage() != 2 {
		t.Fatalf("page 2 = %v, info %+v — want [Seller Tool] of 3 in 2 pages (the connector counted)", got, res.Msg.GetPageInfo())
	}
}

// AppGet — whoever the connector is ticked for reads its page with its guide, its kind and key; a type it is not ticked
// for gets NOT_FOUND. Its history is an empty page, never NOT_FOUND.
func TestAppGet_AConnectorReadsLikeAnyAppItIsShown(t *testing.T) {
	w := listWorld(t)
	link := w.connector(t, "seller_link", "Seller Link", showSelling)

	got, err := w.svc.AppGet(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), connect.NewRequest(&appv1.AppGetRequest{
		TeamId: sellingTeam, AppId: link,
	}))
	if err != nil {
		t.Fatalf("AppGet(connector) as a selling CS: %v", err)
	}

	app := got.Msg.GetApp()
	if app.GetKind() != appv1.AppKind_APP_KIND_CONNECTOR || app.GetKey() != "seller_link" || app.GetUsage() != "## Cara pakai" ||
		app.GetLatestVersion() != nil {
		t.Fatalf("AppGet = %+v — want the connector, its key and its guide, no version", app)
	}

	_, err = w.svc.AppGet(as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), connect.NewRequest(&appv1.AppGetRequest{
		TeamId: warehouseTeam, AppId: link,
	}))
	wantCode(t, "a warehouse reading a Selling-only connector", err, connect.CodeNotFound)
	wantRefusal(t, err, "app_not_found")

	history, err := w.svc.AppVersionList(as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), connect.NewRequest(&appv1.AppVersionListRequest{
		TeamId: sellingTeam, AppId: link, Page: &commonv1.CommonPagination{Page: 1, Limit: 20},
	}))
	if err != nil {
		t.Fatalf("AppVersionList(connector): %v", err)
	}

	if len(history.Msg.GetItems()) != 0 || history.Msg.GetPageInfo().GetTotalItems() != 0 {
		t.Fatalf("the connector's history = %+v — want an empty page", history.Msg)
	}
}

// AppDelete — A CONNECTOR IS NEVER DELETED: FAILED_PRECONDITION, the row kept, no file or icon deleted.
func TestAppDelete_AConnectorIsRefused(t *testing.T) {
	w, mcp := connectorWorld(t)

	icon := "icon-mcp"
	w.files.uploadIcon(icon)

	_, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: mcp, Name: mcpName, ShowTo: []teamv1.TeamType{showRoot, showSelling, showWarehouse}, IconDocumentId: &icon,
	}))
	if err != nil {
		t.Fatalf("give the connector an icon: %v", err)
	}

	_, err = w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: mcp}))
	wantCode(t, "AppDelete(connector)", err, connect.CodeFailedPrecondition)
	wantRefusal(t, err, "connector_kept")

	var left int64

	err = w.db.Raw(`SELECT count(*) FROM apps WHERE id = ? AND kind = 'connector' AND key = 'mcp'`, mcp).Scan(&left).Error
	if err != nil || left != 1 {
		t.Fatalf("the connector after a refused delete: %d rows (%v) — want it kept", left, err)
	}

	if len(w.files.deletes()) != 0 || len(w.files.iconDeletes()) != 0 || !w.files.iconLive(icon) {
		t.Fatalf("a refused delete deleted files %v / icons %v", w.files.deletes(), w.files.iconDeletes())
	}

	// An uploaded app beside it still deletes.
	draft := w.app(t, "Gone Tool", showRoot)

	_, err = w.svc.AppDelete(root(), connect.NewRequest(&appv1.AppDeleteRequest{AppId: draft.GetId()}))
	if err != nil {
		t.Fatalf("AppDelete(an uploaded app): %v", err)
	}
}

// AppVersionCreate — A CONNECTOR TAKES NO VERSION: FAILED_PRECONDITION, no version row, its newest and count untouched,
// and the uploaded file deleted (a refusal leaves no orphan in storage).
func TestAppVersionCreate_OnAConnectorIsRefused(t *testing.T) {
	w, mcp := connectorWorld(t)

	w.files.upload("doc-mcp", "mcp.zip", 10)

	_, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: mcp, Version: "1.0.0", DocumentId: "doc-mcp",
	}))
	wantCode(t, "AppVersionCreate(connector)", err, connect.CodeFailedPrecondition)
	wantRefusal(t, err, "connector_no_versions")

	latest, count := appRow(t, w.db, mcp)
	if latest != nil || count != 0 {
		t.Fatalf("the connector after a refused version: newest %v, count %d — want none", latest, count)
	}

	var rows int64

	err = w.db.Raw(`SELECT count(*) FROM app_versions WHERE app_id = ?`, mcp).Scan(&rows).Error
	if err != nil || rows != 0 {
		t.Fatalf("%d version rows on the connector (%v)", rows, err)
	}

	if w.files.live("doc-mcp") {
		t.Fatal("the refused upload's file was left in storage")
	}
}

// AppVersionDelete — a version row of a connector (only a direct insert can make one) is refused FAILED_PRECONDITION
// before its file or row is touched.
func TestAppVersionDelete_OnAConnectorIsRefused(t *testing.T) {
	w, mcp := connectorWorld(t)

	w.files.upload("doc-stray", "stray.zip", 10)

	var versionID uint64

	err := w.db.
		Raw(`INSERT INTO app_versions (app_id, version, document_id, filename, size_bytes, created_by_id)
			VALUES (?, '0.1', 'doc-stray', 'stray.zip', 10, 1) RETURNING id`, mcp).
		Scan(&versionID).
		Error
	if err != nil {
		t.Fatalf("insert a stray version: %v", err)
	}

	_, err = w.svc.AppVersionDelete(root(), connect.NewRequest(&appv1.AppVersionDeleteRequest{VersionId: versionID}))
	wantCode(t, "AppVersionDelete(a connector's version)", err, connect.CodeFailedPrecondition)
	wantRefusal(t, err, "connector_no_versions")

	if !w.files.live("doc-stray") || len(w.files.deletes()) != 0 {
		t.Fatalf("a refused version delete deleted files %v", w.files.deletes())
	}

	var rows int64

	err = w.db.Raw(`SELECT count(*) FROM app_versions WHERE id = ?`, versionID).Scan(&rows).Error
	if err != nil || rows != 1 {
		t.Fatalf("the stray version after a refused delete: %d rows (%v)", rows, err)
	}
}

// AppUpdate — ROOT EDITS A CONNECTOR AS ANY APP: name, description, guide, icon and ticks; its kind and key never move,
// and a tick taken off holds from the next read.
func TestAppUpdate_AConnectorIsEditedAsAnyApp(t *testing.T) {
	w, mcp := connectorWorld(t)

	icon := "icon-bot"
	w.files.uploadIcon(icon)

	res, err := w.svc.AppUpdate(root(), connect.NewRequest(&appv1.AppUpdateRequest{
		AppId: mcp, Name: "Agen AI", Description: "Baca data tim.", Usage: "Langkah baru",
		ShowTo: []teamv1.TeamType{showRoot, showSelling}, IconDocumentId: &icon,
	}))
	if err != nil {
		t.Fatalf("AppUpdate(connector): %v", err)
	}

	app := res.Msg.GetApp()
	if app.GetName() != "Agen AI" || app.GetDescription() != "Baca data tim." || app.GetIconUrl() == "" ||
		app.GetKind() != appv1.AppKind_APP_KIND_CONNECTOR || app.GetKey() != "mcp" || len(app.GetShowTo()) != 2 {
		t.Fatalf("AppUpdate answered %+v — want the new fields on the same connector", app)
	}

	got, err := w.svc.AppGet(root(), connect.NewRequest(&appv1.AppGetRequest{TeamId: rootTeam, AppId: mcp}))
	if err != nil || got.Msg.GetApp().GetUsage() != "Langkah baru" {
		t.Fatalf("AppGet after the update: %v %v", got, err)
	}

	warehouse := names(w.list(t, as(241_021, warehouseTeam, role_basev1.Role_ROLE_WAREHOUSE_STAFF), "").GetItems())
	if len(warehouse) != 2 || warehouse[0] == "Agen AI" {
		t.Fatalf("a warehouse after the Warehouse tick came off sees %v", warehouse)
	}

	selling := names(w.list(t, as(sellerCS, sellingTeam, role_basev1.Role_ROLE_SELLING_CS), "").GetItems())
	if len(selling) != 3 || selling[0] != "Agen AI" {
		t.Fatalf("a selling team sees %v — want the renamed connector first", selling)
	}
}
