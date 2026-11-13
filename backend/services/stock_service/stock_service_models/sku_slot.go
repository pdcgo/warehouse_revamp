package stock_service_models

import "time"

// SkuSlot is a row of `stock_sku_slots` — good units of one line on one rack, with their frozen unit costs.
type SkuSlot struct {
	ID                         uint64 `gorm:"primaryKey"`
	Count                      uint64
	SkuID                      uint64
	SupplierID                 uint64
	TxID                       uint64
	TxItemID                   uint64
	WarehouseID                uint64
	RackID                     uint64
	TeamID                     uint64
	UnitPrice                  uint64
	UnitShippingCost           uint64
	UnitAdditionalShippingCost uint64
	CreatedAt                  time.Time
}

func (SkuSlot) TableName() string {
	return "stock_sku_slots"
}
