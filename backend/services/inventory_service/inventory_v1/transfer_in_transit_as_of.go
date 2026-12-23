package inventory_v1

import (
	"context"
	"time"

	"connectrpc.com/connect"

	inventoryv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/inventory/v1"
)

// WarehouseTransferInTransitAsOf is the selling team's own goods ON A TRANSFER at the END of a Jakarta day — the
// financial report's Persediaan beside the ready stock (#450). It is what the Transfer metric's in transit read before
// the owner's sixteen fields took it out of that metric (warehouse-transfer-is-the-owners-sixteen-fields), kept here so
// the Neraca reads the same figure it always did:
//
//	every transfer of the team's goods whose out-leg left on or before the day and that was neither accepted nor
//	cancelled by its end (the-transfer-is-where-goods-in-transit-are) — a box set LOST stays on the road, its units
//	still the transfer's, until it turns up and is accepted — its units and their value at the price they left with
//
// Read live from the transfers and their out-legs' take rows: the create, the accept and the cancel stamp their stock
// transaction's clock on both, so the days agree with Warehouse Transfer's. A day still to come reads today. Under the
// goods' owner only (the batch's team — every unit of a transfer is its team's): a warehouse owns none.
func (s *Service) WarehouseTransferInTransitAsOf(
	ctx context.Context,
	req *connect.Request[inventoryv1.WarehouseTransferInTransitAsOfRequest],
) (*connect.Response[inventoryv1.WarehouseTransferInTransitAsOfResponse], error) {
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

	// The out-leg's TAKE rows only (a cancel's reversal is positive): a transfer counts while it is on the road at the
	// edge's end — its units left before the next Jakarta midnight, and it ended (accepted or cancelled) after it.
	err = s.db.
		WithContext(ctx).
		Raw(`
SELECT COALESCE(SUM(-l.change_count), 0)::bigint AS units, COALESCE(SUM(-l.change_valuation), 0)::float8 AS value
FROM warehouse_transfers t
JOIN batch_logs l ON l.transaction_id = t.outbound_transaction_id AND l.change_count < 0
JOIN batches b ON b.id = l.batch_id
WHERE t.team_id = @team AND b.team_id = @team AND t.outbound_transaction_id IS NOT NULL
  AND l.created_at < (`+dayLiteral(edge)+` + 1)::timestamp AT TIME ZONE 'Asia/Jakarta'
  AND (COALESCE(t.accepted_at, t.cancelled_at) IS NULL
       OR COALESCE(t.accepted_at, t.cancelled_at) >= (`+dayLiteral(edge)+` + 1)::timestamp AT TIME ZONE 'Asia/Jakarta')`,
			map[string]any{"team": req.Msg.GetTeamId()}).
		Scan(&row).
		Error
	if err != nil {
		return nil, connect.NewError(connect.CodeInternal, err)
	}

	return connect.NewResponse(&inventoryv1.WarehouseTransferInTransitAsOfResponse{
		InTransitCount: row.Units,
		InTransitValue: row.Value,
	}), nil
}
