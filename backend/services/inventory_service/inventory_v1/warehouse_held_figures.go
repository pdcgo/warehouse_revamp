package inventory_v1

import (
	"strconv"
	"strings"
	"time"

	"gorm.io/gorm"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE HELD FIGURES — a product's stock value here and when it was last counted here, the warehouse's product page's two
// rules (ProductStockSummary's `ready_value` and `last_counted_unix`). ONE definition of each, read by the product page
// for one product and by the warehouse's product list (WarehouseStockList's FIGURES and TOTALS,
// the-warehouse-product-pages-take-the-selling-shape) for a page of them, so the list and the page can never disagree.

// warehouseBatches is a warehouse's batch ledger — the rows its stock value sums. Every batch carries its price, so no
// unit's cost is unknown, and a batch emptied to 0 units is worth exactly 0.
func warehouseBatches(db *gorm.DB, warehouseID uint64) *gorm.DB {
	return db.
		Model(&models.Batch{}).
		Where("warehouse_id = ?", warehouseID)
}

// stockValueSum is the stock value of a set of batches — their `stock_valuation`, summed.
const stockValueSum = "SUM(stock_valuation)"

// warehouseStockValue is a warehouse's STOCK VALUE, one row per product: its batches' value (stockValueSum). A product
// whose batches are all emptied reads 0. Every product with a batch here has a row — the held set itself
// (heldProductIDs' set); a product only linked here, never received, has none and reads 0.
func warehouseStockValue(db *gorm.DB, warehouseID uint64) *gorm.DB {
	return warehouseBatches(db, warehouseID).
		Select("product_id, " + stockValueSum + " AS stock_value").
		Group("product_id")
}

// stockValueRow is one product's stock value in one warehouse.
type stockValueRow struct {
	ProductID  uint64
	StockValue float64
}

// stockValueOf is the stock value here of the given products, by id — warehouseStockValue narrowed to them, the ids as ONE
// array parameter. A product with no batch here is absent, and reads 0.
func stockValueOf(db *gorm.DB, warehouseID uint64, productIDs []uint64) (map[uint64]float64, error) {
	values := make(map[uint64]float64, len(productIDs))
	if len(productIDs) == 0 {
		return values, nil
	}

	var rows []stockValueRow

	err := warehouseStockValue(db, warehouseID).
		Where("product_id = ANY(CAST(? AS bigint[]))", uint64Array(productIDs)).
		Find(&rows).
		Error
	if err != nil {
		return nil, err
	}

	for _, row := range rows {
		values[row.ProductID] = row.StockValue
	}

	return values, nil
}

// lastCountedRow is one product's newest count in one warehouse.
type lastCountedRow struct {
	ProductID   uint64
	LastCounted time.Time
}

// lastCountedOf is when each of the given products was last COUNTED in this warehouse, by id — the newer of
//   - a recount: its rack row in the placement ledger, of the adjustment kind (an Adjust ▸ Recount), and
//   - a FINISHED stock count that held a row of it — the count's `finalized_at` (an active or cancelled one counts nothing),
//
// this warehouse's only. ONE statement for the lot, grouped by product, the ids as one array parameter. A product never
// counted here is absent. A finished count always has its `finalized_at` (the table's CHECK), so no row here is NULL.
func lastCountedOf(db *gorm.DB, warehouseID uint64, productIDs []uint64) (map[uint64]time.Time, error) {
	counted := make(map[uint64]time.Time, len(productIDs))
	if len(productIDs) == 0 {
		return counted, nil
	}

	ids := uint64Array(productIDs)

	var rows []lastCountedRow

	err := db.
		Raw(`SELECT c.product_id, MAX(c.counted_at) AS last_counted
		FROM (
		    SELECT l.product_id, l.created_at AS counted_at
		    FROM product_placement_logs l
		    WHERE l.warehouse_id = ? AND l.product_id = ANY(CAST(? AS bigint[])) AND l.change_type = ?
		    UNION ALL
		    SELECT ss.product_id, o.finalized_at
		    FROM opname_session_snapshots ss
		    JOIN opname_sessions o ON o.id = ss.opname_session_id
		    WHERE ss.warehouse_id = ? AND ss.product_id = ANY(CAST(? AS bigint[])) AND o.status = ?
		) c
		GROUP BY c.product_id`,
			warehouseID, ids, string(models.TxAdjustment),
			warehouseID, ids, string(models.OpnameFinish)).
		Scan(&rows).
		Error
	if err != nil {
		return nil, err
	}

	for _, row := range rows {
		counted[row.ProductID] = row.LastCounted
	}

	return counted, nil
}

// heldTotalsRow is the summary cards' sums over a narrowed list — its size is the page's total, not summed here.
type heldTotalsRow struct {
	AtZero int64
	Units  int64
	Value  float64
}

// heldTotalsScan is what the totals statement reads: how many of the list's products have units here now, their units,
// their value.
type heldTotalsScan struct {
	Stocked int64
	Units   int64
	Value   float64
}

// heldTotalsOf is the summary cards' sums over the WHOLE narrowed list of `products` products, never a page: how many of
// them have 0 units here now (the list's size less those with units), their units on hand (warehouseOnHand — the STOCK
// slice's figure) and their stock value (stockValueSum over their batches — the FIGURES slice's rule, summed once rather
// than per product first), in ONE statement of two one-row aggregates side by side — never a join of two per-product
// aggregates, which the planner can turn into a nested loop when it misjudges the id list's size.
//
// everyLinked: nothing narrows the list, so it IS every product linked here (a-warehouses-product-list-is-its-links) —
// summed over the warehouse's batches and shelves of its linked products (`IN` the warehouse's `warehouse_products`
// rows), no id list carried: the cards sum exactly the list's set, a product with stock here but no link counting
// nowhere. Otherwise `narrowed` is every match's id (product_service's, the same narrowing as the page's), bound ONCE as
// an array and joined as a set (`IN (SELECT …)` hashes it; `= ANY($1)` under pgx's generic plan compares every row to
// every id); an empty one sums nothing.
func heldTotalsOf(db *gorm.DB, warehouseID uint64, narrowed []uint64, everyLinked bool, products int64) (heldTotalsRow, error) {
	if !everyLinked && len(narrowed) == 0 {
		return heldTotalsRow{}, nil
	}

	batches := warehouseBatches(db, warehouseID)
	onHand := warehouseOnHand(db, warehouseID)

	if everyLinked {
		links := warehouseLinks(db, warehouseID).Select("product_id")

		batches = batches.Where("product_id IN (?)", links)
		onHand = onHand.Where("product_id IN (?)", links)
	} else {
		batches = batches.Where("product_id IN (SELECT product_id FROM narrowed)")
		onHand = onHand.Where("product_id IN (SELECT product_id FROM narrowed)")
	}

	value := batches.Select("COALESCE(" + stockValueSum + ", 0) AS value")

	statement := `SELECT o.stocked, o.units, v.value
		FROM (SELECT COUNT(*) FILTER (WHERE x.on_hand > 0) AS stocked, COALESCE(SUM(x.on_hand), 0) AS units FROM (?) x) o
		CROSS JOIN (?) v`
	args := []any{onHand, value}

	if !everyLinked {
		statement = `WITH narrowed AS (SELECT unnest(CAST(? AS bigint[])) AS product_id) ` + statement
		args = []any{uint64Array(narrowed), onHand, value}
	}

	var scan heldTotalsScan

	err := db.
		Raw(statement, args...).
		Scan(&scan).
		Error
	if err != nil {
		return heldTotalsRow{}, err
	}

	return heldTotalsRow{AtZero: max(products-scan.Stocked, 0), Units: scan.Units, Value: scan.Value}, nil
}

// proto is the response's totals: the sums, and the narrowed list's size (the page's total).
func (r heldTotalsRow) proto(products int64) *inventoryv1.WarehouseStockListTotals {
	return &inventoryv1.WarehouseStockListTotals{
		Products: uint64(products),
		AtZero:   uint64(r.AtZero),
		Units:    r.Units,
		Value:    r.Value,
	}
}

// uint64Array is a Postgres bigint array literal bound as ONE parameter — a page's or a narrowed list's ids, never N
// placeholders.
func uint64Array(values []uint64) string {
	parts := make([]string, 0, len(values))
	for _, v := range values {
		parts = append(parts, strconv.FormatUint(v, 10))
	}

	return "{" + strings.Join(parts, ",") + "}"
}
