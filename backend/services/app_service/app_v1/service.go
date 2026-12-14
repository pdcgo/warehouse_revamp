package app_v1

import (
	"context"
	"errors"
	"strings"
	"time"

	"connectrpc.com/connect"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	appv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1"
	"github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/app/v1/appv1connect"
	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	role_basev1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/role_base/v1"
	teamv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/team/v1"
	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_auth"
	"github.com/pdcgo/warehouse_revamp/backend/services/app_service/app_service_models"
)

// AppFileInfo is what a confirmed app file is: its own name, its stored size and the type the browser declared.
type AppFileInfo struct {
	Filename  string
	SizeBytes int64
	MimeType  string
}

// AppFiles is document_service's app-file door (root-publishes-apps-and-the-teams-download-them): the version files are
// its private `app_file`s of the root team, reached in-process through the composition root — never an RPC a browser
// can call. Each answers NotFound for anything but an app file of the root team (AppFile and AppFileURL: an ACTIVE one).
type AppFiles interface {
	// AppFile reads a confirmed app file, to check a version's file before it is recorded.
	AppFile(ctx context.Context, documentID string) (AppFileInfo, error)
	// AppFileURL signs a short-lived link to the file, which downloads as downloadName.
	AppFileURL(ctx context.Context, documentID, downloadName string) (url string, expiresAt time.Time, err error)
	// AppFileDelete deletes app files — stored objects first, then rows; idempotent; any other id is skipped.
	AppFileDelete(ctx context.Context, documentIDs ...string) error
	// AppIcon reads a confirmed app icon (apps-get-a-detail-page-an-icon-and-a-markdown-guide), to check an icon before
	// it is set on an app: NotFound for anything but a confirmed document of the root team, InvalidArgument for one of
	// another type (an app file) — both answered INVALID_ARGUMENT here.
	AppIcon(ctx context.Context, documentID string) (AppIconInfo, error)
	// AppIconDelete deletes app icons — as AppFileDelete, for `app_icon`s only; any other id is skipped.
	AppIconDelete(ctx context.Context, documentIDs ...string) error
}

// AppIconInfo is what a confirmed app icon is: its stable public URL, copied onto the app.
type AppIconInfo struct {
	PublicURL string
}

// TeamTypes answers the scoped team's TYPE (team_service's `teams.type`) — what decides which apps a team sees. A team
// is team_service's, so this is an interface this service owns, adapted at the composition root.
type TeamTypes interface {
	TeamType(ctx context.Context, teamID uint64) (teamv1.TeamType, error)
}

// UserNames names the people who uploaded versions — user_service's, asked in-process. A missing id is left out.
type UserNames interface {
	UserNames(ctx context.Context, ids []uint64) (map[uint64]string, error)
}

// Service is app_service: the apps Root publishes, their versions and who may see them. The files are
// document_service's; this service keeps the rows and decides who sees what.
type Service struct {
	db    *gorm.DB
	files AppFiles
	teams TeamTypes
	names UserNames
}

var _ appv1connect.AppServiceHandler = (*Service)(nil)

func NewService(db *gorm.DB, files AppFiles, teams TeamTypes, names UserNames) *Service {
	return &Service{db: db, files: files, teams: teams, names: names}
}

// ── Who manages ─────────────────────────────────────────────────────────────────────────────────

var errRootOnly = errors.New("only Root manages the apps")

// requireRoot refuses every write to anyone but the root team's ROOT (the decision's *who manages* row). The writes'
// policy is `roles: [ROLE_ROOT]`, but the interceptor's root-team bypass lets the root team's Administrator through
// every policy, so the narrowing is here. The writes are unscoped, so the caller role IS the root-team role.
func requireRoot(ctx context.Context) error {
	if san_auth.GetCallerRole(ctx) != role_basev1.Role_ROLE_ROOT {
		return connect.NewError(connect.CodePermissionDenied, errRootOnly)
	}

	return nil
}

// callerID is the person making the call — the interceptor put them in ctx.
func callerID(ctx context.Context) (uint64, error) {
	identity, err := san_auth.GetIdentity(ctx)
	if err != nil {
		return 0, connect.NewError(connect.CodeUnauthenticated, err)
	}

	return identity.GetIdentityId(), nil
}

// ── Who sees what ───────────────────────────────────────────────────────────────────────────────

var errMonitor = errors.New("the admin team does not read the apps")

// view is which apps a read shows: every app (Root in the root team), or those ticked for one team type that have at
// least one version — and the built-in connectors ticked for it, which have none (the-mcp-is-a-built-in-app). A team
// type with no tick (the admin team, an unknown team) sees none.
type view struct {
	all  bool
	tick string // the `apps` column of the scoped team's type; "" = none
}

// viewOf decides the view by the SCOPED TEAM'S TYPE, never by the role — so Root acting inside a selling team sees what
// that team sees, and the root team's Administrator sees what is ticked Root. Only Root in the root team sees every app.
// The admin team monitoring a selling or warehouse team is refused: the apps are not its to read.
func (s *Service) viewOf(ctx context.Context, teamID uint64) (view, error) {
	if san_auth.IsMonitor(ctx) {
		return view{}, connect.NewError(connect.CodePermissionDenied, errMonitor)
	}

	teamType, err := s.teams.TeamType(ctx, teamID)
	if err != nil {
		return view{}, internal(err)
	}

	switch teamType {
	case teamv1.TeamType_TEAM_TYPE_ROOT:
		if san_auth.GetCallerRole(ctx) == role_basev1.Role_ROLE_ROOT {
			return view{all: true}, nil
		}

		return view{tick: "show_root"}, nil
	case teamv1.TeamType_TEAM_TYPE_SELLING:
		return view{tick: "show_selling"}, nil
	case teamv1.TeamType_TEAM_TYPE_WAREHOUSE:
		return view{tick: "show_warehouse"}, nil
	}

	return view{}, nil
}

// none is a view that shows nothing.
func (v view) none() bool {
	return !v.all && v.tick == ""
}

// apps narrows a query over `apps` to the view. A team's view reads its own partial index (apps_<type>_list), whose
// predicate is this fragment word for word: the apps ticked for its type that have a version, and the connectors ticked
// for it.
func (v view) apps(query *gorm.DB) *gorm.DB {
	if v.all {
		return query
	}

	if v.tick == "" {
		return query.Where("FALSE")
	}

	return query.Where("apps." + v.tick + " AND (apps.latest_version_id IS NOT NULL OR apps.kind = 'connector')")
}

// appOrder is every list's order: the built-in connectors first, then the newest version first (an app with none, in
// Root's view, before every app with one), then the newest created — the team indexes' own key order.
const appOrder = "apps.kind = 'connector' DESC, apps.latest_version_at DESC, apps.id DESC"

// shows answers whether the view shows one app.
func (v view) shows(app *app_service_models.App) bool {
	if v.all {
		return true
	}

	if app.LatestVersionID == nil && !app.IsConnector() {
		return false
	}

	switch v.tick {
	case "show_root":
		return app.ShowRoot
	case "show_selling":
		return app.ShowSelling
	case "show_warehouse":
		return app.ShowWarehouse
	}

	return false
}

var (
	errAppNotFound     = errors.New("app not found")
	errVersionNotFound = errors.New("app version not found")
)

// ── The ticks ───────────────────────────────────────────────────────────────────────────────────

var errNoTick = errors.New("an app is shown to at least one of Root, Selling, Warehouse")

// ticksOf turns the request's team types into the three columns. The contract already refuses another type, a repeat
// and an empty list; a handler called directly is held to the same.
func ticksOf(showTo []teamv1.TeamType) (root, selling, warehouse bool, err error) {
	for _, teamType := range showTo {
		switch teamType {
		case teamv1.TeamType_TEAM_TYPE_ROOT:
			root = true
		case teamv1.TeamType_TEAM_TYPE_SELLING:
			selling = true
		case teamv1.TeamType_TEAM_TYPE_WAREHOUSE:
			warehouse = true
		default:
			return false, false, false, connect.NewError(connect.CodeInvalidArgument, errNoTick)
		}
	}

	if !root && !selling && !warehouse {
		return false, false, false, connect.NewError(connect.CodeInvalidArgument, errNoTick)
	}

	return root, selling, warehouse, nil
}

// showTo is the ticks as team types, always in one order: ROOT, SELLING, WAREHOUSE.
func showTo(app *app_service_models.App) []teamv1.TeamType {
	out := make([]teamv1.TeamType, 0, 3)

	if app.ShowRoot {
		out = append(out, teamv1.TeamType_TEAM_TYPE_ROOT)
	}

	if app.ShowSelling {
		out = append(out, teamv1.TeamType_TEAM_TYPE_SELLING)
	}

	if app.ShowWarehouse {
		out = append(out, teamv1.TeamType_TEAM_TYPE_WAREHOUSE)
	}

	return out
}

// ── Mapping ─────────────────────────────────────────────────────────────────────────────────────

// appToProto maps an app row. It never fills `usage` — only AppGet does (the decision's Cara pakai is drawn only on the
// detail page), so a list or a write's answer never carries the guide.
func appToProto(app *app_service_models.App, latest *appv1.AppVersion) *appv1.App {
	return &appv1.App{
		Id:            app.ID,
		Name:          app.Name,
		Description:   app.Description,
		ShowTo:        showTo(app),
		LatestVersion: latest,
		VersionCount:  uint32(app.VersionCount),
		CreatedAtUnix: app.CreatedAt.Unix(),
		IconUrl:       app.IconURL,
		Kind:          kindToProto(app.Kind),
		Key:           app.Key,
	}
}

// kindToProto maps `apps.kind`; anything else (never written — CHECK apps_kind_valid) is UNSPECIFIED.
func kindToProto(kind string) appv1.AppKind {
	switch kind {
	case app_service_models.AppKindDownload:
		return appv1.AppKind_APP_KIND_DOWNLOAD
	case app_service_models.AppKindConnector:
		return appv1.AppKind_APP_KIND_CONNECTOR
	}

	return appv1.AppKind_APP_KIND_UNSPECIFIED
}

func versionToProto(version *app_service_models.AppVersion, names map[uint64]string) *appv1.AppVersion {
	return &appv1.AppVersion{
		Id:               version.ID,
		AppId:            version.AppID,
		Version:          version.Version,
		Note:             version.Note,
		Filename:         version.Filename,
		SizeBytes:        version.SizeBytes,
		UploadedByUserId: version.CreatedByID,
		UploadedByName:   names[version.CreatedByID],
		UploadedAtUnix:   version.CreatedAt.Unix(),
	}
}

// namesOf names the uploaders of a page of versions in ONE ask.
func (s *Service) namesOf(ctx context.Context, versions []*app_service_models.AppVersion) (map[uint64]string, error) {
	ids := make([]uint64, 0, len(versions))
	seen := make(map[uint64]bool, len(versions))

	for _, version := range versions {
		if version == nil || seen[version.CreatedByID] {
			continue
		}

		seen[version.CreatedByID] = true
		ids = append(ids, version.CreatedByID)
	}

	if len(ids) == 0 {
		return map[uint64]string{}, nil
	}

	names, err := s.names.UserNames(ctx, ids)
	if err != nil {
		return nil, internal(err)
	}

	return names, nil
}

// ── Paging and search ───────────────────────────────────────────────────────────────────────────

// pageOffset is the SQL OFFSET for a 1-based page.
func pageOffset(page *commonv1.CommonPagination) int {
	return int((page.GetPage() - 1) * page.GetLimit())
}

func pageInfo(page *commonv1.CommonPagination, total int64) *commonv1.PageInfo {
	var totalPage uint32

	limit := page.GetLimit()
	if limit > 0 {
		totalPage = uint32((total + int64(limit) - 1) / int64(limit))
	}

	return &commonv1.PageInfo{
		CurrentPage: page.GetPage(),
		TotalPage:   totalPage,
		TotalItems:  uint64(total),
	}
}

// likePattern turns a search term into an ILIKE pattern, its own wildcards neutralised so "%" does not match
// everything. "" means no search.
func likePattern(q string) string {
	q = strings.TrimSpace(q)
	if q == "" {
		return ""
	}

	return "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(q) + "%"
}

// ── Errors ──────────────────────────────────────────────────────────────────────────────────────

func internal(err error) error {
	var connectErr *connect.Error
	if errors.As(err, &connectErr) {
		return err
	}

	return connect.NewError(connect.CodeInternal, err)
}

// isUniqueViolation detects a duplicate key in BOTH forms — GORM opened with TranslateError turns the driver's 23505
// into gorm.ErrDuplicatedKey, a raw Exec may not.
func isUniqueViolation(err error) bool {
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		return true
	}

	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) {
		return pgErr.Code == "23505"
	}

	return false
}
