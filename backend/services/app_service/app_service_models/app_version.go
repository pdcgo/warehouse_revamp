package app_service_models

import "time"

// AppVersion is a row of `app_versions` — one uploaded version of an app. Never edited: a fix is a new upload. Its file
// is document_service's private `app_file` of the root team, named by DocumentID (opaque, no FK across services); the
// filename, size and type are copied from it when the version is created. Schema owned by goose (db_migrations).
type AppVersion struct {
	ID      uint64 `gorm:"primaryKey"`
	AppID   uint64
	Version string
	Note    string

	DocumentID string
	Filename   string
	SizeBytes  int64
	MimeType   string

	CreatedByID uint64
	CreatedAt   time.Time
}

func (AppVersion) TableName() string {
	return "app_versions"
}
