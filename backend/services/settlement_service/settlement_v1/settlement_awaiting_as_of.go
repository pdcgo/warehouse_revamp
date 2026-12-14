package settlement_v1

import (
	"context"
	"database/sql"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

// OrderSettlementAwaitingAsOf answers the list's *Belum cair* tab — its `total_initial_total` — as the tab stood at the
// END of a day: the financial report's Piutang marketplace at a period's last day (#450). The tab reads
// `order_settlements`, which is only ever NOW; this reads the log, which the projection is recomputed from.
//
// THE SAME TAB RULE (awaitingClause), over a stand-in for `order_settlements` built from the rows POSTED by the day
// (posted-on-buckets-the-report):
//
//   - the sale as of the day = −Σ `change` of the order's `initial_total` / `initial_total_cancel` rows posted by then
//     — the projection's own formula (post_entry.go: "order initial_total = −SUM(change) over the two initial types"),
//     so a cancel posted by then zeroes it and a reversed-then-reposted sale reads as it stood;
//   - recorded = not zero within the tolerance (recordedSale), and paid out = a live payout posted by then
//     (paidOutBy bounded to the day — a reversal posted after the day had not yet taken it back).
//
// An order sold after the day has no initial row by then: it is not in the stand-in at all.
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

	var total float64

	err = s.db.
		WithContext(ctx).
		Table("(?) AS order_settlements", sales).
		Select("COALESCE(SUM(initial_total), 0)").
		// The scope — and, outside the grouping, what carries the team to the payout scan (see above).
		Where("order_settlements.team_id = @team", team).
		Where(awaitingClause("CAST(@day AS date)"), day).
		Scan(&total).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&settlementv1.OrderSettlementAwaitingAsOfResponse{
		TotalInitialTotal: total,
	}), nil
}
