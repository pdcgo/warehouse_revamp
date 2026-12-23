package inventory_v1

import (
	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_ledgers"
	"github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// A RESTOCK ON ANALYTIC'S RESTOCK, write by write (docs/business/analytic/rpc_provide_decision.md —
// the-restock-metric-is-the-owners-fourteen-fields, how each reads before the accept:
// the-restock-before-the-accept-prototype-is-accepted). Each restock write notes what it moved on the transaction's
// stock report, which writes it as the transaction's LAST statements — the door report row the accept already writes,
// keyed by the restock's warehouse and team and the line's product and supplier, on the transaction's Jakarta day
// (inventory_ledgers.NoteRestockFacts, NoteDoor) — and the restock's transaction marks under the same keys
// (inventory_ledgers.NoteMetricTransactions):
//
//	create        + created, every line · created transaction +1
//	edit          − created as it was, + created as it is (lines added / changed / removed, the shipping, the
//	              warehouse — a warehouse change leaves the old warehouse and reaches the new one that day, its created
//	              transaction with it); ongoing and arrived alike, the difference on the edit day
//	              (an-expense-correction-counts-on-the-day-it-is-made)
//	cancel        + cancel, every line · cancel transaction +1 — created is never lowered (the owner's A)
//	accept        broken and missing and their amounts, the courier's COD (Terima's final figure) · accepted
//	              transaction +1; the good units are the accept's change rows
//	correction    missing and its amount, signed, on the correction's day
//
// Lost on the way is in no field (the owner's B): mark lost and the sign of a lost box note nothing here.
//
// A line's AMOUNT is its share of the restock's total — the goods it was raised for plus the shipping its team paid,
// never the courier's COD (the-couriers-charge-stays-out-of-total) — the shipping spread over the units ORDERED as the
// landed price spreads it (inventory_mutations.LandedPrice, all-qty-is-every-unit-ordered); a missing or broken unit is
// that share over the line's units. The COD is spread the same way. So the lines of one restock add up to its total, and
// a product's or supplier's row is its lines' share (the-headline-is-the-sum-of-its-rows).
//
// A TRANSACTION is marked once per key the restock touches (its lines' product and supplier under its warehouse and
// team): the metric counts it once in each row (inventory_metric_restock.go).

// restockFigure is which pair of a restock's figures a write moves.
type restockFigure int

const (
	restockOrdered restockFigure = iota
	restockCancelled
)

// restockLineShare is a line's share of the restock's total: its goods plus the shipping over the units ordered.
func restockLineShare(rr *inventory_service_models.Restock, item inventory_service_models.RestockItem, allQty int64) float64 {
	share := item.Total
	if allQty > 0 {
		share += rr.ShipmentCost * float64(item.Count) / float64(allQty)
	}

	return share
}

// restockUnitsShare is `units` of a line at its share of the restock's total — a missing or broken unit's amount.
func restockUnitsShare(rr *inventory_service_models.Restock, item inventory_service_models.RestockItem, allQty, units int64) float64 {
	if item.Count <= 0 || units == 0 {
		return 0
	}

	return restockLineShare(rr, item, allQty) * float64(units) / float64(item.Count)
}

// restockShareFacts is the restock's lines as `figure`, signed: each line's units and its share of the total — its own
// goods plus the shipping over the units ordered — under the restock's warehouse and team as they are on `rr`.
func restockShareFacts(
	rr *inventory_service_models.Restock,
	items []inventory_service_models.RestockItem,
	figure restockFigure,
	sign int64,
) []inventory_ledgers.RestockFact {
	allQty := restockUnits(items)
	facts := make([]inventory_ledgers.RestockFact, 0, len(items))

	for i := range items {
		item := items[i]
		value := restockLineShare(rr, item, allQty)

		fact := restockLineKey(rr, item)

		switch figure {
		case restockOrdered:
			fact.Ordered = sign * item.Count
			fact.OrderedValue = float64(sign) * value
		case restockCancelled:
			fact.Cancel = sign * item.Count
			fact.CancelValue = float64(sign) * value
		}

		facts = append(facts, fact)
	}

	return facts
}

// restockCODFacts is the courier's charge at the door spread over the lines by the units ordered, as the landed price
// spreads it — none when there is no charge.
func restockCODFacts(
	rr *inventory_service_models.Restock,
	items []inventory_service_models.RestockItem,
	cod float64,
) []inventory_ledgers.RestockFact {
	allQty := restockUnits(items)
	if cod <= 0 || allQty <= 0 {
		return nil
	}

	facts := make([]inventory_ledgers.RestockFact, 0, len(items))

	for i := range items {
		fact := restockLineKey(rr, items[i])
		fact.COD = cod * float64(items[i].Count) / float64(allQty)

		facts = append(facts, fact)
	}

	return facts
}

// restockLineKey is a line's door key — the accept's (restock_request_accept.go): the restock's warehouse and team, the
// line's product and supplier (0 = none).
func restockLineKey(rr *inventory_service_models.Restock, item inventory_service_models.RestockItem) inventory_ledgers.RestockFact {
	return inventory_ledgers.RestockFact{
		WarehouseID: rr.WarehouseID,
		TeamID:      rr.TeamID,
		ProductID:   item.ProductID,
		SupplierID:  derefID(item.SupplierID),
	}
}

// restockUnits is every unit the lines order (all-qty-is-every-unit-ordered).
func restockUnits(items []inventory_service_models.RestockItem) int64 {
	var units int64
	for i := range items {
		units += items[i].Count
	}

	return units
}

// restockMarks is one mark per key the restock's lines touch (a product appears once per restock, so one per line),
// under its warehouse and team as they are on `rr` — `sum` the figure the write moves.
func restockMarks(
	rr *inventory_service_models.Restock,
	items []inventory_service_models.RestockItem,
	sum inventory_ledgers.MetricTransactionSum,
) []inventory_ledgers.MetricTransactionMark {
	marks := make([]inventory_ledgers.MetricTransactionMark, 0, len(items))

	for i := range items {
		marks = append(marks, inventory_ledgers.MetricTransactionMark{
			MetricTransactionKey: inventory_ledgers.MetricTransactionKey{
				Source:      inventory_ledgers.MarkRestock,
				RefID:       rr.ID,
				WarehouseID: rr.WarehouseID,
				TeamID:      rr.TeamID,
				ProductID:   items[i].ProductID,
				SupplierID:  derefID(items[i].SupplierID),
			},
			MetricTransactionSum: sum,
		})
	}

	return marks
}

// restockCreatedMoves are a warehouse change's created-transaction marks: every key the restock's created transaction
// sits under now (its marks netting to non-zero — the lines it was raised with, wherever an earlier change put them)
// taken out, and the same product and supplier put under the new warehouse. Read under the restock's row lock, which
// every write of it takes first, so no other write of the restock moves them meanwhile. A restock with no marks (raised
// before they were kept and not re-folded) moves nothing.
func restockCreatedMoves(tx *gorm.DB, rr *inventory_service_models.Restock, newWarehouse uint64) ([]inventory_ledgers.MetricTransactionMark, error) {
	var held []struct {
		WarehouseID uint64
		TeamID      uint64
		ProductID   uint64
		SupplierID  uint64
		Created     int64
	}

	err := tx.Raw(`
SELECT warehouse_id, team_id, product_id, supplier_id, SUM(created) AS created
FROM inventory_metric_transactions
WHERE source = ? AND ref_id = ?
GROUP BY warehouse_id, team_id, product_id, supplier_id
HAVING SUM(created) <> 0
ORDER BY warehouse_id, team_id, product_id, supplier_id`, inventory_ledgers.MarkRestock, rr.ID).
		Scan(&held).
		Error
	if err != nil {
		return nil, err
	}

	marks := make([]inventory_ledgers.MetricTransactionMark, 0, 2*len(held))

	for _, h := range held {
		if h.WarehouseID == newWarehouse {
			continue
		}

		key := inventory_ledgers.MetricTransactionKey{
			Source:      inventory_ledgers.MarkRestock,
			RefID:       rr.ID,
			WarehouseID: h.WarehouseID,
			TeamID:      h.TeamID,
			ProductID:   h.ProductID,
			SupplierID:  h.SupplierID,
		}

		marks = append(marks, inventory_ledgers.MetricTransactionMark{
			MetricTransactionKey: key,
			MetricTransactionSum: inventory_ledgers.MetricTransactionSum{Created: -h.Created},
		})

		key.WarehouseID = newWarehouse

		marks = append(marks, inventory_ledgers.MetricTransactionMark{
			MetricTransactionKey: key,
			MetricTransactionSum: inventory_ledgers.MetricTransactionSum{Created: h.Created},
		})
	}

	return marks, nil
}
