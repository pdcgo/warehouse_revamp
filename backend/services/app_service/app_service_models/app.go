package app_service_models

import "time"

// App is a row of `apps` — an app Root publishes (root-publishes-apps-and-the-teams-download-them): its name, its
// description and the team types it is shown to, with its newest version kept on the row. Schema owned by goose
// (db_migrations).
type App struct {
	ID          uint64 `gorm:"primaryKey"`
	Name        string
	Description string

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
