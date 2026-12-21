package settlement_v1

import (
	"context"
	"database/sql"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// OrderSettlementAwaitingAsOf answers the list's *Belum cair* tab — its `total_initial_total` and
// `total_deduction_total` — as the tab stood at the END of a day: the financial report's Piutang marketplace at a
// period's last day (#450; the two summed since #505). The tab reads `order_settlements`, which is only ever NOW; this
// reads the log, which the projection is recomputed from.
//
// THE SAME TAB RULE (awaitingClause), over a stand-in for `order_settlements` built from the rows POSTED by the day
// (posted-on-buckets-the-report):
//
//   - the sale as of the day = −Σ `change` of the order's `initial_total` / `initial_total_cancel` rows posted by then
//     — the projection's own formula (post_entry.go: "order initial_total = −SUM(change) over the two initial types"),
//     so a cancel posted by then zeroes it and a reversed-then-reposted sale reads as it stood;
//   - recorded = not zero within the tolerance (recordedSale), and paid out = a live payout posted by then
//     (paidOutBy bounded to the day — a reversal posted after the day had not yet taken it back);
//   - each order LEFT in it, its create deductions as of the day (#505) = −Σ `change` of its `deduction` rows posted
//     by then — the projection's `deduction_total` (post_entry.go, 00016), in the marketplace's sign, so a cancel's
//     opposite rows bring it back to 0; none for an order without the breakdown
//     (an-order-carries-its-marketplace-deductions).
//
// An order sold after the day has no initial row by then: it is not in the stand-in at all.
//
// ⚠ THE DEDUCTIONS ARE LOOKED UP PER AWAITING ORDER, never grouped with the sales: a LATERAL read by
// `settlement_logs_order_idx` after the payout's anti join costs what the orders still awaiting cost (≈ 20 000
// lookups at a busy seller's year-end, ≈ 6 µs each), while summing them inside the stand-in grouped every deduction
// row of the year — six per order with Shopee's breakdown — and lost the grouping its parallel plan
// (TestPerf_OrderSettlementAwaitingAsOf, one seed, one process, two runs: the year-end 0.75–0.88 s before #505,
// 0.81–1.09 s looked up, 1.0–1.75 s grouped). The stand-in is the read before #505, unchanged.
//
// ⚠ THE OUTER `team_id` CLAUSE IS NOT REDUNDANT. paidOut joins `fund.team_id = order_settlements.team_id` to keep its
// hash side to one team; the stand-in is a GROUP BY the planner does not flatten, so a team constant only INSIDE it
// never reaches the payout scan — every team's payouts would be read. Stated outside, it is pushed into the grouping
// AND carried to the payout scan through the join's equality (TestPerf_OrderSettlementAwaitingAsOf, the EXPLAIN).
func (s *Service) OrderSettlementAwaitingAsOf(
	ctx context.Context,
	req *connect.Request[settlementv1.OrderSettlementAwaitingAsOfRequest],
) (*connect.Response[settlementv1.OrderSettlementAwaitingAsOfResponse], error) {
	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	_, err := parseDate(req.Msg.GetDay())
	if err != nil {
		return nil, err
	}

	day := sql.Named("day", req.Msg.GetDay())
	team := sql.Named("team", req.Msg.GetTeamId())

	// The stand-in for `order_settlements` at the day's end: one row per order with a sale row posted by then.
	sales := s.db.
		Model(&settlement_service_models.SettlementLog{}).
		Select("order_id, team_id, -SUM(change) AS initial_total").
		Where("team_id = @team", team).
		Where("settlement_type IN ?", []string{typeInitialTotal, typeInitialTotalCancel}).
		Where("posted_on <= CAST(@day AS date)", day).
		Group("order_id, team_id")

	var totals struct {
		InitialTotal   float64
		DeductionTotal float64
	}

	err = s.db.
		WithContext(ctx).
		Table("(?) AS order_settlements", sales).
		Joins(awaitingDeductionsAsOf, day).
		Select("COALESCE(SUM(initial_total), 0) AS initial_total, COALESCE(SUM(deductions.total), 0) AS deduction_total").
		// The scope — and, outside the grouping, what carries the team to the payout scan (see above).
		Where("order_settlements.team_id = @team", team).
		Where(awaitingClause("CAST(@day AS date)"), day).
		Scan(&totals).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&settlementv1.OrderSettlementAwaitingAsOfResponse{
		TotalInitialTotal:   totals.InitialTotal,
		TotalDeductionTotal: totals.DeductionTotal,
	}), nil
}

// awaitingDeductionsAsOf is one order's create deductions posted by `@day`, in the marketplace's sign — NULL (summed as
// nothing) for an order without them. Why a per-order lookup: the ⚠ above.
//
// `0 - SUM`, never `-SUM`, as the projection's `deduction_total` (00016): lines that net to nothing (+2.000 / −2.000)
// sum to 0, and negating that 0 gives −0, which the outer SUM keeps beside the NULLs of the orders without a
// breakdown — the wire then answered −0 where the tab, its twin, answers 0. 0 − 0 is +0.
const awaitingDeductionsAsOf = "LEFT JOIN LATERAL (SELECT 0 - SUM(ded.change) AS total FROM settlement_logs ded" +
	" WHERE ded.order_id = order_settlements.order_id AND ded.team_id = order_settlements.team_id" +
	" AND ded.settlement_type = '" + typeDeduction + "' AND ded.posted_on <= CAST(@day AS date)) AS deductions ON true"
