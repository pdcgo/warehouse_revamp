package inventory_service_models

import "time"

// RestockNote is a row of `restock_notes` (00068) — ONE note on a restock, added once and never edited or removed
// (a-restocks-notes-are-a-timeline-added-to-never-edited). A restock has any number of them, read as one timeline, the
// last added on top (id DESC).
//
// Side is whose words they are: RestockNoteSideSelling — the raising selling team (restocks.team_id) — or
// RestockNoteSideWarehouse — the receiving warehouse (restocks.warehouse_id). The writer is an opaque user_service id, no
// FK (0 = not recorded: a note written before 00050 kept none), and whether that person was an override
// (an-override-is-stamped-in-every-service).
type RestockNote struct {
	ID        uint64 `gorm:"primaryKey"`
	RestockID uint64
	Side      string
	Note      string

	CreatedByUserID uint64
	IsOverride      bool
	CreatedAt       time.Time
}

func (RestockNote) TableName() string {
	return "restock_notes"
}

// The two sides a note is written from — the CHECK on `restock_notes.side`.
const (
	RestockNoteSideSelling   = "selling"
	RestockNoteSideWarehouse = "warehouse"
)
