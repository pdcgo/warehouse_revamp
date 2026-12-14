package inventory_service_models

import "time"

// SupplierSoldTotal is a row of `inventory_supplier_sold_totals` (inventory 00066) — a supplier's running sold totals
// per store × product × warehouse (a-supplier-keeps-running-sold-totals): the units its orders took, its standing
// orders counted at the key, once per order at the store (`OrdersStore`) and once per order at the supplier
// (`OrdersSupplier`), and its newest standing order's take time. Written only by the stock transaction's report
// (inventory_ledgers/sold_totals.go), never by a handler. StoreID 0 = a batch naming no store.
type SupplierSoldTotal struct {
	SupplierID     uint64 `gorm:"primaryKey;autoIncrement:false"`
	StoreID        uint64 `gorm:"primaryKey;autoIncrement:false"`
	ProductID      uint64 `gorm:"primaryKey;autoIncrement:false"`
	WarehouseID    uint64 `gorm:"primaryKey;autoIncrement:false"`
	SoldUnits      int64
	Orders         int64
	OrdersStore    int64
	OrdersSupplier int64
	LastOrderAt    *time.Time
}

func (SupplierSoldTotal) TableName() string {
	return "inventory_supplier_sold_totals"
}
