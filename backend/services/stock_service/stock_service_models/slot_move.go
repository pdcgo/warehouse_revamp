package stock_service_models

import "time"

// SlotMove is a row of `stock_slot_moves` — one move of goods from one rack to another of the same warehouse.
type SlotMove struct {
	ID          uint64 `gorm:"primaryKey"`
	WarehouseID uint64
	FromRackID  uint64
	ToRackID    uint64
	CreatedBy   uint64
	CreatedAt   time.Time
}

func (SlotMove) TableName() string {
	return "stock_slot_moves"
}
