package stock_service_models

import "time"

// SkuLostSlot is a row of `stock_sku_lost_slots` — units of one line lost on the way. No rack.
type SkuLostSlot struct {
	ID                         uint64 `gorm:"primaryKey"`
	SkuID                      uint64
	TeamID                     uint64
	TxID                       uint64
	TxItemID                   uint64
	WarehouseID                uint64
	SupplierID                 uint64
	Count                      uint64
	UnitPrice                  uint64
	UnitShippingCost           uint64
	UnitAdditionalShippingCost uint64
	Notes                      *string
	CreatedAt                  time.Time
}

func (SkuLostSlot) TableName() string {
	return "stock_sku_lost_slots"
}
