package inventory_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// CreatedBatchValueAsOf is the selling team's CREATED BATCHES at the END of a Jakarta day — the goods its Owner brought
// into the business, the financial report's Modal beside the accounts' capital
// (docs/business/inventory/batch_decision.md#the-selling-owner-creates-a-batch, point 3):
//
//	every batch a `create_batch` transaction MINTED of the team's own goods, received on or before the day, at its
//	value at Terima — the mint's own log row: the units × the unit price the Owner typed, what the batch's
//	`init_stock_count` / `init_stock_valuation` keep for ever (MintBatches writes count × price on both) — never
//	today's value (a Koreksi Harga moves `stock_valuation`, a sale or a loss `stock_count`)
//
//	plus every KOREKSI JUMLAH TERIMA of a created batch (`create_batch_correction`, signed — units out of the batch lower
//	it, units back in raise it): a correction fixes the Terima's own count, so the value at Terima is the corrected
//	count's, and Persediaan and Modal move together — the Selisih stays 0 (⚠ the parent's reading of "value at its
//	Terima", #560). Found through the created batch's correction rows (restock_count_corrections_restock_idx, then
//	batch_logs_transaction_idx), never a scan of batch_logs by change type.
//
// Keyed on the BATCH's own transaction, never on `batch_logs.change_type = 'create_batch'` alone: the Terima's claims
// write that change type onto the OLD batches of the open losses they settle, and those units' value comes back through
// Piutang antar tim (the warehouse's debt given back), not through Modal. A created batch not yet received, or
// cancelled, has no transaction, so it adds nothing. The day is the mint row's — the stock transaction's clock, which
// the Ready stock's days are written on too, so Modal and Persediaan take a Terima on the same day even across
// midnight. A day still to come reads today. Under the goods' owner only (the transaction's and the batch's team): a
// warehouse owns none — WarehouseTransferInTransitAsOf's shape, its policy and its day.
func (s *Service) CreatedBatchValueAsOf(
	ctx context.Context,
	req *connect.Request[inventoryv1.CreatedBatchValueAsOfRequest],
) (*connect.Response[inventoryv1.CreatedBatchValueAsOfResponse], error) {
	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	day, err := time.Parse(lostDateLayout, req.Msg.GetDay())
	if err != nil {
		return nil, inTransitDayNotADay(req.Msg.GetDay())
	}

	edge := earliest(day, readToday(ctx))

	var row struct {
		Units int64
		Value float64
	}

	// inventory_transactions_team_idx (team_id, tx_type, …) finds the team's create_batch transactions,
	// batches_transaction_idx the batches each one minted, batch_logs_batch_idx each batch's mint row. The corrections:
	// the team's created batches (restocks by team), their correction rows, each correction transaction's batch rows.
	end := `(` + dayLiteral(edge) + ` + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'`

	err = s.db.
		WithContext(ctx).
		Raw(`
SELECT COALESCE(SUM(units), 0)::bigint AS units, COALESCE(SUM(value), 0)::float8 AS value
FROM (
  SELECT l.change_count AS units, l.change_valuation AS value
  FROM inventory_transactions x
  JOIN batches b ON b.transaction_id = x.id AND b.team_id = @team
  JOIN batch_logs l ON l.batch_id = b.id AND l.transaction_id = x.id
  WHERE x.team_id = @team AND x.tx_type = 'create_batch'
    AND l.created_at < `+end+`
  UNION ALL
  SELECT l.change_count, l.change_valuation
  FROM (
    SELECT DISTINCT c.transaction_id
    FROM restocks r
    JOIN restock_count_corrections c ON c.restock_id = r.id
    WHERE r.team_id = @team AND r.kind = 'create_batch'
    OFFSET 0) AS k
  JOIN batch_logs l ON l.transaction_id = k.transaction_id
  WHERE l.team_id = @team AND l.change_type = 'create_batch_correction'
    AND l.created_at < `+end+`
) AS created`,
			map[string]any{"team": req.Msg.GetTeamId()}).
		Scan(&row).
		Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&inventoryv1.CreatedBatchValueAsOfResponse{
		CreatedCount: row.Units,
		CreatedValue: row.Value,
	}), nil
}
