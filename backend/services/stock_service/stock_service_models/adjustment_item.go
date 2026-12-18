package stock_service_models

// AdjustmentItem is a row of `stock_adjustment_items` — what one source slot gave to one new slot. The adjustment's type
// names the slots' tables; FromSlotID is nil for found units no loss was recorded for.
type AdjustmentItem struct {
	ID           uint64 `gorm:"primaryKey"`
	AdjustmentID uint64
	SkuID        uint64
	FromSlotID   *uint64
	ToSlotID     uint64
	Count        uint64
}

func (AdjustmentItem) TableName() string {
	return "stock_adjustment_items"
}
