package inventory_v1

import (
	"context"

	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_mutations"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// PostCountDebts is postCountDebts — what a count's finalize (and a found's approval) posts to liability inside its
// transaction, one pair per owning team: the lock-order race test hands it the teams in both orders (#514).
func (s *Service) PostCountDebts(
	ctx context.Context,
	tx *gorm.DB,
	warehouseID, actor uint64,
	posted []inventory_mutations.CountTransaction,
) error {
	return s.postCountDebts(ctx, tx, warehouseID, actor, posted)
}

// WithoutRestockListCorrectionCounts runs fn with RestockRequestList leaving each line's `missing_by_correction` 0 — the
// list as it read before backlog #479 — then puts the fill back: the perf probe times the list both ways on one seed
// (restock_request_list_perf_test.go). The package's tests run one at a time (no t.Parallel).
func WithoutRestockListCorrectionCounts(fn func()) {
	before := restockListCorrectionCounts
	restockListCorrectionCounts = func(*gorm.DB, []inventory_service_models.Restock, []*inventoryv1.RestockRequest) error {
		return nil
	}

	defer func() {
		restockListCorrectionCounts = before
	}()

	fn()
}

// WithoutTransferListCorrectionCounts runs fn with WarehouseTransferList leaving each line's `missing_by_correction` 0 —
// the list as it read before backlog #480 — then puts the fill back: the perf probe times the list both ways on one seed
// (warehouse_transfer_list_corrections_perf_test.go). The package's tests run one at a time (no t.Parallel).
func WithoutTransferListCorrectionCounts(fn func()) {
	before := transferListCorrectionCounts
	transferListCorrectionCounts = func(*gorm.DB, []inventory_service_models.WarehouseTransfer, []*inventoryv1.WarehouseTransfer) error {
		return nil
	}

	defer func() {
		transferListCorrectionCounts = before
	}()

	fn()
}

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
// `everyLinked` sums the warehouse's linked products with no id list, else over `narrowed`. The test that pins the two
// paths equal when nothing narrows calls both (backlog #446, #563).
func HeldTotals(db *gorm.DB, warehouseID uint64, narrowed []uint64, everyLinked bool, products int64) (*inventoryv1.WarehouseStockListTotals, error) {
	totals, err := heldTotalsOf(db, warehouseID, narrowed, everyLinked, products)
	if err != nil {
		return nil, err
	}

	return totals.proto(products), nil
}
