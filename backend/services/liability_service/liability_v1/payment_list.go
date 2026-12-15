package liability_v1

import (
	"context"
	"errors"
	"slices"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	commonv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/common/v1"
	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// LiabilityPaymentList reads the payments this team is a party to (#188) — BOTH DIRECTIONS, the ones
// it made and the ones it was paid.
//
// One list rather than two, for the same reason the counterparty history is one list: a payment is
// one relationship seen from two sides, and making a manager visit two screens to answer "are we
// square" is how the question stops getting asked.
//
// ⚠ `awaiting_my_confirmation` IS THE BADGE (#188 Q10). A payment nobody notices is a debt that stays
// open for no reason, so the creditor must be able to ask "what needs me" without hunting. It means
// RECORDED payments where THIS team is the creditor — never the ones it recorded itself, which are
// waiting on somebody else.
//
// THE PERIOD AND THE SIDE NARROW BEFORE THE PAGE (backlog #34): the pair page's My payments and Their payments are
// each their own filtered page now, not a cut of one 50-row read made in the browser.
func (s *Service) LiabilityPaymentList(
	ctx context.Context,
	req *connect.Request[liabilityv1.LiabilityPaymentListRequest],
) (*connect.Response[liabilityv1.LiabilityPaymentListResponse], error) {
	teamID := req.Msg.GetTeamId()
	filter := req.Msg.GetFilter()
	page := req.Msg.GetPage()

	query, err := s.paymentScope(ctx, teamID, filter)
	if err != nil {
		return nil, err
	}

	var total int64

	err = query.Count(&total).Error
	if err != nil {
		return nil, dbError(err)
	}

	var rows []liability_service_models.LiabilityPayment

	offset := int((page.GetPage() - 1) * page.GetLimit())

	err = query.
		// ⚠ PRELOADED, NOT LAZY (a-payment-must-carry-proof). Every row on this list shows whether it
		// carries proof, and a list that forgot this would render every payment as having none — which
		// reads as the payer skipping a required step rather than as a missing join.
		Preload("Documents").
		// Newest first: the thing somebody just recorded is the thing somebody is asking about.
		Order("id DESC").
		Offset(offset).
		Limit(int(page.GetLimit())).
		Find(&rows).
		Error
	if err != nil {
		return nil, dbError(err)
	}

	out := make([]*liabilityv1.LiabilityPayment, 0, len(rows))
	for i := range rows {
		out = append(out, paymentToProto(&rows[i]))
	}

	// *PAID FROM* BY NAME AND NUMBER (a-payment-opens-in-a-popup) — asked of financial_account_service once for the
	// page, only when the PAYMENT slice is asked for: the GENERAL slice carries ids alone and would throw it away.
	if wantsPaymentSlice(req.Msg.GetDataRequest()) {
		err = s.namePayingAccounts(ctx, rows, out)
		if err != nil {
			return nil, err
		}
	}

	items, ids := paymentListItems(out, req.Msg.GetDataRequest())

	return connect.NewResponse(&liabilityv1.LiabilityPaymentListResponse{
		Items: items,
		Ids:   ids,
		PageInfo: &commonv1.PageInfo{
			CurrentPage: page.GetPage(),
			TotalPage:   totalPages(total, page.GetLimit()),
			TotalItems:  uint64(total),
		},
	}), nil
}

// paymentScope builds the WHERE shared by the count and the page, so the two can never disagree about
// what is being listed — a total computed over a different set than the rows is a pager that lies.
func (s *Service) paymentScope(
	ctx context.Context,
	teamID uint64,
	filter *liabilityv1.LiabilityPaymentListFilter,
) (*gorm.DB, error) {
	start, end, err := listPeriod(filter.GetFrom(), filter.GetTo())
	if err != nil {
		return nil, err
	}

	query := s.db.
		WithContext(ctx).
		Model(&liability_service_models.LiabilityPayment{})

	if filter.GetAwaitingMyConfirmation() {
		// The inbox: recorded by the other side, waiting on THIS team. Deliberately not "or payer" —
		// a payment this team recorded is waiting on somebody else and belongs in nobody's inbox.
		query = query.Where("creditor_team_id = ? AND status = ?", teamID, paymentRecorded)
	} else {
		query = query.Where("payer_team_id = ? OR creditor_team_id = ?", teamID, teamID)
	}

	if counterpartyID := filter.GetCounterpartyId(); counterpartyID != 0 {
		// The other side of the pair, whichever side this team is on. Wrapped in its own group because
		// the clause above is an OR — without the grouping this would widen the scope instead of
		// narrowing it, and a team would read another pair's payments.
		query = query.Where(
			s.db.Where("payer_team_id = ?", counterpartyID).
				Or("creditor_team_id = ?", counterpartyID),
		)
	}

	// WHICH SIDE this team was on. Each narrows inside the OR above — `payer = team` or `creditor = team` alone — so it
	// can only ever take away from this team's own payments, never reach another pair's.
	switch filter.GetSide() {
	case liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_PAID:
		query = query.Where("payer_team_id = ?", teamID)
	case liabilityv1.LiabilityPaymentSide_LIABILITY_PAYMENT_SIDE_RECEIVED:
		query = query.Where("creditor_team_id = ?", teamID)
	}

	// ONE STATUS — the Pembayaran page's status tabs (each-payment-tab-splits-by-status). UNSPECIFIED is *Semua*: every
	// status, the waiting ones included. Narrowed here, inside the scope the count and the page share, so each tab is
	// the server's own page and `page_info` counts the tab, never the side.
	if status := paymentStatusText(filter.GetStatus()); status != "" {
		query = query.Where("status = ?", status)
	}

	// The day it was RECORDED, as the rows show it — Jakarta days (the-liability-day-is-the-jakarta-day).
	if start != nil {
		query = query.Where("created_at >= ?", *start)
	}

	if end != nil {
		query = query.Where("created_at < ?", *end)
	}

	return query, nil
}

// wantsPaymentSlice is whether a list request asks for the PAYMENT slice — what an empty data_request means too
// (paymentListItems' default).
func wantsPaymentSlice(types []liabilityv1.LiabilityPaymentListDataType) bool {
	if len(types) == 0 {
		return true
	}

	return slices.Contains(types, liabilityv1.LiabilityPaymentListDataType_LIABILITY_PAYMENT_LIST_DATA_TYPE_PAYMENT)
}

// namePayingAccounts fills each payment's `from_account_name` / `from_account_number` from the AccountChecker — ONE
// question for the page, carrying each row's non-zero paying account WITH ITS PAYER TEAM, so an account is only
// ever named as the payer's own. A row with no account (recorded before the column, 00009) or one the payer team does
// not hold is left empty — absent from the answer, never an error.
func (s *Service) namePayingAccounts(
	ctx context.Context,
	rows []liability_service_models.LiabilityPayment,
	out []*liabilityv1.LiabilityPayment,
) error {
	refs := make([]AccountRef, 0, len(rows))
	seen := make(map[AccountRef]bool, len(rows))

	for i := range rows {
		ref := AccountRef{TeamID: rows[i].PayerTeamID, AccountID: rows[i].FromAccountID}
		if ref.AccountID == 0 || seen[ref] {
			continue
		}

		seen[ref] = true
		refs = append(refs, ref)
	}

	if len(refs) == 0 {
		return nil
	}

	labels, err := s.accounts.PaymentAccountLabels(ctx, refs)
	if err != nil {
		// financial_account_service's own refusal reaches the caller with its own code, as checkAccount does.
		var connectErr *connect.Error
		if errors.As(err, &connectErr) {
			return connectErr
		}

		return connect.NewError(connect.CodeUnavailable, err)
	}

	// An account absent from the answer reads empty — the zero label.
	for i := range rows {
		label := labels[AccountRef{TeamID: rows[i].PayerTeamID, AccountID: rows[i].FromAccountID}]

		out[i].FromAccountName = label.Name
		out[i].FromAccountNumber = label.Number
	}

	return nil
}
