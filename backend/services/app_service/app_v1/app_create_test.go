package app_v1_test

import (
	"strings"
	"testing"

	"buf.build/go/protovalidate"
	"connectrpc.com/connect"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
)

// ROOT PUBLISHES AN APP (root-publishes-apps-and-the-teams-download-them, *an app*): the name and description trimmed,
// the ticks answered in one order whatever order they came in, no version yet, Root stamped as its creator.
func TestAppCreate_RootPublishesAnApp(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	res, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name:        "  San Warehouse Extension  ",
		Description: "\nUnzip, then Load unpacked.\n",
		ShowTo:      []teamv1.TeamType{showWarehouse, showSelling},
	}))
	if err != nil {
		t.Fatalf("AppCreate: %v", err)
	}

	app := res.Msg.GetApp()
	if app.GetId() == 0 || app.GetName() != "San Warehouse Extension" || app.GetDescription() != "Unzip, then Load unpacked." {
		t.Fatalf("app = %+v — want it saved, name and description trimmed", app)
	}

	got := app.GetShowTo()
	if len(got) != 2 || got[0] != showSelling || got[1] != showWarehouse {
		t.Fatalf("show_to = %v — want [SELLING WAREHOUSE]", got)
	}

	if app.GetLatestVersion() != nil || app.GetVersionCount() != 0 {
		t.Fatalf("a new app has a version: %+v", app)
	}

	var createdBy uint64

	err = w.db.Raw(`SELECT created_by_id FROM apps WHERE id = ?`, app.GetId()).Scan(&createdBy).Error
	if err != nil || createdBy != rootUser {
		t.Fatalf("created_by_id = %d (%v), want Root %d", createdBy, err, rootUser)
	}
}

// ONLY ROOT MANAGES (*who manages*): the root team's Administrator passes every policy, so the handler refuses it — and
// anyone else whose call reached it. Nothing is written.
func TestAppCreate_OnlyRoot(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	for _, ctx := range []struct {
		who  string
		role role_basev1.Role
	}{
		{"the root team's Administrator", role_basev1.Role_ROLE_ADMINISTRATOR},
		{"a selling owner", role_basev1.Role_ROLE_SELLING_OWNER},
		{"no role", role_basev1.Role_ROLE_UNSPECIFIED},
	} {
		_, err := w.svc.AppCreate(as(adminUser, rootTeam, ctx.role), connect.NewRequest(&appv1.AppCreateRequest{
			Name: "Refused", ShowTo: []teamv1.TeamType{showRoot},
		}))
		wantCode(t, ctx.who, err, connect.CodePermissionDenied)
	}

	total := w.list(t, root(), "").GetPageInfo().GetTotalItems()
	if total != 0 {
		t.Fatalf("%d apps written by refused calls", total)
	}
}

// THE NAME IS UNIQUE WHATEVER THE CASE: "Foo" then "foo" is ALREADY_EXISTS; a blank name and no tick are refused.
func TestAppCreate_Refusals(t *testing.T) {
	w := newWorld(t, san_testdb.DB(t))

	w.app(t, "Foo", showRoot)

	_, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{Name: " foo ", ShowTo: []teamv1.TeamType{showSelling}}))
	wantCode(t, "a taken name in another case", err, connect.CodeAlreadyExists)
	wantRefusal(t, err, "name_taken")

	_, err = w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{Name: "   ", ShowTo: []teamv1.TeamType{showRoot}}))
	wantCode(t, "a blank name", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "name_empty")

	_, err = w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{Name: "No tick"}))
	wantCode(t, "no tick", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "no_tick")

	_, err = w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{
		Name: "Admin tick", ShowTo: []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_ADMIN},
	}))
	wantCode(t, "the admin team type", err, connect.CodeInvalidArgument)
	wantRefusal(t, err, "no_tick")

	// The table holds the same rule: no row may be shown to nobody.
	err = w.db.Exec(`SAVEPOINT tick`).Error
	if err != nil {
		t.Fatalf("savepoint: %v", err)
	}

	err = w.db.Exec(`INSERT INTO apps (name, created_by_id) VALUES ('Nobody', 1)`).Error
	if err == nil || !strings.Contains(err.Error(), "check constraint") {
		t.Fatalf("an app shown to nobody was stored: %v", err)
	}

	err = w.db.Exec(`ROLLBACK TO SAVEPOINT tick`).Error
	if err != nil {
		t.Fatalf("rollback to savepoint: %v", err)
	}

	total := w.list(t, root(), "").GetPageInfo().GetTotalItems()
	if total != 1 {
		t.Fatalf("%d apps, want only Foo", total)
	}
}

// THE CONTRACT refuses what the handler never sees: a name over 80, a description over 300 (a short what-it-does —
// apps-get-a-detail-page-an-icon-and-a-markdown-guide), a Cara pakai over 5000, an empty icon id, an empty, repeated or
// admin tick.
func TestAppCreate_TheContract(t *testing.T) {
	v, err := protovalidate.New()
	if err != nil {
		t.Fatalf("protovalidate: %v", err)
	}

	icon := "icon-doc"
	ok := &appv1.AppCreateRequest{
		Name: strings.Repeat("a", 80), Description: strings.Repeat("d", 300), Usage: strings.Repeat("u", 5000),
		IconDocumentId: &icon, ShowTo: []teamv1.TeamType{showRoot, showSelling, showWarehouse},
	}

	err = v.Validate(ok)
	if err != nil {
		t.Fatalf("a valid request refused: %v", err)
	}

	empty := ""

	for what, req := range map[string]*appv1.AppCreateRequest{
		"name over 80":         {Name: strings.Repeat("a", 81), ShowTo: []teamv1.TeamType{showRoot}},
		"no name":              {ShowTo: []teamv1.TeamType{showRoot}},
		"description over 300": {Name: "A", Description: strings.Repeat("d", 301), ShowTo: []teamv1.TeamType{showRoot}},
		"usage over 5000":      {Name: "A", Usage: strings.Repeat("u", 5001), ShowTo: []teamv1.TeamType{showRoot}},
		"an empty icon id":     {Name: "A", IconDocumentId: &empty, ShowTo: []teamv1.TeamType{showRoot}},
		"no tick":              {Name: "A"},
		"a repeated tick":      {Name: "A", ShowTo: []teamv1.TeamType{showRoot, showRoot}},
		"the admin type":       {Name: "A", ShowTo: []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_ADMIN}},
		"an unknown type":      {Name: "A", ShowTo: []teamv1.TeamType{teamv1.TeamType(9)}},
	} {
		if v.Validate(req) == nil {
			t.Errorf("%s: passed the contract", what)
		}
	}
}
