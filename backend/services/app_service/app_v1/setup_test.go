package app_v1_test

import (
	"context"
	"errors"
	"slices"
	"sync"
	"testing"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	app_v1 "github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_v1"
)

// The teams the tests read as — one of each type — and the people.
const (
	rootTeam      uint64 = 1
	sellingTeam   uint64 = 9_241_001
	warehouseTeam uint64 = 9_241_002
	adminTeam     uint64 = 9_241_003
	unknownTeam   uint64 = 9_241_009

	rootUser  uint64 = 1
	adminUser uint64 = 3
	sellerCS  uint64 = 241_011
)

var testTeams = fakeTeams{
	rootTeam:      teamv1.TeamType_TEAM_TYPE_ROOT,
	sellingTeam:   teamv1.TeamType_TEAM_TYPE_SELLING,
	warehouseTeam: teamv1.TeamType_TEAM_TYPE_WAREHOUSE,
	adminTeam:     teamv1.TeamType_TEAM_TYPE_ADMIN,
}

// fakeTeams answers each team's type from a fixed map; an unknown team has none.
type fakeTeams map[uint64]teamv1.TeamType

func (f fakeTeams) TeamType(_ context.Context, teamID uint64) (teamv1.TeamType, error) {
	return f[teamID], nil
}

// fakeNames names users from a fixed map.
type fakeNames map[uint64]string

func (f fakeNames) UserNames(_ context.Context, ids []uint64) (map[uint64]string, error) {
	out := map[uint64]string{}

	for _, id := range ids {
		if name, ok := f[id]; ok {
			out[id] = name
		}
	}

	return out, nil
}

// fakeFiles is document_service's app-file door over a map of CONFIRMED app files of the root team: it reads, signs and
// deletes only those (NotFound for anything else, as the real door does), and records every delete it is asked for.
// Beside them, a map of confirmed app ICONS (apps-get-a-detail-page-an-icon-and-a-markdown-guide): AppIcon answers an
// icon's public URL, an InvalidArgument for an app file (the wrong type) and NotFound for anything else, as the real
// door does.
type fakeFiles struct {
	mu      sync.Mutex
	files   map[string]app_v1.AppFileInfo
	deleted []string
	signed  []string // the download names it signed links for
	// failDelete makes AppFileDelete fail — the store is down.
	failDelete error

	icons        map[string]string // id → public URL
	iconsDeleted []string
	// failIconDelete makes AppIconDelete fail — the store is down.
	failIconDelete error
}

func newFakeFiles() *fakeFiles {
	return &fakeFiles{files: map[string]app_v1.AppFileInfo{}, icons: map[string]string{}}
}

// uploadIcon puts a confirmed app icon in the store and answers its public URL.
func (f *fakeFiles) uploadIcon(documentID string) string {
	f.mu.Lock()
	defer f.mu.Unlock()

	url := "https://public.test/assets/teams/1/" + documentID + ".png"
	f.icons[documentID] = url

	return url
}

func (f *fakeFiles) iconLive(documentID string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()

	_, ok := f.icons[documentID]

	return ok
}

func (f *fakeFiles) iconDeletes() []string {
	f.mu.Lock()
	defer f.mu.Unlock()

	return slices.Clone(f.iconsDeleted)
}

var errNotIcon = errors.New("the document is not an app icon")

func (f *fakeFiles) AppIcon(_ context.Context, documentID string) (app_v1.AppIconInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	if url, ok := f.icons[documentID]; ok {
		return app_v1.AppIconInfo{PublicURL: url}, nil
	}

	if _, ok := f.files[documentID]; ok {
		return app_v1.AppIconInfo{}, connect.NewError(connect.CodeInvalidArgument, errNotIcon)
	}

	return app_v1.AppIconInfo{}, connect.NewError(connect.CodeNotFound, errNoFile)
}

func (f *fakeFiles) AppIconDelete(_ context.Context, documentIDs ...string) error {
	f.mu.Lock()
	defer f.mu.Unlock()

	// Nothing to delete is no store call — as the real door returns before touching the store.
	if len(documentIDs) == 0 {
		return nil
	}

	if f.failIconDelete != nil {
		return f.failIconDelete
	}

	for _, id := range documentIDs {
		delete(f.icons, id)
		f.iconsDeleted = append(f.iconsDeleted, id)
	}

	return nil
}

// upload puts a confirmed app file in the store, as RequestUpload → PUT → ConfirmUpload would.
func (f *fakeFiles) upload(documentID, filename string, size int64) {
	f.mu.Lock()
	defer f.mu.Unlock()

	f.files[documentID] = app_v1.AppFileInfo{Filename: filename, SizeBytes: size, MimeType: "application/zip"}
}

func (f *fakeFiles) live(documentID string) bool {
	f.mu.Lock()
	defer f.mu.Unlock()

	_, ok := f.files[documentID]

	return ok
}

func (f *fakeFiles) deletes() []string {
	f.mu.Lock()
	defer f.mu.Unlock()

	return slices.Clone(f.deleted)
}

var errNoFile = errors.New("document not found")

func (f *fakeFiles) AppFile(_ context.Context, documentID string) (app_v1.AppFileInfo, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	info, ok := f.files[documentID]
	if !ok {
		return app_v1.AppFileInfo{}, connect.NewError(connect.CodeNotFound, errNoFile)
	}

	return info, nil
}

func (f *fakeFiles) AppFileURL(_ context.Context, documentID, downloadName string) (string, time.Time, error) {
	f.mu.Lock()
	defer f.mu.Unlock()

	if _, ok := f.files[documentID]; !ok {
		return "", time.Time{}, connect.NewError(connect.CodeNotFound, errNoFile)
	}

	f.signed = append(f.signed, downloadName)

	return "https://files.test/" + documentID + "?filename=" + downloadName, time.Now().Add(15 * time.Minute), nil
}

func (f *fakeFiles) AppFileDelete(_ context.Context, documentIDs ...string) error {
	f.mu.Lock()
	defer f.mu.Unlock()

	if f.failDelete != nil {
		return f.failDelete
	}

	for _, id := range documentIDs {
		delete(f.files, id)
		f.deleted = append(f.deleted, id)
	}

	return nil
}

// world is one test's service and its fakes.
type world struct {
	db    *gorm.DB
	svc   *app_v1.Service
	files *fakeFiles
}

// newWorld builds the service on the test's transaction. `apps` starts EMPTY inside it (rolled back with the test), so
// a list counts only this test's rows.
func newWorld(t *testing.T, db *gorm.DB) *world {
	t.Helper()

	err := db.Exec(`DELETE FROM apps`).Error
	if err != nil {
		t.Fatalf("emptying apps: %v", err)
	}

	files := newFakeFiles()

	return &world{
		db:    db,
		svc:   app_v1.NewService(db, files, testTeams, fakeNames{rootUser: "Root", adminUser: "Admin"}),
		files: files,
	}
}

// ── Callers ─────────────────────────────────────────────────────────────────────────────────────

// as is a caller the way the interceptor leaves the ctx: the person, the scope and their role there.
func as(userID, scope uint64, role role_basev1.Role) context.Context {
	ctx := san_auth.WithIdentity(context.Background(), &role_basev1.Identity{IdentityId: userID})
	ctx = san_auth.WithScope(ctx, scope)

	return san_auth.WithCallerRole(ctx, role)
}

// root is Root writing (unscoped — the role IS the root-team role).
func root() context.Context {
	return as(rootUser, rootTeam, role_basev1.Role_ROLE_ROOT)
}

// administrator is the root team's Administrator — every policy lets it in; the writes refuse it.
func administrator() context.Context {
	return as(adminUser, rootTeam, role_basev1.Role_ROLE_ADMINISTRATOR)
}

// monitor is the admin team monitoring a team it is not in (the interceptor's step 8b).
func monitor(scope uint64) context.Context {
	return san_auth.WithMonitor(as(241_099, scope, role_basev1.Role_ROLE_UNSPECIFIED))
}

// ── Seeding through the service ─────────────────────────────────────────────────────────────────

var (
	showRoot      = teamv1.TeamType_TEAM_TYPE_ROOT
	showSelling   = teamv1.TeamType_TEAM_TYPE_SELLING
	showWarehouse = teamv1.TeamType_TEAM_TYPE_WAREHOUSE
)

func (w *world) app(t *testing.T, name string, show ...teamv1.TeamType) *appv1.App {
	t.Helper()

	res, err := w.svc.AppCreate(root(), connect.NewRequest(&appv1.AppCreateRequest{Name: name, ShowTo: show}))
	if err != nil {
		t.Fatalf("AppCreate(%q): %v", name, err)
	}

	return res.Msg.GetApp()
}

// version uploads a file and records it as a version of the app.
func (w *world) version(t *testing.T, appID uint64, version, documentID string) *appv1.AppVersion {
	t.Helper()

	w.files.upload(documentID, "san-extension.zip", 1_048_576)

	res, err := w.svc.AppVersionCreate(root(), connect.NewRequest(&appv1.AppVersionCreateRequest{
		AppId: appID, Version: version, Note: "what changed", DocumentId: documentID,
	}))
	if err != nil {
		t.Fatalf("AppVersionCreate(%d, %q): %v", appID, version, err)
	}

	return res.Msg.GetVersion()
}

func (w *world) list(t *testing.T, ctx context.Context, q string) *appv1.AppListResponse {
	t.Helper()

	res, err := w.svc.AppList(ctx, connect.NewRequest(&appv1.AppListRequest{
		TeamId: san_auth.GetScope(ctx), Q: q, Page: &commonv1.CommonPagination{Page: 1, Limit: 50},
	}))
	if err != nil {
		t.Fatalf("AppList: %v", err)
	}

	return res.Msg
}

func names(apps []*appv1.App) []string {
	out := make([]string, 0, len(apps))
	for _, app := range apps {
		out = append(out, app.GetName())
	}

	return out
}

// appRow reads an app's kept newest version and count straight from the table.
func appRow(t *testing.T, db *gorm.DB, appID uint64) (latestID *uint64, count int32) {
	t.Helper()

	var row struct {
		LatestVersionID *uint64
		VersionCount    int32
	}

	err := db.Raw(`SELECT latest_version_id, version_count FROM apps WHERE id = ?`, appID).Scan(&row).Error
	if err != nil {
		t.Fatalf("read app %d: %v", appID, err)
	}

	return row.LatestVersionID, row.VersionCount
}

func wantCode(t *testing.T, what string, err error, code connect.Code) {
	t.Helper()

	if connect.CodeOf(err) != code {
		t.Fatalf("%s: %v, want %v", what, err, code)
	}

	// A refusal carries its AppServiceError case — what the screen says (each-service-declares-its-refusals-as-one-error-oneof).
	if isRefusalCode(code) && refusal(t, err).GetErr() == nil {
		t.Fatalf("%s: %v sets no AppServiceError case", what, err)
	}
}
