package inventory_service_models

import "time"

// CustomShipmentTagLink is a row of `custom_shipment_tag_links` (00067) — one custom-shipment tag on one parcel (backlog
// #192). A parcel's tags are ONE set, the same for its owning selling team and the warehouse that ships it or, for a
// supplier's reshipping, receives it (custom-shipments-have-their-own-tag-list, the ⚠ row *who sees and tags*); the pair
// is the key, so a tag is on a parcel once. Deleting a tag takes it off every parcel (ON DELETE CASCADE, under the tag's
// row lock).
//
// Who put it on, and when: an opaque user_service id (0 = the app) and whether that person was an override
// (an-override-is-stamped-in-every-service).
type CustomShipmentTagLink struct {
	CustomShipmentID uint64 `gorm:"primaryKey;autoIncrement:false"`
	TagID            uint64 `gorm:"primaryKey;autoIncrement:false"`

	AddedByUserID     uint64
	AddedByIsOverride bool
	AddedAt           time.Time
}

func (CustomShipmentTagLink) TableName() string {
	return "custom_shipment_tag_links"
}
