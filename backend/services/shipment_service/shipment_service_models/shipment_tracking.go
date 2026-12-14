package shipment_service_models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

// ShipmentTracking is a row of `shipment_trackings` (shipment 00004) — Biteship's last answer for one courier code +
// resi, and when it was read (an-orders-tracking-is-read-through-biteship). One row per pair: the read upserts it.
type ShipmentTracking struct {
	ID uint64 `gorm:"primaryKey"`
	// CourierCode is the channel's biteship_courier_code the lookup used, not the channel id: two channels sharing a
	// Biteship code share the kept copy.
	CourierCode string
	// Resi is trimmed, its case kept.
	Resi string
	// Status is Biteship's latest status, snake_case (san_biteship.Status).
	Status string
	// Link is Biteship's link to the courier's page, empty when it gave none.
	Link string
	// History is every event as Biteship sent it; the read orders them newest first.
	History ShipmentTrackingHistory `gorm:"type:jsonb"`
	// ReadAt is when Biteship answered — the 30-minute window counts from it.
	ReadAt    time.Time
	CreatedAt time.Time
	UpdatedAt time.Time
}

func (ShipmentTracking) TableName() string {
	return "shipment_trackings"
}

// ShipmentTrackingEvent is one line of a kept history.
type ShipmentTrackingEvent struct {
	At     time.Time `json:"at"`
	Status string    `json:"status"`
	Note   string    `json:"note"`
}

// ShipmentTrackingHistory is the `history` JSONB column — a JSON array, `[]` when empty.
type ShipmentTrackingHistory []ShipmentTrackingEvent

// Value writes the array; nil is `[]`, never SQL NULL (the column is NOT NULL).
func (h ShipmentTrackingHistory) Value() (driver.Value, error) {
	if h == nil {
		return "[]", nil
	}

	raw, err := json.Marshal([]ShipmentTrackingEvent(h))
	if err != nil {
		return nil, err
	}

	return string(raw), nil
}

// Scan reads the array back, as Postgres returns jsonb: text or bytes.
func (h *ShipmentTrackingHistory) Scan(src any) error {
	var raw []byte

	switch v := src.(type) {
	case nil:
		*h = nil

		return nil
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return fmt.Errorf("shipment_trackings.history: cannot scan %T", src)
	}

	return json.Unmarshal(raw, (*[]ShipmentTrackingEvent)(h))
}
