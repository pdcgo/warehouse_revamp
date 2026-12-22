package financial_account_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"

	financial_accountv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/financial_account/v1"
	m "github.com/pdcgo/warehouse_revamp/backend/services/financial_account_service/financial_account_service_models"
)

var errShippingWindowBackwards = connect.NewError(connect.CodeInvalidArgument, errors.New("the window's from must not be after its to"))

// accountOnlyExpense is THE MARK of an `expense` row no Biaya record carries: the expense listener stamps every row it
// posts with the Biaya record's id (`expense_id`, financial_account 00004), and the two shipping listeners —
// TransferShippingHandler and CustomShipmentShippingHandler — post through postPaymentLegs, which never sets one. The
// same reading HandCapitalEvents makes of a `capital` row ("a row the expense listener posted from Biaya is not one").
//
// ⚠ A row the expense listener posted BEFORE 00004 kept `expense_id` 0 (no backfill — its description, "Expense E-N",
// names the expense). Those rows date from before the column (2026-11-04 → 2026-11-22) and exist only where the
// listener ran in that window.
const accountOnlyExpense = "change_type = '" + m.ChangeExpense + "' AND expense_id = 0"

// FinancialAccountShippingTotal is the shipping posted ONLY on the team's accounts over a window — a warehouse
// transfer's and a *Kami bayar* parcel's courier cost (a-transfers-shipping-posts-as-an-expense) — as one POSITIVE cost:
// the financial report's Ongkos kirim (a) (#450). Biaya's reads never see these rows, and the account report's
// `expense` column mixes them with the expenses Biaya does hold, so neither answers it.
//
//   - Each row counts on its OWN Jakarta day — `occurred_at`, the day the money moved
//     (a-row-counts-on-the-day-the-money-moved) — as the account report buckets it.
//   - An edit's difference, a move to another account and a cancel's money back are rows of the same mark, so the sum
//     NETS them: a transfer cancelled inside the window costs nothing.
//   - Every account of the team, archived ones included — their past happened.
//
// THE SCOPE IS THE TEAM'S ACCOUNTS. The log's one index is `(account_id, id)` — none starts with `team_id` — so the read
// names the team's accounts (`financial_accounts_team_status_idx`) and reads their rows by that index; `team_id` on the
// row is checked as well, never trusted alone. One aggregate, no page: the answer is one number.
func (s *Service) FinancialAccountShippingTotal(
	ctx context.Context,
	req *connect.Request[financial_accountv1.FinancialAccountShippingTotalRequest],
) (*connect.Response[financial_accountv1.FinancialAccountShippingTotalResponse], error) {
	msg := req.Msg

	// A pattern is not validity ("2026-02-31" matches), and a handler called in-process gets no validation interceptor.
	from, err := time.ParseInLocation(dateLayout, msg.GetFrom(), jakarta)
	if err != nil {
		return nil, errBadDay
	}

	to, err := time.ParseInLocation(dateLayout, msg.GetTo(), jakarta)
	if err != nil {
		return nil, errBadDay
	}

	// Refused rather than swapped: a reversed window is the caller's bug.
	if to.Before(from) {
		return nil, errShippingWindowBackwards
	}

	accounts := s.db.
		Model(&m.FinancialAccount{}).
		Select("id").
		Where("team_id = ?", msg.GetTeamId())

	var spent float64

	err = s.db.
		WithContext(ctx).
		Model(&m.FinancialAccountLog{}).
		// Money out is NEGATIVE on an account: the cost is the sum of the rows negated. Negated per row, never after the
		// sum: −SUM turns a net zero (a cancel inside the window) into −0, which a screen formats as "-0". SUM over no
		// rows is NULL — COALESCE.
		Select("COALESCE(SUM(-change), 0)").
		Where("account_id IN (?)", accounts).
		Where("team_id = ?", msg.GetTeamId()).
		Where(accountOnlyExpense).
		// Jakarta midnights, half-open at the end: the window's last day counts in full.
		Where("occurred_at >= ? AND occurred_at < ?", from, to.AddDate(0, 0, 1)).
		Scan(&spent).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	return connect.NewResponse(&financial_accountv1.FinancialAccountShippingTotalResponse{
		Amount: spent,
	}), nil
}
