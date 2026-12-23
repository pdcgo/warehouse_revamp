package inventory_ledgers

import (
	"cmp"
	"fmt"
	"slices"
	"strings"

	"gorm.io/gorm"
)

// A RESTOCK'S TRANSACTIONS on Analytic (docs/business/analytic/rpc_provide_decision.md —
// the-restock-metric-is-the-owners-fourteen-fields: created, accepted and cancel transaction). A count of restocks
// cannot ride the door report: one restock lands in a row per product and supplier there, so the rows' sum would count
// it once per line. Each restock write that makes or moves a transaction notes a MARK per key it touches instead —
// +1 (or −1, a warehouse change's old side) under the restock's warehouse and team and a line's product and supplier —
// kept per restock in `inventory_metric_transactions`, and the metric counts each restock ONCE in each row it touches:
// the sign of its marks' sum there (inventory_v1/inventory_metric_restock.go). So by product or supplier the rows'
// counts need not add up to the headline (as Ongoing stock's), while by day, team or warehouse they do.
//
// The marks are written with the door rows, in the transaction's last statements (StockTransaction): one upsert per
// thousand keys, sorted, after the door rows and before the change rows. A key belongs to one restock, whose writes
// already queue on its row lock, so two transactions never meet on a mark row.

// MarkRestock is the restock source of a mark — the only one so far.
const MarkRestock = "restock"

// markColumns is the parameters one mark row binds.
const markColumns = 10

// MetricTransactionKey is one inventory_metric_transactions row's identity, the day aside: a source's transaction (a
// restock) under one key.
type MetricTransactionKey struct {
	Source      string
	RefID       uint64
	WarehouseID uint64
	TeamID      uint64
	ProductID   uint64
	SupplierID  uint64
}

// MetricTransactionSum is what a transaction moved of one key's marks — each signed.
type MetricTransactionSum struct {
	Created   int64
	Accepted  int64
	Cancelled int64
}

// MetricTransactionMark is one mark a write notes: its key and what it moves.
type MetricTransactionMark struct {
	MetricTransactionKey
	MetricTransactionSum
}

// NoteMetricTransactions adds marks to the transaction's report, on the transaction's day. Marks under one key net first
// — a warehouse moved and moved back in one transaction writes nothing.
func NoteMetricTransactions(tx *gorm.DB, marks ...MetricTransactionMark) error {
	report := reportOf(tx)
	if report == nil {
		return ErrNoStockReport
	}

	for _, m := range marks {
		sum := report.marks[m.MetricTransactionKey]
		if sum == nil {
			sum = &MetricTransactionSum{}
			report.marks[m.MetricTransactionKey] = sum
		}

		sum.Created += m.Created
		sum.Accepted += m.Accepted
		sum.Cancelled += m.Cancelled
	}

	return nil
}

func (r *StockReport) writeMarks(tx *gorm.DB, day string) error {
	keys := make([]MetricTransactionKey, 0, len(r.marks))
	for k, s := range r.marks {
		if s.Created == 0 && s.Accepted == 0 && s.Cancelled == 0 {
			continue
		}

		keys = append(keys, k)
	}

	slices.SortFunc(keys, func(a, b MetricTransactionKey) int {
		return cmp.Or(
			cmp.Compare(a.Source, b.Source),
			cmp.Compare(a.RefID, b.RefID),
			cmp.Compare(a.WarehouseID, b.WarehouseID),
			cmp.Compare(a.TeamID, b.TeamID),
			cmp.Compare(a.ProductID, b.ProductID),
			cmp.Compare(a.SupplierID, b.SupplierID),
		)
	})

	for start := 0; start < len(keys); start += reportBatchSize {
		chunk := keys[start:min(start+reportBatchSize, len(keys))]

		values := make([]string, 0, len(chunk))
		args := make([]any, 0, len(chunk)*markColumns)

		for _, k := range chunk {
			s := r.marks[k]
			values = append(values, "(CAST(? AS date), ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())")
			args = append(args, day, k.Source, k.RefID, k.WarehouseID, k.TeamID, k.ProductID, k.SupplierID,
				s.Created, s.Accepted, s.Cancelled)
		}

		err := tx.Exec(`
INSERT INTO inventory_metric_transactions
    (day, source, ref_id, warehouse_id, team_id, product_id, supplier_id, created, accepted, cancelled, last_updated)
VALUES `+strings.Join(values, ", ")+`
ON CONFLICT (day, source, ref_id, warehouse_id, team_id, product_id, supplier_id) DO UPDATE SET
    created      = inventory_metric_transactions.created + EXCLUDED.created,
    accepted     = inventory_metric_transactions.accepted + EXCLUDED.accepted,
    cancelled    = inventory_metric_transactions.cancelled + EXCLUDED.cancelled,
    last_updated = NOW()`, args...).Error
		if err != nil {
			return fmt.Errorf("transaction marks: %w", err)
		}
	}

	return nil
}
