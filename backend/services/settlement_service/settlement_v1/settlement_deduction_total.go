package settlement_v1

import (
	"context"
	"errors"

	"connectrpc.com/connect"

	settlementv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/settlement/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/settlement_service/settlement_service_models"
)

var errDeductionWindowBackwards = connect.NewError(connect.CodeInvalidArgument, errors.New("the window's from must not be after its to"))

// SettlementDeductionTotal is the order-create deductions posted over a window — what the marketplaces named, at the
// orders' placement, that they will keep — as ONE figure in the marketplace's own sign (−12.000 for Order C): the
// financial report's Biaya marketplace (#504). Neither settlement metric serves it — `received` is money that moved,
// and a deduction is part of the estimate (the-create-deductions-are-sourced-order-create-deduction).
//
// THE SAME FOLDED REPORT AS PENJUALAN. `metrics/settlement`'s `sales`, grouped by SUMMARY for a team, is a sum over the
// team's rows of `shop_settlement_daily_reports` in the window (metric_query.go → timeBase); this is the same rows'
// `deduction` column. So both count on `posted_on` (posted-on-buckets-the-report) — a deduction on its placement's day,
// its opposite on the cancel's — both lag their post by the broker's delivery alike, and a cancel takes the deductions
// back on the day it takes the sale back.
//
//   - The column holds the LOG's sign (a deduction posts flipped, Biaya Platform −8.000 as +8.000), so the figure is
//     0 − the sum: never −SUM nor SUM(−deduction) — the fold already nets an order placed and cancelled on one day into
//     a row of 0, and negating that 0 gives −0, which a screen formats as "-0"; 0 − 0 is +0. SUM over no rows is NULL —
//     COALESCE.
//   - The team's own rows (`shop_settlement_daily_reports_team_day_idx`), never another team's — the root team holds no
//     order, so it reads 0 for itself, as OrderSettlementAwaitingAsOf scopes.
//
// One aggregate, no page: the answer is one number, bounded by the team's own report rows (one per shop and day).
func (s *Service) SettlementDeductionTotal(
	ctx context.Context,
	req *connect.Request[settlementv1.SettlementDeductionTotalRequest],
) (*connect.Response[settlementv1.SettlementDeductionTotalResponse], error) {
	msg := req.Msg

	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	from, err := parseDate(msg.GetFrom())
	if err != nil {
		return nil, err
	}

	to, err := parseDate(msg.GetTo())
	if err != nil {
		return nil, err
	}

	// Refused rather than swapped: a reversed window is the caller's bug.
	if to.Before(from) {
		return nil, errDeductionWindowBackwards
	}

	var total float64

	err = s.db.
		WithContext(ctx).
		Model(&settlement_service_models.ShopSettlementDailyReport{}).
		Select("0 - COALESCE(SUM(deduction), 0)").
		Where("team_id = ?", msg.GetTeamId()).
		Where("day >= ? AND day <= ?", msg.GetFrom(), msg.GetTo()).
		Scan(&total).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&settlementv1.SettlementDeductionTotalResponse{
		DeductionTotal: total,
	}), nil
}
