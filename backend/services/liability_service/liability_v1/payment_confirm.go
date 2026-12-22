package liability_v1

import (
	"context"
	"errors"
	"time"

	"connectrpc.com/connect"
	"gorm.io/gorm"

	liabilityv1 "github.com/pdcgo/warehouse_revamp/backend/gen/warehouse/liability/v1"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

var (
	errPaymentMissing    = errors.New("payment not found")
	errPaymentNotWaiting = errors.New("only a recorded payment can be confirmed")
)

// LiabilityPaymentConfirm is PHASE TWO (#188): the creditor saw the money arrive. THIS is what posts.
//
// ⚠ THE SCOPE IS THE CREDITOR, and the whole two-phase design rests on it. `team_id` must be the team
// that was PAID — a payer able to confirm their own payment could write off any debt they liked by
// typing a number and agreeing with themselves. The lookup carries `creditor_team_id = team_id` in
// its WHERE rather than checking after loading, so somebody else's payment is NOT FOUND rather than
// forbidden: a caller must not be able to probe for payment ids they have no business knowing about.
//
// THE STATUS CHANGE AND THE POSTING ARE ONE TRANSACTION. A payment marked confirmed whose entry never
// landed is a debt the books still show and the screen says is settled — the exact disagreement this
// service exists to prevent.
//
// ⚠ THE ROW IS LOCKED FOR UPDATE. Two managers clicking Confirm on the same payment in the same
// second is an ordinary event here, and without the lock both would read RECORDED, both would pass
// the check, and the debt would be paid off twice. The ledger's own unique index would catch the
// second posting — but as `ErrAlreadyPosted` from inside a transaction, which is a worse way to
// learn it.
//
// ⚠ IT NAMES WHERE THE MONEY LANDED, and then tells the financial accounts (a-team-payment-posts-on-accept).
// `to_account_id` is the creditor's own live account, asked of financial_account_service BEFORE the
// transaction; it is stored with the status, and `LiabilityPaymentAccepted` is published once the commit
// lands — the accounts post one `team_payment` row out of the payer's account and one into this one.
func (s *Service) LiabilityPaymentConfirm(
	ctx context.Context,
	req *connect.Request[liabilityv1.LiabilityPaymentConfirmRequest],
) (*connect.Response[liabilityv1.LiabilityPaymentConfirmResponse], error) {
	var payment liability_service_models.LiabilityPayment

	err := s.checkAccount(ctx, req.Msg.GetTeamId(), req.Msg.GetToAccountId())
	if err != nil {
		return nil, err
	}

	err = s.db.WithContext(ctx).Transaction(func(tx *gorm.DB) error {
		found, loadErr := lockPayment(tx, req.Msg.GetTeamId(), req.Msg.GetPaymentId())
		if loadErr != nil {
			return loadErr
		}

		// Only a RECORDED payment can be confirmed. Confirming an already-confirmed one would post a
		// second entry and settle the debt twice; confirming a reversed one would silently undo a
		// correction somebody made deliberately.
		if found.Status != paymentRecorded {
			return errPaymentNotWaiting
		}

		now := time.Now()

		found.Status = paymentConfirmed
		found.ConfirmedBy = actorUserID(ctx)
		found.ConfirmedIsOverride = isOverride(ctx)
		found.ConfirmedAt = &now
		found.ToAccountID = req.Msg.GetToAccountId()

		// AN ACCEPTANCE IS A DECISION TOO (a-payment-opens-in-a-popup): it fills the decider's stamp beside the
		// acceptance's own, in the same UPDATE as the status — so every decided payment names who and when from ONE
		// set of columns, while `confirmed_*` go on answering "when was it agreed" alone.
		stampDecision(ctx, found, now)

		updateErr := tx.Model(&liability_service_models.LiabilityPayment{}).
			Where("id = ?", found.ID).
			Updates(map[string]any{
				"status":                found.Status,
				"confirmed_by":          found.ConfirmedBy,
				"confirmed_is_override": found.ConfirmedIsOverride,
				"confirmed_at":          now,
				"to_account_id":         found.ToAccountID,
				"decided_by":            found.DecidedBy,
				"decided_is_override":   found.DecidedIsOverride,
				"decided_at":            now,
				"updated_at":            now,
			}).Error
		if updateErr != nil {
			return updateErr
		}

		_, postErr := s.PostEntry(ctx, tx, paymentPosting(found, found.ConfirmedBy, found.ConfirmedIsOverride))
		if postErr != nil {
			return postErr
		}

		payment = *found

		return nil
	})
	if err != nil {
		return nil, paymentError(err)
	}

	s.publishAccepted(ctx, &payment)

	return connect.NewResponse(&liabilityv1.LiabilityPaymentConfirmResponse{
		Payment: paymentToProto(&payment),
	}), nil
}

// paymentPosting turns a payment into the ledger movement it causes.
//
// ⚠ A PAYMENT MOVES VALUE THE OPPOSITE WAY TO A FEE, so the PAYER is the CREDITOR of this movement:
// paying reduces the payer's payable, which means their balance moves UP toward zero while the team
// that was paid moves DOWN. Writing the teams the "natural" way round would settle the debt
// backwards — arithmetically consistent, completely wrong, and invisible until somebody reads a
// screen.
//
// ⚠ NEVER A REVERSAL (an-accepted-payment-is-final). A payment posts exactly once, at confirm, and
// nothing un-posts it — so `Reversal` is left false and the idempotency key refuses a second post.
//
// ⚠ `actorID` IS THE PERSON WHO DECIDED, NEVER THE ONE WHO CLAIMED. A recorded payment moves no
// money, so the movement belongs to the creditor who confirmed it (every-entry-names-who-posted-it).
// Passing the payer here would credit the debtor with a settlement they did not make happen.
func paymentPosting(
	p *liability_service_models.LiabilityPayment,
	actorID uint64,
	override bool,
) Posting {
	return Posting{
		DebtorTeamID:   p.CreditorTeamID,
		CreditorTeamID: p.PayerTeamID,
		Amount:         p.Amount,
		SourceType:     SourceTypePayment,
		SourceID:       p.ID,
		ActorID:        actorID,
		IsOverride:     override,
	}
}

// lockPayment loads one payment FOR UPDATE, scoped to the creditor.
//
// The scope is in the WHERE, not in a check after loading: a payment belonging to another pair must
// read as NOT FOUND, so a caller cannot probe ids to learn who owes whom.
func lockPayment(
	tx *gorm.DB,
	creditorTeamID, paymentID uint64,
) (*liability_service_models.LiabilityPayment, error) {
	var found liability_service_models.LiabilityPayment

	err := tx.
		Raw("SELECT * FROM liability_payments WHERE id = ? AND creditor_team_id = ? FOR UPDATE",
			paymentID, creditorTeamID).
		Scan(&found).
		Error
	if err != nil {
		return nil, err
	}

	if found.ID == 0 {
		return nil, errPaymentMissing
	}

	return &found, nil
}

// stampDecision fills who decided a payment and when — the caller, their override flag, the act's time — on the row
// about to be written (a-payment-opens-in-a-popup). Every act that ends a claim calls it — accept, reject, cancel —
// and writes the three fields in the SAME UPDATE as its status, so a decided status never stands without its stamp,
// and two acts racing on one claim cannot leave the loser's name on the winner's status (the row lock decides both).
func stampDecision(ctx context.Context, p *liability_service_models.LiabilityPayment, now time.Time) {
	p.DecidedBy = actorUserID(ctx)
	p.DecidedIsOverride = isOverride(ctx)
	p.DecidedAt = &now
}

// paymentError maps the domain refusals to their typed refusal — each sentinel its own case — and everything else to
// Internal.
func paymentError(err error) error {
	switch {
	case errors.Is(err, errPaymentMissing):
		return paymentNotFound()
	case errors.Is(err, errPaymentNotWaiting):
		return paymentNotConfirmable()
	case errors.Is(err, errPaymentNotRejectable):
		return paymentNotRejectable()
	case errors.Is(err, errPaymentNotCancellable):
		return paymentNotCancellable()
	case errors.Is(err, ErrAlreadyPosted):
		// The status guard above should make this unreachable. If it fires anyway the debt is already
		// settled in the books, which is what the caller wanted — but it is NOT reported as success,
		// because a payment whose row and whose ledger disagree is worth someone looking at.
		return paymentAlreadyPosted()
	default:
		return dbError(err)
	}
}
