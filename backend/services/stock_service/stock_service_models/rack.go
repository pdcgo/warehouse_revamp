// Package stock_service_models holds stock_service's rows. The schema is owned by goose (../db_migrations); GORM only
// reads and writes rows.
package stock_service_models

import "time"

// Rack is a row of `stock_racks` — one shelf of one warehouse (rack_flow.md).
type Rack struct {
	ID          uint64 `gorm:"primaryKey"`
	WarehouseID uint64
	Name        string
	ImageURL    *string `gorm:"column:image_url"`
	CreatedAt   time.Time
	UpdatedAt   time.Time
}

func (Rack) TableName() string {
	return "stock_racks"
}
