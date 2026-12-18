package stock_service_models

import "time"

// What an adjustment says happened to the goods.
const (
	AdjustmentBroken = "broken"
	AdjustmentLost   = "lost"
	AdjustmentFound  = "found"
)

// Adjustment is a row of `stock_adjustments` — one type of correction on one rack. Never changed or deleted.
type Adjustment struct {
	ID          uint64 `gorm:"primaryKey"`
	WarehouseID uint64
	Type        string
	RackID      uint64
	CreatedBy   uint64
	CreatedAt   time.Time
}

func (Adjustment) TableName() string {
	return "stock_adjustments"
}
