package inventory_service_models

import "time"

// CustomShipmentTag is a row of `custom_shipment_tags` (00067) — THE CUSTOM SHIPMENTS' OWN TAG LIST (backlog #192,
// custom-shipments-have-their-own-tag-list): apart from the restocks' (`tags`), the orders' and the products' lists, one
// list for every team, a name unique within it. Schema owned by goose (db_migrations); GORM only reads and writes rows.
//
//   - Name is kept trimmed with its inner spaces folded to one, the case as first typed; the database CHECKs that shape
//     and refuses a second custom-shipment tag whose name equals it case-insensitively (a unique index on lower(name)).
//   - Type is "system" (made, put on and taken off only by Root / the Administrator) or "custom" (made freely by anyone
//     who may tag a parcel) — a-restock-tag-is-system-or-custom, on the custom shipments' list. CHECKed.
//   - AppTask names the app's own task that owns a SYSTEM tag, "" otherwise — unique where set, as the restocks' and the
//     products' lists keep it. No app tag exists yet (the ⚠ row *app tags*); a tag with one would be LOCKED for everyone.
//   - Who made it: an opaque user_service id (0 = the app) and whether they were an override
//     (an-override-is-stamped-in-every-service).
type CustomShipmentTag struct {
	ID      uint64 `gorm:"primaryKey"`
	Name    string
	Type    string
	AppTask string

	CreatedByUserID     uint64
	CreatedByIsOverride bool

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (CustomShipmentTag) TableName() string {
	return "custom_shipment_tags"
}
