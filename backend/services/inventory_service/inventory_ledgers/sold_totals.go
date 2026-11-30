package inventory_ledgers

import (
	"cmp"
	"fmt"
	"maps"
	"slices"
	"strings"
	"sync/atomic"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// THE SUPPLIER'S RUNNING SOLD TOTALS (docs/business/supplier/context_decision.md — a-supplier-keeps-running-sold-totals:
// "upserted inside the order take's and every rollback's own stock transaction … A cancel that removes a key's newest
// order re-reads *Pesanan terakhir* exactly, under that key's row lock"). Table: inventory 00066.
//
// noteLogs notes every `order` batch row on the transaction's report, per order transaction and key — the batch's
// (supplier, store, product, warehouse); ReverseBatchLogs notes the time of the take it reverses. After the change
// rows, StockReport.write upserts `inventory_supplier_sold_totals` in ONE multi-row statement, keys sorted — so every
// writer of order rows keeps the totals by construction, as every writer of batch rows keeps the change report. Today
// those writers are the take (PostOrder, OrderTransactionCreate) and its rollback (RollbackTake through releaseByKey:
// OrderTransactionRelease and the InventoryTxCancel and OrderCancelled listeners). A return, a found from a lost order,
// a transfer's cancel and a parcel sample's cancel write rows of other types and leave the sold figures as they are.
//
// Per order transaction, a take's rows are all negative and its rollback's all positive (a-rollback-reverses-its-log-rows:
// it flips EVERY row the take wrote, once). So a take adds its units, counts its order +1 on each key it touched, +1 on
// the first product of each (supplier, store, warehouse) and +1 on the first (store, product) of each (supplier,
// warehouse) — *dari N transaksi* counts an order once at each grain — and raises the last order to its time; its
// rollback adds the same with the sign flipped. A last order cannot be "un-raised": where the upsert RETURNS the reversed
// take's own time as a key's last order, that key's newest STANDING order is re-read from the ledger in a statement of
// its own — after the upsert holds the key's row, so (READ COMMITTED: a fresh snapshot per statement) it reads every
// take committed before it, while a take still in flight upserts after it and raises the figure itself. Re-read inside
// the upsert (one snapshot, taken before the row lock was won) it would lose a take that committed in between.
//
// CONCURRENCY: the totals rows are the transaction's LAST locks — after the door and change rows, keys sorted
// (supplier, store, product, warehouse); the re-read updates only rows the upsert already holds (lock-order.md).

// SoldKey is one inventory_supplier_sold_totals row's identity.
type SoldKey struct {
	SupplierID  uint64
	StoreID     uint64
	ProductID   uint64
	WarehouseID uint64
}

func compareSoldKeys(a, b SoldKey) int {
	return cmp.Or(
		cmp.Compare(a.SupplierID, b.SupplierID),
		cmp.Compare(a.StoreID, b.StoreID),
		cmp.Compare(a.ProductID, b.ProductID),
		cmp.Compare(a.WarehouseID, b.WarehouseID),
	)
}

// soldNote is one order transaction's `order` rows in this stock transaction: the units per key, and which way they
// went — out (a take) or back (its rollback).
type soldNote struct {
	units map[SoldKey]int64
	out   bool
	back  bool
}

// soldDelta is what the stock transaction adds to one totals row.
type soldDelta struct {
	sold           int64
	orders         int64
	ordersStore    int64
	ordersSupplier int64
	// The newest take time among the transaction's takes on the key; nil when it only rolls back.
	last *time.Time
}

// soldReversal is a rolled-back take: its time and the keys it touched.
type soldReversal struct {
	takenAt time.Time
	keys    []SoldKey
}

// soldColumns is the parameters one totals row binds.
const soldColumns = 9

// soldTotalsOff is a perfaudit build's before/after switch (sold_totals_switch_perfaudit.go); nothing else sets it.
var soldTotalsOff atomic.Bool

// noteSold adds one written log row to the totals' notes — an `order` row of a batch naming a supplier only.
func (r *StockReport) noteSold(l *inventory_service_models.BatchLog, b *inventory_service_models.Batch) {
	if l.ChangeType != string(inventory_service_models.TxOrder) || b.SupplierID == 0 || l.ChangeCount == 0 {
		return
	}

	note := r.sold[l.TransactionID]
	if note == nil {
		note = &soldNote{units: map[SoldKey]int64{}}
		r.sold[l.TransactionID] = note
	}

	key := SoldKey{SupplierID: b.SupplierID, StoreID: b.SupplierChannelID, ProductID: b.ProductID, WarehouseID: b.WarehouseID}
	note.units[key] += l.ChangeCount

	if l.ChangeCount < 0 {
		note.out = true
	} else {
		note.back = true
	}
}

// noteReversal notes the time of the take a rollback reverses — the newest of its `order` rows (all one: the take's
// transaction time) — so the totals know whether it was some key's last order. A reversal of rows of another type (a
// transfer's out-leg, a sample) notes nothing.
func noteReversal(tx *gorm.DB, transactionID uint64, logs []inventory_service_models.BatchLog) error {
	var takenAt time.Time

	found := false

	for _, l := range logs {
		if l.ChangeType != string(inventory_service_models.TxOrder) || l.ChangeCount >= 0 {
			continue
		}

		if !found || l.CreatedAt.After(takenAt) {
			takenAt = l.CreatedAt
			found = true
		}
	}

	if !found {
		return nil
	}

	report := reportOf(tx)
	if report == nil {
		return ErrNoStockReport
	}

	report.reversedAt[transactionID] = takenAt

	return nil
}

// soldDeltas folds the notes into one delta per key, and lists the reversed takes. A transaction whose order rows go
// both ways in one stock transaction, or come back with no rollback naming its take, is refused: no writer does either
// today, and a new one must say what it means for the figures before it writes.
func (r *StockReport) soldDeltas() (map[SoldKey]*soldDelta, []soldReversal, error) {
	deltas := map[SoldKey]*soldDelta{}

	var reversals []soldReversal

	for _, id := range slices.Sorted(maps.Keys(r.sold)) {
		note := r.sold[id]

		if note.out && note.back {
			return nil, nil, fmt.Errorf("sold totals: transaction %d takes and gives back order units in one stock transaction", id)
		}

		keys := slices.SortedFunc(maps.Keys(note.units), compareSoldKeys)
		sign := int64(1)

		var raised *time.Time

		if note.back {
			takenAt, ok := r.reversedAt[id]
			if !ok {
				return nil, nil, fmt.Errorf("sold totals: order units given back to transaction %d outside its rollback", id)
			}

			sign = -1
			reversals = append(reversals, soldReversal{takenAt: takenAt, keys: keys})
		} else {
			now := r.now
			raised = &now
		}

		// In key order the first key of a (supplier, store, warehouse) is its lowest product, and the first of a
		// (supplier, warehouse) its lowest (store, product) — the backfill's marks (inventory 00066).
		inStore := map[[3]uint64]bool{}
		inSupplier := map[[2]uint64]bool{}

		for _, k := range keys {
			d := deltas[k]
			if d == nil {
				d = &soldDelta{}
				deltas[k] = d
			}

			d.sold -= note.units[k]
			d.orders += sign

			store := [3]uint64{k.SupplierID, k.StoreID, k.WarehouseID}
			if !inStore[store] {
				inStore[store] = true
				d.ordersStore += sign
			}

			supplier := [2]uint64{k.SupplierID, k.WarehouseID}
			if !inSupplier[supplier] {
				inSupplier[supplier] = true
				d.ordersSupplier += sign
			}

			if raised != nil && (d.last == nil || raised.After(*d.last)) {
				d.last = raised
			}
		}
	}

	return deltas, reversals, nil
}

// soldRow is one totals row the upsert returned.
type soldRow struct {
	SupplierID  uint64
	StoreID     uint64
	ProductID   uint64
	WarehouseID uint64
	LastOrderAt *time.Time
}

// writeSold is the transaction's last statements: the totals upsert, keys sorted, one per thousand keys; then, for the
// keys whose last order was a take this transaction rolled back, the exact re-read.
func (r *StockReport) writeSold(tx *gorm.DB) error {
	if len(r.sold) == 0 || soldTotalsOff.Load() {
		return nil
	}

	deltas, reversals, err := r.soldDeltas()
	if err != nil {
		return err
	}

	keys := slices.SortedFunc(maps.Keys(deltas), compareSoldKeys)
	last := make(map[SoldKey]*time.Time, len(keys))

	for start := 0; start < len(keys); start += reportBatchSize {
		chunk := keys[start:min(start+reportBatchSize, len(keys))]

		values := make([]string, 0, len(chunk))
		args := make([]any, 0, len(chunk)*soldColumns)

		for _, k := range chunk {
			d := deltas[k]

			var raised any
			if d.last != nil {
				raised = *d.last
			}

			values = append(values, "(?, ?, ?, ?, ?, ?, ?, ?, CAST(? AS timestamptz))")
			args = append(args, k.SupplierID, k.StoreID, k.ProductID, k.WarehouseID, d.sold, d.orders, d.ordersStore,
				d.ordersSupplier, raised)
		}

		var back []soldRow

		err = tx.
			Raw(`
INSERT INTO inventory_supplier_sold_totals AS t
    (supplier_id, store_id, product_id, warehouse_id, sold_units, orders, orders_store, orders_supplier, last_order_at)
VALUES `+strings.Join(values, ", ")+`
ON CONFLICT (supplier_id, store_id, product_id, warehouse_id) DO UPDATE SET
    sold_units      = t.sold_units + EXCLUDED.sold_units,
    orders          = t.orders + EXCLUDED.orders,
    orders_store    = t.orders_store + EXCLUDED.orders_store,
    orders_supplier = t.orders_supplier + EXCLUDED.orders_supplier,
    last_order_at   = GREATEST(t.last_order_at, EXCLUDED.last_order_at)
RETURNING supplier_id, store_id, product_id, warehouse_id, last_order_at`, args...).
			Scan(&back).
			Error
		if err != nil {
			return fmt.Errorf("sold totals: %w", err)
		}

		for _, row := range back {
			last[SoldKey{SupplierID: row.SupplierID, StoreID: row.StoreID, ProductID: row.ProductID, WarehouseID: row.WarehouseID}] = row.LastOrderAt
		}
	}

	return rereadLastOrders(tx, reversals, last)
}

// lastStandingOrder is *Pesanan terakhir* of the row `t` re-read from the ledger with the old reads' own netting: the
// newest take time of an order transaction whose `order` rows on the key's batches still net below 0 — NULL when none
// does. By batches_supplier_product_idx, then each batch's order rows by batch_logs_batch_idx.
const lastStandingOrder = `
SELECT MAX(x.taken_at)
FROM (
    SELECT l.transaction_id,
           SUM(l.change_count) AS net,
           MAX(l.created_at) FILTER (WHERE l.change_count < 0) AS taken_at
    FROM batches b
    CROSS JOIN LATERAL (
        SELECT transaction_id, change_count, created_at
        FROM batch_logs
        WHERE batch_id = b.id AND change_type = 'order'
        OFFSET 0
    ) l
    WHERE b.supplier_id = t.supplier_id AND b.supplier_channel_id = t.store_id
      AND b.product_id = t.product_id AND b.warehouse_id = t.warehouse_id
    GROUP BY l.transaction_id
) x
WHERE x.net < 0`

// rereadLastOrders re-reads the last order of every key whose returned last order is a rolled-back take's time — ONE
// statement, run only when there is such a key, over rows the upsert already locked (it waits on nobody, so its snapshot
// is taken after every take that touched them committed).
func rereadLastOrders(tx *gorm.DB, reversals []soldReversal, last map[SoldKey]*time.Time) error {
	seen := map[SoldKey]bool{}

	var keys []SoldKey

	for _, rv := range reversals {
		for _, k := range rv.keys {
			at := last[k]
			if at == nil || !at.Equal(rv.takenAt) || seen[k] {
				continue
			}

			seen[k] = true
			keys = append(keys, k)
		}
	}

	if len(keys) == 0 {
		return nil
	}

	slices.SortFunc(keys, compareSoldKeys)

	suppliers := make([]int64, 0, len(keys))
	stores := make([]int64, 0, len(keys))
	products := make([]int64, 0, len(keys))
	warehouses := make([]int64, 0, len(keys))

	for _, k := range keys {
		suppliers = append(suppliers, int64(k.SupplierID))
		stores = append(stores, int64(k.StoreID))
		products = append(products, int64(k.ProductID))
		warehouses = append(warehouses, int64(k.WarehouseID))
	}

	err := tx.Exec(`
UPDATE inventory_supplier_sold_totals AS t
SET last_order_at = (`+lastStandingOrder+`)
FROM unnest(CAST(? AS bigint[]), CAST(? AS bigint[]), CAST(? AS bigint[]), CAST(? AS bigint[]))
     AS k(supplier_id, store_id, product_id, warehouse_id)
WHERE t.supplier_id = k.supplier_id AND t.store_id = k.store_id
  AND t.product_id = k.product_id AND t.warehouse_id = k.warehouse_id`,
		int64Array(suppliers), int64Array(stores), int64Array(products), int64Array(warehouses),
	).Error
	if err != nil {
		return fmt.Errorf("sold totals: re-read the last order of %d key(s): %w", len(keys), err)
	}

	return nil
}
