package inventory_v1

import (
	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// SoonCutoff is soonCutoff, for the batch list's tests of the Jakarta-day edge.
var SoonCutoff = soonCutoff

// ReshipLineFree is reshipLineFree, the reship choices' "a broken line still has units free" — for the goods-missing
// perf probe's A/B against P2's shape (custom_shipment_missing_perf_test.go).
const ReshipLineFree = reshipLineFree

// SupplierSoldScan is supplierSoldScan — one (supplier, group key)'s sold figures as SupplierGoods merges them.
type SupplierSoldScan = supplierSoldScan

// SupplierSoldRead is the shape of SupplierGoods' sold read.
type SupplierSoldRead = func(db *gorm.DB, group inventoryv1.SupplierGoodsGroup, warehouseID uint64, ids []uint64) ([]SupplierSoldScan, error)

// WithSupplierGoodsSold runs fn with SupplierGoods reading its sold figures through `read` — the old ledger read, kept
// verbatim in supplier_sold_totals_test.go — then puts the totals read back: the REAL handler answers both ways on one
// fixture (the equality tests) and on one seed (the timing). The package's tests run one at a time (no t.Parallel).
func WithSupplierGoodsSold(read SupplierSoldRead, fn func()) {
	before := supplierGoodsSold
	supplierGoodsSold = read

	defer func() {
		supplierGoodsSold = before
	}()

	fn()
}

// HeldTotals is heldTotalsOf as the response carries it (its size given) — the warehouse's product list's summary cards:
// `everyHeld` sums the whole warehouse with no id list, else over `narrowed`. The test that pins the two paths equal
// when nothing narrows calls both (backlog #446).
func HeldTotals(db *gorm.DB, warehouseID uint64, narrowed []uint64, everyHeld bool, products int64) (*inventoryv1.WarehouseStockListTotals, error) {
	totals, err := heldTotalsOf(db, warehouseID, narrowed, everyHeld, products)
	if err != nil {
		return nil, err
	}

	return totals.proto(products), nil
}
