package stock_service_models

import "time"

// SkuStatement is a row of `stock_sku_statements` — one SKU in one warehouse, summarised. Only ever written by an
// INSERT … ON CONFLICT that adds in SQL (see stock_v1/statements.go), never read-modify-written.
type SkuStatement struct {
	ID           uint64 `gorm:"primaryKey"`
	SkuID        uint64
	WarehouseID  uint64
	StockOngoing int64
	StockReady   int64
	StockLost    int64
	StockBroken  int64
	CreatedAt    time.Time
	UpdatedAt    time.Time
}

func (SkuStatement) TableName() string {
	return "stock_sku_statements"
}
