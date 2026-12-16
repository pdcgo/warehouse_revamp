package liability_service_models

import "time"

// LiabilityPayment is a row of `liability_payments` (#188) — one team's claim that it paid another,
// and the creditor's agreement that the money arrived.
//
// ⚠ IT IS NOT THE LEDGER. This table records the claim; `liability_logs` records what moved. A
// payment sitting at RECORDED has changed no balance at all — only CONFIRMED posts, because only the
// creditor can see the money land, and one side asserting a transfer is not evidence that it did.
//
// Schema owned by goose; GORM only reads and writes rows.
type LiabilityPayment struct {
	ID uint64 `gorm:"primaryKey"`

	// Who paid, who was paid. Opaque team_service ids; no FK. NOT interchangeable — only
	// CreditorTeamID may confirm, and that asymmetry is the whole two-phase design.
	PayerTeamID    uint64
	CreditorTeamID uint64

	// Exact rupiah (the-backend-never-rounds-money), always positive. Direction lives in the two ids above, never in a sign.
	Amount float64

	// recorded | confirmed | rejected | cancelled | reversed — see the mapper. Text rather than an enum column for
	// the same reason `liability_logs.source_type` is. `cancelled` is the payer taking a pending claim back
	// (a-pending-payment-is-cancelled-by-its-selling-team) — like `rejected`, it never touched the ledger.
	//
	// ⚠ `rejected` AND `reversed` ARE DIFFERENT FAILURES. Rejected refuses a CLAIM and posts nothing;
	// reversed undoes a CONFIRMATION with a compensating entry. Only the second one ever touched the
	// ledger, so code that treats them alike will report money as having moved when it never did.
	Status string

	// The payer's hint for the human confirming: a transfer reference, a bank, a date.
	Note string

	// PROOF THAT THE MONEY LEFT A BANK (a-payment-must-carry-proof). The creditor's confirmation is a
	// MANUAL check, and these are what they check — see LiabilityPaymentDocument for why the ids carry
	// no foreign key and why the share that makes them readable is not recorded here.
	//
	// ⚠ PRELOADED, NEVER LAZY. Every screen that shows a payment shows its proof, so a list that
	// forgot the Preload would render "no proof attached" for payments that have it — which reads as
	// the payer having skipped a required step.
	Documents []LiabilityPaymentDocument `gorm:"foreignKey:PaymentID"`

	// Why a creditor refused or undid this payment. Empty unless Status is rejected or reversed.
	//
	// ⚠ ONE COLUMN FOR BOTH ACTS, on purpose: the STATUS says which one filled it. Two columns would
	// leave one permanently null on every row and make every reader coalesce them. It was named
	// `reversal_reason` while only one act could write it (migration 00007 renamed it).
	Reason string

	// Opaque user ids; 0 when unknown. Who claimed and who agreed.
	RecordedBy  uint64
	ConfirmedBy uint64

	// Whether each of those two people was Root or the Administrator acting inside a team they hold no role in
	// (an-override-is-stamped-in-every-service) — ONE FLAG PER ACTOR, because the row records two acts.
	RecordedIsOverride  bool
	ConfirmedIsOverride bool

	// WHERE THE MONEY LEFT AND WHERE IT LANDED (a-team-payment-posts-on-accept) — opaque
	// financial_account_service ids, no FK. The payer names From when recording; the creditor names To
	// when accepting. 0 = not named: To until accepted, From on a payment recorded before the column
	// existed (migration 00009) — that one's acceptance posts only the To leg.
	FromAccountID uint64
	ToAccountID   uint64

	CreatedAt time.Time
	// nil until the creditor confirms. Survives a reversal — when it was agreed is a fact, and the
	// reversal is a later one.
	ConfirmedAt *time.Time
	UpdatedAt   time.Time

	// WHO DECIDED THE CLAIM, AND WHEN (migration 00016) — EVERY decision: the creditor accepting or rejecting it, the
	// payer cancelling it (a-payment-opens-in-a-popup: the popup's history names who decided and when). The STATUS says
	// which act it was; the override flag is that person's, as RecordedIsOverride is the recorder's. 0 / false / nil
	// while the payment waits, and on a payment rejected or cancelled before the columns existed — who and when were
	// never recorded, so they are not guessed.
	//
	// ⚠ ConfirmedBy / ConfirmedIsOverride / ConfirmedAt STAY THE ACCEPTANCE'S ALONE: an accept fills both sets, a
	// rejection or a cancellation only these — so "when was it agreed" never counts a refusal as an agreement.
	DecidedBy         uint64
	DecidedIsOverride bool
	DecidedAt         *time.Time
}

func (LiabilityPayment) TableName() string {
	return "liability_payments"
}
