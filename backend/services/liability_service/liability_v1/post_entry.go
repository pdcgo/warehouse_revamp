package liability_v1

import (
	"context"
	"errors"
	"math"
	"time"

	"gorm.io/gorm"

	"github.com/pdcgo/warehouse_revamp/backend/pkgs/san_money"
	"github.com/pdcgo/warehouse_revamp/backend/services/liability_service/liability_service_models"
)

// ErrAlreadyPosted means this exact movement is already in the ledger.
//
// ⚠ IT IS A NORMAL ANSWER, NOT A FAILURE, and callers must treat it as one. The order fees arrive on
// Pub/Sub, which delivers AT LEAST ONCE — a redelivered order is expected. A consumer that NACKed
// this would make Pub/Sub redeliver a message that can never succeed: a poison loop built entirely
// out of correct behaviour. ACK it and move on.
var ErrAlreadyPosted = errors.New("liability: this movement is already posted")

// Posting is one movement between two teams, stated in the only terms that cannot be misread: WHO
// OWES, WHO IS OWED, and a POSITIVE amount.
//
// Deliberately NOT a signed amount with a single team. A caller passing a sign has to know the
// convention, and the day somebody gets it backwards the ledger says the creditor owes the debtor —
// arithmetically consistent, completely wrong, and invisible until a person reads the screen.
type Posting struct {
	// The team that owes. Its balance moves DOWN (a payable).
	DebtorTeamID uint64
	// The team that is owed. Its balance moves UP (a receivable).
	CreditorTeamID uint64

	// Rupiah, always positive — direction is carried by the two fields above. A double that may carry a fraction (an
	// order's percentage fee, a loss priced at a FIFO unit cost): PostEntry stores it EXACT, never rounded
	// (the-backend-never-rounds-money). Callers pass the figure as they have it.
	Amount float64

	// What caused this, and its id in whichever service owns it. Together with the counterparty and
	// `Reversal` they form the idempotency key.
	SourceType SourceType
	SourceID   uint64

	// Whether this movement UNDOES an earlier one. A reversal is an equal-and-opposite entry: the
	// original stays, the balance nets to zero, and the history shows the fee was charged and then
	// returned. "The fee briefly existed" is exactly what an audit needs to see.
	//
	// Set it rather than swapping debtor and creditor: the swap would produce the right arithmetic
	// with the wrong idempotency key, so a double cancel would reverse twice.
	Reversal bool

	// WHO CAUSED THIS MOVEMENT — a user id (every-entry-names-who-posted-it). Both legs carry it: a
	// posting is one act by one person, and the two rows are two views of that act.
	//
	// ⚠ 0 IS A GENUINELY UNATTENDED POSTING and nothing writes it today. It is deliberately NOT
	// refused here: PostEntry is policy-free, and a ledger that declines to record a real movement
	// because a caller failed to thread an id is a ledger that loses money to a plumbing bug. The
	// callers are where the id is required.
	ActorID uint64

	// Whether that person was Root or the Administrator acting inside a team they hold no role in
	// (an-override-is-stamped-in-every-service). Both legs carry it, as both carry the actor. Set by the caller that
	// knows who acted — never derived here, because PostEntry is policy-free and an event-driven posting has no caller:
	// an order's fees, its reversal and a restock's courier charge take it from the event's `actor_is_override`.
	IsOverride bool
}

// PostEntry writes BOTH LEGS of one movement, in one transaction.
//
// ⚠ IT IS POLICY-FREE. It records; it never refuses. There is no credit check here and there must
// never be one — the ledger records what happened, and the order flow chooses to gate itself before
// calling. A ledger that sometimes declines to record reality is how books stop matching the world.
//
// `tx` is supplied by the caller so a posting can join a transaction it must be atomic with — the COD
// obligation is written in the SAME transaction as the restock acceptance (#184), because a stock
// movement that commits without its obligation leaves the warehouse out of pocket with no record,
// which is precisely the situation this service exists to fix.
//
// Returns the group id shared by both legs. `ErrAlreadyPosted` if this movement is already recorded.
//
// ⚠ SEVERAL PAIRS IN ONE CALLER'S TRANSACTION (#514). Each posting holds its pair's two balance rows until the caller
// commits, so a caller posting several pairs in one transaction posts them by the pair's SMALLER team id, then the
// larger — the order movePair takes one pair's rows in. Two transactions posting the same pairs in opposite orders
// deadlock otherwise (230 of 400 in inventory's count_debts_lock_order_race_test.go). inventory_service's
// postCountDebts (a count's finalize: one pair per owning team) does; every other caller posts one pair.
func (s *Service) PostEntry(ctx context.Context, tx *gorm.DB, p Posting) (uint64, error) {
	if p.DebtorTeamID == 0 || p.CreditorTeamID == 0 {
		return 0, errors.New("liability: a posting needs both sides")
	}

	if p.DebtorTeamID == p.CreditorTeamID {
		return 0, errSameTeam
	}

	// NaN and the infinities are not money.
	if math.IsNaN(p.Amount) || math.IsInf(p.Amount, 0) {
		return 0, errors.New("liability: a posting must be a finite amount")
	}

	// THE FREEZE POINT, EXACT. The ledger stores the figure it is handed, never rounded (the-backend-never-rounds-
	// money): a fee of Rp 316,675 posts Rp 316,675, and a balance equals the sum of its logs within the tolerance
	// (san_money.Equal).
	//
	// A zero or negative posting is refused rather than stored. Zero would be an entry that changes
	// nothing while consuming the pair's idempotency key for that source — so the real fee, when it
	// arrived, would be swallowed as a duplicate. Float dust below 4 places counts as zero (san_money.Positive).
	if !san_money.Positive(p.Amount) {
		return 0, errors.New("liability: a posting must be a positive amount")
	}

	sourceType := sourceTypeText(p.SourceType)
	if sourceType == "" {
		return 0, errors.New("liability: a posting must say what caused it")
	}

	// ⚠ A CALLER WITH NO TRANSACTION GETS ONE. "Both legs or neither" is the first invariant of this
	// ledger, and running on the bare connection would write them as two independent statements —
	// posting half a movement, which is precisely what this design makes impossible.
	//
	// It also contains the failure. A duplicate posting aborts the transaction it is in; on the bare
	// connection that would be the caller's whole unit of work, so an order's second fee could not be
	// attempted after the first was found to be a redelivery.
	if tx == nil {
		var groupID uint64

		err := s.db.WithContext(ctx).Transaction(func(own *gorm.DB) error {
			var postErr error

			groupID, postErr = s.postBothLegs(own, p, sourceType)

			return postErr
		})

		return groupID, err
	}

	return s.postBothLegs(tx.WithContext(ctx), p, sourceType)
}

// postBothLegs writes the movement inside whichever transaction it is handed.
func (s *Service) postBothLegs(tx *gorm.DB, p Posting, sourceType string) (uint64, error) {
	var groupID uint64

	err := tx.Raw("SELECT nextval('liability_group_seq')").Scan(&groupID).Error
	if err != nil {
		return 0, err
	}

	// A REVERSAL FLIPS WHO GAINS, and nothing else. The source and the counterparty stay as they
	// were, so the history reads as one story: the fee, then its return.
	creditorAmount := p.Amount
	if p.Reversal {
		creditorAmount = -p.Amount
	}

	// Both balances first, the pair's rows in ONE FIXED ORDER — see movePair.
	creditorBalance, debtorBalance, err := s.movePair(tx, p.CreditorTeamID, p.DebtorTeamID, creditorAmount)
	if err != nil {
		return 0, err
	}

	// Then the entries, in the order they have always had: the creditor's leg, then the debtor's
	// mirror — so a movement's two rows read as before, the creditor's leg the lower id. Each carries
	// the balance ITS side's upsert returned.
	err = s.postLeg(tx, p, groupID, p.CreditorTeamID, p.DebtorTeamID, creditorAmount, creditorBalance, sourceType)
	if err != nil {
		return 0, err
	}

	err = s.postLeg(tx, p, groupID, p.DebtorTeamID, p.CreditorTeamID, -creditorAmount, debtorBalance, sourceType)
	if err != nil {
		return 0, err
	}

	return groupID, nil
}

// movePair moves both sides of one pair and returns each side's resulting balance.
//
// ⚠ THE SMALLER TEAM ID'S ROW FIRST, WHATEVER THE DIRECTION (#511, owner A 2026-12-22). Each upsert
// row-locks its side until the commit. Taken creditor-first, A-owes-B locks (B,A) then (A,B) while
// B-owes-A beside it locks (A,B) then (B,A): each holds the row the other wants next, and Postgres
// kills one (40P01 — 198 of 400 postings in post_entry_race_test.go before this order). Taken by team
// id, both start on the same row and the second simply queues behind the first. A pair with no row
// yet is the same: the second caller waits on the first's uncommitted insert of that same row.
//
// The two entries are written AFTER both moves, while both locks are held, so a side's entries still
// follow its lock order by id (LiabilityPositionAsOf reads a side's last leg by id).
func (s *Service) movePair(tx *gorm.DB, creditorID, debtorID uint64, creditorAmount float64) (float64, float64, error) {
	if debtorID < creditorID {
		debtorBalance, err := s.moveBalance(tx, debtorID, creditorID, -creditorAmount)
		if err != nil {
			return 0, 0, err
		}

		creditorBalance, err := s.moveBalance(tx, creditorID, debtorID, creditorAmount)
		if err != nil {
			return 0, 0, err
		}

		return creditorBalance, debtorBalance, nil
	}

	creditorBalance, err := s.moveBalance(tx, creditorID, debtorID, creditorAmount)
	if err != nil {
		return 0, 0, err
	}

	debtorBalance, err := s.moveBalance(tx, debtorID, creditorID, -creditorAmount)
	if err != nil {
		return 0, 0, err
	}

	return creditorBalance, debtorBalance, nil
}

// postLeg records one side's entry, carrying the balance its move left.
//
// Balance first, entry second (movePair runs before), so `balance_after` on the entry is the balance
// that actually resulted rather than one computed alongside it. The two cannot disagree, because only
// one of them is calculated.
func (s *Service) postLeg(
	tx *gorm.DB,
	p Posting,
	groupID, teamID, counterpartyID uint64,
	amount, balance float64,
	sourceType string,
) error {
	entry := liability_service_models.LiabilityLog{
		TeamID:         teamID,
		CounterpartyID: counterpartyID,
		Amount:         amount,
		SourceType:     sourceType,
		SourceID:       p.SourceID,
		Reversal:       p.Reversal,
		GroupID:        groupID,
		BalanceAfter:   balance,
		ActorID:        p.ActorID,
		IsOverride:     p.IsOverride,
	}

	err := tx.Create(&entry).Error
	if errors.Is(err, gorm.ErrDuplicatedKey) {
		// The unique index fired: this movement is already in the ledger. The transaction is doomed
		// either way — the caller rolls back, and both balance moves before it go with it.
		return ErrAlreadyPosted
	}

	return err
}

// moveBalance applies the delta to one side's running total and returns the result.
//
// ⚠ THE UPSERT IS THE POINT. Lock-then-read cannot protect a row that does not exist yet: two
// concurrent first-postings for a new pair both find nothing, both insert, and one update is lost.
// `ON CONFLICT ... DO UPDATE` against the unique index makes the database serialise them instead.
//
// It also maintains the ageing clock. `oldest_unsettled_at` is set as the balance LEAVES zero and
// cleared as it RETURNS — so paying in full resets it and a partial payment does not. Both are done
// in the same statement as the arithmetic, because a balance and the age of its debt disagreeing is
// exactly the sort of thing nobody notices until a manager chases the wrong team.
func (s *Service) moveBalance(tx *gorm.DB, teamID, counterpartyID uint64, amount float64) (float64, error) {
	now := time.Now()

	// Hand-written rather than built through GORM's OnConflict clause, and the reason is worth
	// recording: the `CASE` below needs the proposed value twice and the stored value three times.
	// Expressed as GORM assignments each fragment carries its own placeholders, and the arguments no
	// longer line up with the statement they were written for — the first version of this compiled,
	// ran, updated the balance correctly, and silently never cleared the ageing clock.
	//
	// `EXCLUDED` is what removes the risk entirely: the proposed row is named rather than re-bound,
	// so there is exactly one placeholder per value. RETURNING then gives the resulting balance
	// without a second query that could read a different transaction's answer.
	const upsert = `
INSERT INTO liability_balances
    (team_id, counterparty_id, balance, oldest_unsettled_at, created_at, updated_at)
VALUES (?, ?, ?, ?, ?, ?)
ON CONFLICT (team_id, counterparty_id) DO UPDATE SET
    balance = liability_balances.balance + EXCLUDED.balance,
    oldest_unsettled_at = CASE
        -- Square again: stop the clock. Within the tolerance, never = 0: exact fractions summed can leave dust
        -- (the-backend-never-rounds-money, san_money.ZeroBelow).
        WHEN abs(liability_balances.balance + EXCLUDED.balance) < ` + san_money.ZeroBelow + ` THEN NULL
        -- Debt begins here: start it.
        WHEN abs(liability_balances.balance) < ` + san_money.ZeroBelow + ` THEN EXCLUDED.oldest_unsettled_at
        -- More debt on an existing run: the oldest unsettled is still the oldest.
        ELSE liability_balances.oldest_unsettled_at
    END,
    updated_at = EXCLUDED.updated_at
RETURNING balance`

	var balance float64

	err := tx.
		Raw(upsert, teamID, counterpartyID, amount, now, now, now).
		Scan(&balance).
		Error
	if err != nil {
		return 0, err
	}

	return balance, nil
}
