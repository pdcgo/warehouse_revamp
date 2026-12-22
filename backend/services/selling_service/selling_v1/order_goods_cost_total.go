package selling_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	sellingv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/selling/v1"
)

var errGoodsWindowBackwards = connect.NewError(connect.CodeInvalidArgument, errors.New("the window's from must not be after its to"))

// OrderGoodsCostTotal is the GOODS COST of the team's own orders that moved in a window — placed, cancelled, return
// arrived — as three POSITIVE sums of their frozen `goods_cost`: the financial report's HPP (#450). Never the warehouse
// fee: that is the report's Biaya gudang, its own line, so the order metrics' `total_cost` (goods + fee) cannot feed it.
//
//   - WHICH ORDERS ON WHICH DAY is the order metrics' own move rule, read through teamMovesSQL — the very query the day
//     re-fold rebuilds the metrics from: a placement on the order's `created_at`, a cancel on its timeline row INTO
//     cancel, a return arrived on its row INTO return_completed, each instant read as a Jakarta day. So an order counted
//     here is counted by Orders created / Order cancel / Return arrived on the same day, with its fee beside its goods.
//   - Read live from the orders and their timeline, never from `order_daily_reports`: no fold lag, no lost event.
//   - The team's OWN orders (`orders.team_id`) — a warehouse owns none, so it never reads the money of the orders it
//     ships (a-warehouse-sees-no-seller-money). A `goods_cost` of 0 (unknown) counts 0.
//
// Jakarta midnights, half-open at the end: the window's last day counts in full. One aggregate, no page, no span cap:
// the read is bounded by the team's own orders, not by the window.
func (a *Analytic) OrderGoodsCostTotal(
	ctx context.Context,
	req *connect.Request[sellingv1.OrderGoodsCostTotalRequest],
) (*connect.Response[sellingv1.OrderGoodsCostTotalResponse], error) {
	msg := req.Msg

	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	from, err := time.ParseInLocation(metricDateLayout, msg.GetFrom(), wib)
	if err != nil {
		return nil, invalidMetric("from is not a day: %q", msg.GetFrom())
	}

	to, err := time.ParseInLocation(metricDateLayout, msg.GetTo(), wib)
	if err != nil {
		return nil, invalidMetric("to is not a day: %q", msg.GetTo())
	}

	// Refused rather than swapped: a reversed window is the caller's bug.
	if to.Before(from) {
		return nil, errGoodsWindowBackwards
	}

	var goods struct {
		Created       float64
		Cancelled     float64
		ReturnArrived float64
	}

	// THE PLAN IS PINNED to this call's own values. The driver PREPARES the statement, and after five calls on a
	// connection Postgres reuses a GENERIC plan: with the team and the window as parameters it reads the window's
	// timeline rows of EVERY team and drops the other teams' afterwards — a cost that grows with the whole app's activity
	// (audits/services/selling_service/performances/OrderGoodsCostTotal.md). `force_custom_plan` plans each call for its
	// team; `jit = off` because that plan's cost estimate (a timeline probe per order the team ever placed) switches the
	// JIT on, and compiling cost more than it saved — measured: a year 467 → 149 ms, the long window 581 → 215 ms (a
	// month 56 → 75 ms: its generic plan was the cheap one). SET LOCAL keeps both to this transaction: teamMovesSQL's
	// text — which the day re-fold sends too — is untouched, and so is every other statement on the connection.
	err = a.db.
		WithContext(ctx).
		Transaction(func(tx *gorm.DB) error {
			err := tx.
				Exec(`SET LOCAL plan_cache_mode = force_custom_plan`).
				Error
			if err != nil {
				return err
			}

			err = tx.
				Exec(`SET LOCAL jit = off`).
				Error
			if err != nil {
				return err
			}

			return tx.
				Raw(`
WITH moves AS (`+teamMovesSQL+`)
SELECT COALESCE(SUM(o.goods_cost) FILTER (WHERE m.metric = @goods_created), 0) AS created,
       COALESCE(SUM(o.goods_cost) FILTER (WHERE m.metric = @goods_cancelled), 0) AS cancelled,
       COALESCE(SUM(o.goods_cost) FILTER (WHERE m.metric = @goods_return_arrived), 0) AS return_arrived
FROM moves m
JOIN orders o ON o.id = m.order_id
WHERE m.metric IN (@goods_created, @goods_cancelled, @goods_return_arrived)`,
					teamMovesArgs(msg.GetTeamId(), from, to.AddDate(0, 0, 1), map[string]any{
						"goods_created":        reportCreated,
						"goods_cancelled":      reportCancelled,
						"goods_return_arrived": reportReturnArrived,
					})).
				Scan(&goods).
				Error
		})
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&sellingv1.OrderGoodsCostTotalResponse{
		CreatedGoodsCost:       goods.Created,
		CancelGoodsCost:        goods.Cancelled,
		ReturnArrivedGoodsCost: goods.ReturnArrived,
	}), nil
}
