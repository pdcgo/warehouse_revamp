package inventory_v1

import (
	"fmt"
	"time"

	"gorm.io/gorm"

	models "github.com/pdcgo/warehouse_revamp/backend/services/inventory_service/inventory_service_models"
)

// WAREHOUSE TRANSFER'S WRITES (docs/business/analytic/rpc_provide_decision.md —
// warehouse-transfer-is-the-owners-sixteen-fields): `inventory_transfer_reports` (00074), one row per transfer, Jakarta
// day, warehouse and product. Four writers, each folding ITS act once, in its own stock transaction, after the stock it
// moved is written and while it holds THE TRANSFER ROW'S LOCK (every transfer status change takes it first —
// a-transfer-is-locked-before-any-status-change; the create inserts the row, so no one else sees it before commit):
//
//	the create      created — the out-leg's take, both sides, +1 transaction each (foldTransferCreated)
//	the cancel      created taken back — the out-leg's reversal, both sides, −1 transaction each (foldTransferCancelled)
//	the accept      accepted both sides (+1 transaction each), missing and broken under the receiver (foldTransferAccepted)
//	a correction    accepted both sides and missing against it, signed, no transaction (foldTransferCorrected)
//
// Mark lost, process, ship, arrive and an edit move no field (a lost transfer is in none — the owner's word for Restock,
// applied here). Out sits under the sending warehouse, in, missing and broken under the receiving one; every amount is
// the units at the price they left with — the out-leg's batch rows, which the in-leg's batches, the door's rows and a
// correction's pieces all copy (the-system-fills-a-transfers-prices). Each fold is ONE statement reading what its stock
// transaction just wrote, so the migration's re-fold (00074) rebuilds the same rows from the same tables.
//
// ⚠ LOCKS. The report rows are keyed by the transfer: two transfers never touch one row, and two acts on one transfer
// queue on its row lock — so the rows add no lock order of their own. They are upserted after the act's batch and rack
// rows, before the stock transaction's own report rows (inventory_ledgers.StockTransaction writes those last).

// transferReportUpsert adds a fold's rows `src` (day, transfer, warehouse, product, team, then the figure columns named
// in `cols`) onto the report: a row that exists keeps its figures and gains these.
func transferReportUpsert(cols []string, src string) string {
	list, adds := "", ""
	for _, c := range cols {
		list += ", " + c
		adds += fmt.Sprintf(",\n    %[1]s = inventory_transfer_reports.%[1]s + EXCLUDED.%[1]s", c)
	}

	return fmt.Sprintf(`
INSERT INTO inventory_transfer_reports (day, transfer_id, warehouse_id, product_id, team_id%s)
%s
ON CONFLICT (day, transfer_id, warehouse_id, product_id) DO UPDATE SET
    team_id = EXCLUDED.team_id,
    last_updated = NOW()%s`, list, src, adds)
}

// transferSides is the transfer's two warehouses as rows — the sender (`is_out`) and the receiver.
const transferSides = `(VALUES (CAST(@from AS bigint), TRUE), (CAST(@to AS bigint), FALSE)) AS s(warehouse_id, is_out)`

// legSum is a transaction's batch rows per product, signed as written: the units and their value. `@sign` picks the
// rows of one direction (−1 the take, +1 its reversal; 0 every row).
const legSum = `
SELECT b.product_id, SUM(l.change_count) AS units, SUM(l.change_valuation) AS value
FROM batch_logs l
JOIN batches b ON b.id = l.batch_id
WHERE l.transaction_id = @leg AND l.change_count * CAST(@sign AS bigint) >= 0
GROUP BY b.product_id`

var (
	// CREATED, both sides, from the out-leg's rows of one direction: the take (units out → created +, mark +1) or a
	// cancel's reversal (units back → created −, mark −1).
	foldTransferCreatedSQL = transferReportUpsert([]string{
		"out_created_count", "out_created_value", "out_created", "in_created_count", "in_created_value", "in_created",
	}, `
SELECT CAST(@day AS date), @transfer, s.warehouse_id, k.product_id, @team,
       CASE WHEN s.is_out THEN -k.units ELSE 0 END, CASE WHEN s.is_out THEN -k.value ELSE 0 END,
       CASE WHEN s.is_out THEN CAST(@mark AS bigint) ELSE 0 END,
       CASE WHEN s.is_out THEN 0 ELSE -k.units END, CASE WHEN s.is_out THEN 0 ELSE -k.value END,
       CASE WHEN s.is_out THEN 0 ELSE CAST(@mark AS bigint) END
FROM (`+legSum+`) k
CROSS JOIN `+transferSides)

	// ACCEPTED, every line of the transfer: the good units the in-leg minted (their batches' price), +1 transaction on
	// both sides; the door's missing and broken under the receiver.
	foldTransferAcceptedSQL = transferReportUpsert([]string{
		"out_accepted_count", "out_accepted_value", "out_accepted", "in_accepted_count", "in_accepted_value", "in_accepted",
		"missing_count", "missing_value", "broken_count", "broken_value",
	}, `
SELECT CAST(@day AS date), @transfer, s.warehouse_id, f.product_id, @team,
       CASE WHEN s.is_out THEN f.good ELSE 0 END, CASE WHEN s.is_out THEN f.good_value ELSE 0 END,
       CASE WHEN s.is_out THEN 1 ELSE 0 END,
       CASE WHEN s.is_out THEN 0 ELSE f.good END, CASE WHEN s.is_out THEN 0 ELSE f.good_value END,
       CASE WHEN s.is_out THEN 0 ELSE 1 END,
       CASE WHEN s.is_out THEN 0 ELSE f.missing END, CASE WHEN s.is_out THEN 0 ELSE f.missing_value END,
       CASE WHEN s.is_out THEN 0 ELSE f.broken END, CASE WHEN s.is_out THEN 0 ELSE f.broken_value END
FROM (
    SELECT i.product_id, COALESCE(g.units, 0) AS good, COALESCE(g.value, 0) AS good_value,
           COALESCE(p.missing, 0) AS missing, COALESCE(p.missing_value, 0) AS missing_value,
           COALESCE(p.broken, 0) AS broken, COALESCE(p.broken_value, 0) AS broken_value
    FROM warehouse_transfer_items i
    LEFT JOIN (`+legSum+`) g ON g.product_id = i.product_id
    LEFT JOIN (
        SELECT product_id,
               SUM(count) FILTER (WHERE problem_type = 'missing') AS missing,
               SUM(total) FILTER (WHERE problem_type = 'missing') AS missing_value,
               SUM(count) FILTER (WHERE problem_type = 'broken') AS broken,
               SUM(total) FILTER (WHERE problem_type = 'broken') AS broken_value
        FROM warehouse_transfer_problem_items
        WHERE transfer_id = @transfer
        GROUP BY product_id
    ) p ON p.product_id = i.product_id
    WHERE i.transfer_id = @transfer
) f
CROSS JOIN `+transferSides)

	// A RECEIVED-COUNT CORRECTION, from its adjustment's batch rows: accepted ± under both sides, missing ∓ under the
	// receiver — no transaction (the accept already counted it).
	foldTransferCorrectedSQL = transferReportUpsert([]string{
		"out_accepted_count", "out_accepted_value", "in_accepted_count", "in_accepted_value", "missing_count", "missing_value",
	}, `
SELECT CAST(@day AS date), @transfer, s.warehouse_id, k.product_id, @team,
       CASE WHEN s.is_out THEN k.units ELSE 0 END, CASE WHEN s.is_out THEN k.value ELSE 0 END,
       CASE WHEN s.is_out THEN 0 ELSE k.units END, CASE WHEN s.is_out THEN 0 ELSE k.value END,
       CASE WHEN s.is_out THEN 0 ELSE -k.units END, CASE WHEN s.is_out THEN 0 ELSE -k.value END
FROM (`+legSum+`) k
CROSS JOIN `+transferSides)
)

// transferFold is the named arguments every fold of `t` shares, on the Jakarta day of `at` — its stock transaction's
// clock (inventory_ledgers.TxNow), the moment its batch rows and its status are stamped with.
func transferFold(t *models.WarehouseTransfer, at time.Time, leg uint64, sign int) map[string]any {
	return map[string]any{
		"day": jakartaDate(at), "transfer": t.ID, "team": t.TeamID, "from": t.FromWarehouseID, "to": t.ToWarehouseID,
		"leg": leg, "sign": sign,
	}
}

// foldTransferCreated folds the create: the out-leg `t` just took, under both warehouses, +1 transaction each.
func foldTransferCreated(tx *gorm.DB, t *models.WarehouseTransfer, at time.Time) error {
	if t.OutboundTransactionID == nil {
		return fmt.Errorf("transfer %d has no out-leg to fold", t.ID)
	}

	args := transferFold(t, at, *t.OutboundTransactionID, -1)
	args["mark"] = 1

	err := tx.Exec(foldTransferCreatedSQL, args).Error
	if err != nil {
		return fmt.Errorf("fold the transfer's created: %w", err)
	}

	return nil
}

// foldTransferCancelled folds a cancel: the out-leg's reversal (just written by RollbackTake) takes created back under
// both warehouses, −1 transaction each — on the cancel day (the owner's A: a cancelled transfer nets to zero).
func foldTransferCancelled(tx *gorm.DB, t *models.WarehouseTransfer, at time.Time) error {
	if t.OutboundTransactionID == nil {
		return nil
	}

	args := transferFold(t, at, *t.OutboundTransactionID, 1)
	args["mark"] = -1

	err := tx.Exec(foldTransferCreatedSQL, args).Error
	if err != nil {
		return fmt.Errorf("fold the transfer's cancel: %w", err)
	}

	return nil
}

// foldTransferAccepted folds the accept once the in-leg `inbound` and the door's rows are written.
func foldTransferAccepted(tx *gorm.DB, t *models.WarehouseTransfer, inbound uint64, at time.Time) error {
	err := tx.Exec(foldTransferAcceptedSQL, transferFold(t, at, inbound, 0)).Error
	if err != nil {
		return fmt.Errorf("fold the transfer's accept: %w", err)
	}

	return nil
}

// foldTransferCorrected folds a received-count correction once its adjustment `correction` is written.
func foldTransferCorrected(tx *gorm.DB, t *models.WarehouseTransfer, correction uint64, at time.Time) error {
	err := tx.Exec(foldTransferCorrectedSQL, transferFold(t, at, correction, 0)).Error
	if err != nil {
		return fmt.Errorf("fold the transfer's received-count correction: %w", err)
	}

	return nil
}
