package stock_service_models

import "time"

// SkuBrokenSlot is a row of `stock_sku_broken_slots` — units of one line that arrived broken, kept on a rack.
type SkuBrokenSlot struct {
	ID                         uint64 `gorm:"primaryKey"`
	SkuID                      uint64
	TeamID                     uint64
	TxID                       uint64
	TxItemID                   uint64
	WarehouseID                uint64
	SupplierID                 uint64
	Count                      uint64
	RackID                     uint64
	UnitPrice                  uint64
	UnitShippingCost           uint64
	UnitAdditionalShippingCost uint64
	Notes                      *string
	ImageOfProofURL            *string `gorm:"column:image_of_proof_url"`
	CreatedAt                  time.Time
}

func (SkuBrokenSlot) TableName() string {
	return "stock_sku_broken_slots"
}
