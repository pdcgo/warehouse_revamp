package app_service_models

import "time"

// App is a row of `apps` — an app Root publishes (root-publishes-apps-and-the-teams-download-them): its name, its
// description and the team types it is shown to, with its newest version kept on the row. Schema owned by goose
// (db_migrations).
type App struct {
	ID          uint64 `gorm:"primaryKey"`
	Name        string
	Description string

	// What it is (the-mcp-is-a-built-in-app): AppKindDownload — Root's uploaded app, every app AppCreate makes — or
	// AppKindConnector, a built-in one a migration made: no versions, shown to its ticked types without one, never
	// deleted (CHECK apps_kind_valid, apps_connector_bare). Set on insert only; never changed.
	Kind string
	// A connector's fixed key the screens find it by (`mcp`); "" for an uploaded app (CHECK apps_key_kind; unique where
	// set, apps_key_key). Never changed.
	Key string

	// The ticks — at least one (CHECK apps_shown_somewhere).
	ShowRoot      bool
	ShowSelling   bool
	ShowWarehouse bool

	// The newest version (the first row of its history); nil = none yet, an app only Root in the root team sees.
	// Written only in a version write's transaction, under the app row lock.
	LatestVersionID *uint64
	LatestVersionAt *time.Time
	VersionCount    int32

	// The icon (apps-get-a-detail-page-an-icon-and-a-markdown-guide): document_service's public `app_icon`, its id
	// opaque (no FK across services) and its public URL copied when Root sets it, so a list never asks per row. Both
	// or neither (CHECK apps_icon_pair); nil / "" = none. One icon, one app (apps_icon_document_key).
	IconDocumentID *string
	IconURL        string

	// Cara pakai — Markdown, ≤ 5000, stored as typed; "" = none. Read only by AppGet (the list never selects it).
	Usage string

	CreatedByID uint64
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (App) TableName() string {
	return "apps"
}

// The two kinds of app (`apps.kind`).
const (
	AppKindDownload  = "download"
	AppKindConnector = "connector"
)

// AppKeyMCP is the built-in MCP app's key — the one connector app_service 00003 makes (the-mcp-is-a-built-in-app).
const AppKeyMCP = "mcp"

// IsConnector answers whether the app is a built-in connector.
func (a *App) IsConnector() bool {
	return a.Kind == AppKindConnector
}
