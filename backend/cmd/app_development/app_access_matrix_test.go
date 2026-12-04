package main

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"testing"
	"time"

	"connectrpc.com/connect"
	"connectrpc.com/validate"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1/appv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_testdb"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/team_service/team_service_models"
	"github.com/pdcgo/warehouse_revamp/backend/services/user_service/access_interceptors"
)

// THE APPS' ACCESS MATRIX THROUGH THE REAL INTERCEPTOR (root-publishes-apps-and-the-teams-download-them): every caller
// the decision names × every AppService RPC, sent the way the app sends them — a bearer token, the validate interceptor,
// the REAL access interceptor with the real team-type reader (teamKinds over seeded `teams` rows) — and each answer's
// DATA checked, not only its code:
//
//   - Root in the root team: every write; every app, a draft with no version included.
//   - The root team's Administrator: let in by every policy (step 8), refused every write by the handler; reads what is
//     ticked Root with a version.
//   - Selling owner · admin · CS and warehouse owner · admin · staff: their type's ticks; every write refused (step 10 —
//     the writes are unscoped).
//   - The admin team: in its own team refused by the policy (step 10), monitoring a selling team by the handler.
//   - A non-member of the selling team: refused (step 10).
//   - Root acting inside a selling team: the selling team's view, never the root team's.

const amSecret = "app-access-matrix-secret"

// The people: user ids, each with their role and team.
const (
	amRoot       uint64 = 1
	amAdmin      uint64 = 3
	amSellOwner  uint64 = 241_41
	amSellAdmin  uint64 = 241_42
	amSellCS     uint64 = 241_43
	amWhOwner    uint64 = 241_51
	amWhAdmin    uint64 = 241_52
	amWhStaff    uint64 = 241_53
	amAdminTeam  uint64 = 241_61
	amNonMember  uint64 = 241_71
	amOtherOwner uint64 = 241_72
)

// amTeams are the seeded teams' ids.
type amTeams struct {
	selling, warehouse, admin, otherSelling uint64
}

// amResolver is user_service's resolver for these people: Root and the Administrator hold their role in the root team
// alone (an unscoped call resolves the root team, as the real resolver does); each team member holds one role in one
// team; the admin team's Owner holds ROLE_ADMIN_OWNER in the admin team, which lets it monitor.
type amResolver struct {
	teams amTeams
}

func (r amResolver) Resolve(_ context.Context, userID, teamID uint64) (access_interceptors.Access, error) {
	access := access_interceptors.Access{}

	switch userID {
	case amRoot:
		access.RootRole = role_basev1.Role_ROLE_ROOT
	case amAdmin:
		access.RootRole = role_basev1.Role_ROLE_ADMINISTRATOR
	case amAdminTeam:
		access.AdminTeamRole = role_basev1.Role_ROLE_ADMIN_OWNER
	}

	if teamID == san_auth.RootTeamID || teamID == 0 {
		access.Role = access.RootRole
	}

	member := map[uint64]struct {
		team uint64
		role role_basev1.Role
	}{
		amSellOwner:  {r.teams.selling, role_basev1.Role_ROLE_SELLING_OWNER},
		amSellAdmin:  {r.teams.selling, role_basev1.Role_ROLE_SELLING_ADMIN},
		amSellCS:     {r.teams.selling, role_basev1.Role_ROLE_SELLING_CS},
		amWhOwner:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_OWNER},
		amWhAdmin:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_ADMIN},
		amWhStaff:    {r.teams.warehouse, role_basev1.Role_ROLE_WAREHOUSE_STAFF},
		amAdminTeam:  {r.teams.admin, role_basev1.Role_ROLE_ADMIN_OWNER},
		amOtherOwner: {r.teams.otherSelling, role_basev1.Role_ROLE_SELLING_OWNER},
	}[userID]

	if member.team != 0 && member.team == teamID {
		access.Role = member.role
	}

	return access, nil
}

func (amResolver) Invalidate(context.Context, uint64) error { return nil }

func amBearer(t *testing.T, userID uint64) string {
	t.Helper()

	token, err := san_auth.NewSigner(amSecret, time.Hour).Sign(&role_basev1.Identity{
		IdentityId:   userID,
		Username:     "app-access-matrix",
		IdentityType: role_basev1.IdentityType_IDENTITY_TYPE_GENERAL_USER,
	}, time.Now())
	if err != nil {
		t.Fatalf("sign: %v", err)
	}

	return token
}

// amFiles is the app-file door over a map of confirmed app files.
type amFiles struct {
	files   map[string]bool
	deleted []string
}

var errAmNoFile = errors.New("no such app file")

func (f *amFiles) AppFile(_ context.Context, id string) (app_v1.AppFileInfo, error) {
	if !f.files[id] {
		return app_v1.AppFileInfo{}, connect.NewError(connect.CodeNotFound, errAmNoFile)
	}

	return app_v1.AppFileInfo{Filename: id + ".zip", SizeBytes: 1, MimeType: "application/zip"}, nil
}

func (f *amFiles) AppFileURL(_ context.Context, id, name string) (string, time.Time, error) {
	if !f.files[id] {
		return "", time.Time{}, connect.NewError(connect.CodeNotFound, errAmNoFile)
	}

	return "https://files.test/" + id + "?filename=" + name, time.Now().Add(time.Minute), nil
}

func (f *amFiles) AppFileDelete(_ context.Context, ids ...string) error {
	for _, id := range ids {
		delete(f.files, id)
		f.deleted = append(f.deleted, id)
	}

	return nil
}

// The matrix sets no icon: every id is no icon, and nothing is deleted as one.
func (f *amFiles) AppIcon(context.Context, string) (app_v1.AppIconInfo, error) {
	return app_v1.AppIconInfo{}, connect.NewError(connect.CodeNotFound, errAmNoFile)
}

func (f *amFiles) AppIconDelete(context.Context, ...string) error {
	return nil
}

type amNames struct{}

func (amNames) UserNames(context.Context, []uint64) (map[uint64]string, error) {
	return map[uint64]string{amRoot: "Root"}, nil
}

// amWorld is the server, its apps and its teams.
type amWorld struct {
	client appv1connect.AppServiceClient
	teams  amTeams
	files  *amFiles
	db     *gorm.DB

	everyone, sellerOnly, draft uint64 // the apps
	sellerVersion               uint64 // the selling-only app's version
}

func amSetup(t *testing.T) *amWorld {
	t.Helper()

	db := san_testdb.DB(t)

	err := db.Exec(`DELETE FROM apps`).Error
	if err != nil {
		t.Fatalf("emptying apps: %v", err)
	}

	w := &amWorld{db: db, files: &amFiles{files: map[string]bool{}}}

	for i, kind := range []string{"selling", "warehouse", "admin", "selling"} {
		team := team_service_models.Team{Type: kind, Name: "apps matrix " + kind, TeamCode: []string{"AMS", "AMW", "AMA", "AMO"}[i]}

		err = db.Create(&team).Error
		if err != nil {
			t.Fatalf("team %s: %v", kind, err)
		}

		switch i {
		case 0:
			w.teams.selling = team.ID
		case 1:
			w.teams.warehouse = team.ID
		case 2:
			w.teams.admin = team.ID
		case 3:
			w.teams.otherSelling = team.ID
		}
	}

	kinds := NewTeamKinds(db)
	svc := app_v1.NewService(db, w.files, kinds, amNames{})

	opts := connect.WithInterceptors(
		validate.NewInterceptor(),
		access_interceptors.NewInterceptor(san_auth.NewSigner(amSecret, time.Hour), amResolver{teams: w.teams},
			access_interceptors.WithTeamKinds(kinds),
		),
	)

	mux := http.NewServeMux()
	mux.Handle(appv1connect.NewAppServiceHandler(svc, opts))

	server := httptest.NewServer(mux)
	t.Cleanup(server.Close)

	w.client = appv1connect.NewAppServiceClient(http.DefaultClient, server.URL)

	// The apps, written by Root through the same server: one shown to every type, one to Selling only — each with a
	// version — and a draft shown to every type with none.
	w.everyone = w.create(t, "Everyone", teamv1.TeamType_TEAM_TYPE_ROOT, teamv1.TeamType_TEAM_TYPE_SELLING, teamv1.TeamType_TEAM_TYPE_WAREHOUSE)
	w.version(t, w.everyone, "1.0.0", "am-doc-1")
	w.sellerOnly = w.create(t, "Seller Only", teamv1.TeamType_TEAM_TYPE_SELLING)
	w.sellerVersion = w.version(t, w.sellerOnly, "1.0.0", "am-doc-2")
	w.draft = w.create(t, "Draft", teamv1.TeamType_TEAM_TYPE_ROOT, teamv1.TeamType_TEAM_TYPE_SELLING, teamv1.TeamType_TEAM_TYPE_WAREHOUSE)

	return w
}

func amReq[T any](t *testing.T, userID uint64, msg *T) *connect.Request[T] {
	t.Helper()

	req := connect.NewRequest(msg)
	req.Header().Set("Authorization", "Bearer "+amBearer(t, userID))

	return req
}

func (w *amWorld) create(t *testing.T, name string, show ...teamv1.TeamType) uint64 {
	t.Helper()

	res, err := w.client.AppCreate(context.Background(), amReq(t, amRoot, &appv1.AppCreateRequest{Name: name, ShowTo: show}))
	if err != nil {
		t.Fatalf("Root AppCreate(%s): %v", name, err)
	}

	return res.Msg.GetApp().GetId()
}

func (w *amWorld) version(t *testing.T, appID uint64, version, doc string) uint64 {
	t.Helper()

	w.files.files[doc] = true

	res, err := w.client.AppVersionCreate(context.Background(), amReq(t, amRoot, &appv1.AppVersionCreateRequest{
		AppId: appID, Version: version, DocumentId: doc,
	}))
	if err != nil {
		t.Fatalf("Root AppVersionCreate(%s): %v", version, err)
	}

	return res.Msg.GetVersion().GetId()
}

// amCaller is one row of the matrix: who calls, in which team, and what each read answers them.
type amCaller struct {
	who    string
	userID uint64
	team   uint64
	// The apps AppList answers, in order; nil = refused with refused.
	list    []string
	refused connect.Code
	// Whether the selling-only app's history and link, and the draft's history, are theirs (else NOT_FOUND).
	sellerApp, draft bool
}

func (w *amWorld) callers() []amCaller {
	all := []string{"Draft", "Seller Only", "Everyone"}
	selling := []string{"Seller Only", "Everyone"}
	everyone := []string{"Everyone"}
	denied := connect.CodePermissionDenied

	return []amCaller{
		{who: "Root in the root team", userID: amRoot, team: san_auth.RootTeamID, list: all, sellerApp: true, draft: true},
		{who: "the root team's Administrator", userID: amAdmin, team: san_auth.RootTeamID, list: everyone},
		{who: "a selling owner", userID: amSellOwner, team: w.teams.selling, list: selling, sellerApp: true},
		{who: "a selling admin", userID: amSellAdmin, team: w.teams.selling, list: selling, sellerApp: true},
		{who: "a selling CS", userID: amSellCS, team: w.teams.selling, list: selling, sellerApp: true},
		{who: "a warehouse owner", userID: amWhOwner, team: w.teams.warehouse, list: everyone},
		{who: "a warehouse admin", userID: amWhAdmin, team: w.teams.warehouse, list: everyone},
		{who: "warehouse staff", userID: amWhStaff, team: w.teams.warehouse, list: everyone},
		{who: "the admin team in its own team", userID: amAdminTeam, team: w.teams.admin, refused: denied},
		{who: "the admin team monitoring a selling team", userID: amAdminTeam, team: w.teams.selling, refused: denied},
		{who: "a non-member of the selling team", userID: amOtherOwner, team: w.teams.selling, refused: denied},
		{who: "Root acting inside a selling team", userID: amRoot, team: w.teams.selling, list: selling, sellerApp: true},
	}
}

// THE FOUR READS, every caller — AppGet seeing exactly what AppList sees.
func TestAppAccessMatrix_Reads(t *testing.T) {
	w := amSetup(t)
	ctx := context.Background()
	page := &commonv1.CommonPagination{Page: 1, Limit: 50}

	for _, c := range w.callers() {
		list, err := w.client.AppList(ctx, amReq(t, c.userID, &appv1.AppListRequest{TeamId: c.team, Page: page}))

		_, history := w.client.AppVersionList(ctx, amReq(t, c.userID, &appv1.AppVersionListRequest{TeamId: c.team, AppId: w.sellerOnly, Page: page}))
		_, draft := w.client.AppVersionList(ctx, amReq(t, c.userID, &appv1.AppVersionListRequest{TeamId: c.team, AppId: w.draft, Page: page}))
		link, linkErr := w.client.AppVersionDownloadUrl(ctx, amReq(t, c.userID, &appv1.AppVersionDownloadUrlRequest{TeamId: c.team, VersionId: w.sellerVersion}))
		_, detail := w.client.AppGet(ctx, amReq(t, c.userID, &appv1.AppGetRequest{TeamId: c.team, AppId: w.sellerOnly}))
		_, draftDetail := w.client.AppGet(ctx, amReq(t, c.userID, &appv1.AppGetRequest{TeamId: c.team, AppId: w.draft}))

		if c.list == nil {
			for what, got := range map[string]error{
				"AppList": err, "AppVersionList": history, "AppVersionList (draft)": draft, "AppVersionDownloadUrl": linkErr,
				"AppGet": detail, "AppGet (draft)": draftDetail,
			} {
				if connect.CodeOf(got) != c.refused {
					t.Errorf("%s · %s: %v, want %v", c.who, what, got, c.refused)
				}
			}

			continue
		}

		if err != nil {
			t.Errorf("%s · AppList: %v", c.who, err)

			continue
		}

		got := make([]string, 0, len(list.Msg.GetItems()))
		for _, app := range list.Msg.GetItems() {
			got = append(got, app.GetName())
		}

		if !slices.Equal(got, c.list) {
			t.Errorf("%s · AppList = %v, want %v", c.who, got, c.list)
		}

		wantShown := func(what string, err error, shown bool) {
			if shown && err != nil {
				t.Errorf("%s · %s: %v, want it answered", c.who, what, err)
			}

			if !shown && connect.CodeOf(err) != connect.CodeNotFound {
				t.Errorf("%s · %s: %v, want NotFound", c.who, what, err)
			}
		}

		wantShown("AppVersionList (selling-only app)", history, c.sellerApp)
		wantShown("AppVersionList (draft)", draft, c.draft)
		wantShown("AppVersionDownloadUrl (selling-only app)", linkErr, c.sellerApp)
		// AppGet sees exactly what the list sees (apps-get-a-detail-page-an-icon-and-a-markdown-guide, *who sees it*).
		wantShown("AppGet (selling-only app)", detail, c.sellerApp)
		wantShown("AppGet (draft)", draftDetail, c.draft)

		if c.sellerApp && link.Msg.GetUrl() == "" {
			t.Errorf("%s · AppVersionDownloadUrl: no link", c.who)
		}
	}
}

// THE FIVE WRITES, every caller: only Root. The writes carry no team, so the admin team, a non-member and a team's own
// roles are all refused by the policy (step 10), and the root team's Administrator — whom the policy lets in — by the
// handler. Nothing a refused caller sent is written; Root's five then all land.
func TestAppAccessMatrix_Writes(t *testing.T) {
	w := amSetup(t)
	ctx := context.Background()

	w.files.files["am-doc-refused"] = true

	writes := func(userID uint64) map[string]error {
		out := map[string]error{}

		_, out["AppCreate"] = w.client.AppCreate(ctx, amReq(t, userID, &appv1.AppCreateRequest{
			Name: "Refused", ShowTo: []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_SELLING},
		}))
		_, out["AppUpdate"] = w.client.AppUpdate(ctx, amReq(t, userID, &appv1.AppUpdateRequest{
			AppId: w.everyone, Name: "Renamed", ShowTo: []teamv1.TeamType{teamv1.TeamType_TEAM_TYPE_SELLING},
		}))
		_, out["AppVersionCreate"] = w.client.AppVersionCreate(ctx, amReq(t, userID, &appv1.AppVersionCreateRequest{
			AppId: w.everyone, Version: "9.9.9", DocumentId: "am-doc-refused",
		}))
		_, out["AppVersionDelete"] = w.client.AppVersionDelete(ctx, amReq(t, userID, &appv1.AppVersionDeleteRequest{VersionId: w.sellerVersion}))
		_, out["AppDelete"] = w.client.AppDelete(ctx, amReq(t, userID, &appv1.AppDeleteRequest{AppId: w.sellerOnly}))

		return out
	}

	for _, c := range w.callers() {
		if c.userID == amRoot {
			continue
		}

		for rpc, err := range writes(c.userID) {
			if connect.CodeOf(err) != connect.CodePermissionDenied {
				t.Errorf("%s · %s: %v, want PermissionDenied", c.who, rpc, err)
			}
		}
	}

	var rows int64

	err := w.db.Raw(`SELECT (SELECT count(*) FROM apps) * 100 + (SELECT count(*) FROM app_versions)`).Scan(&rows).Error
	if err != nil || rows != 302 || len(w.files.deleted) != 0 || !w.files.files["am-doc-refused"] {
		t.Fatalf("after the refused writes: apps*100+versions = %d (%v), files deleted %v — want 3 apps, 2 versions, none",
			rows, err, w.files.deleted)
	}

	for rpc, err := range writes(amRoot) {
		if err != nil {
			t.Errorf("Root · %s: %v", rpc, err)
		}
	}
}
