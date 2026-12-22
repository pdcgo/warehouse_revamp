package settlement_service_models

import "time"

// SettlementLog is a row of `settlement_logs` — one movement on one order's marketplace account.
//
// IMMUTABLE. Nothing updates or deletes a row: a correction is a compensating entry, because a ledger
// you can edit is not evidence of anything. Schema owned by goose; GORM only reads and inserts.
type SettlementLog struct {
	ID uint64 `gorm:"primaryKey"`

	// THE GRAIN (#an-entry-names-an-order-or-a-shop). Non-nil addresses an ORDER, nil addresses the
	// SHOP — a platform withdrawal or a system adjustment names no order, and inventing one would file
	// real money against an arbitrary sale.
	//
	// ⚠ A POINTER rather than 0-means-absent, deliberately: 0 already means "not recorded" on
	// OrderSettlement.InitialTotal, and one sentinel meaning two things is the bug this ledger keeps
	// finding elsewhere.
	OrderID *uint64

	// Opaque selling_service ids; no FK, because those tables belong to another service. On EVERY row
	// regardless of grain, which is what lets both fold into the same daily report.
	ShopID uint64
	TeamID uint64

	// Who is ANSWERABLE — the person in charge, not the session that wrote the row. Set even on
	// machine rows.
	ActorID uint64

	// Whether that actor posted it from OUTSIDE the team (00007) — Root or the Administrator in by the root-team bypass
	// (an-override-is-stamped-in-every-service). A person's SettlementPost reads it off the request; a row from an order's
	// event takes it from the event's `actor_is_override`, beside the order's actor.
	IsOverride bool

	// WHO THE PER-USER REPORT COUNTS THE ROW FOR, when that is not the actor — the shop's primary CS on
	// an IMPORTED SHOP ROW, asked of the shop before the write and kept on the row
	// (#settlement-asks-the-shop-for-its-primary-cs). 0 on every other row: an order row counts for its
	// creator, a hand-posted shop row for its actor.
	UserID uint64

	// The enums as text (see mapper.go), matching `orders.status` and `liability_logs`.
	SourceType     string
	SettlementType string

	// ⚠ POSITIVE IS MONEY TOWARD US. `initial_total` is NEGATIVE, `fund` is POSITIVE. A double (00010), stored EXACT as
	// posted — never rounded (the-backend-never-rounds-money).
	Change float64

	// TWO RUNNING BALANCES (00014, the-log-keeps-an-order-balance-and-a-shop-balance). Derived; the log stays what they
	// are derived from.
	//
	// OrderBalance is the ORDER's running position after this row — what the buyer paid minus what reached us, so it
	// reads the gap in the profit. ⚠ NIL ON A SHOP ENTRY (OrderID nil): a shop row moves no order, and a 0 would read
	// as an order that broke even.
	OrderBalance *float64

	// ShopBalance is the SHOP's running total after this row, over EVERY row of the shop — order rows and shop entries
	// alike — LEAVING OUT THE ESTIMATE (`initial_total`, `initial_total_cancel` and the order's create deductions,
	// `deduction`): the flow of money in the shop. An
	// estimate row carries the previous value unchanged. Starts at 0 at the shop's first row (no opening balance).
	ShopBalance float64

	// The caller's idempotency key, unique across the WHOLE log (#00002) — not scoped to OrderID,
	// which is nullable for a shop-addressed row and would have let Postgres admit the key twice.
	UniqueID string

	// The day the money belongs to, and the day we learned it. Apart on a late fee.
	OccurredOn time.Time `gorm:"type:date"`

	// ⚠ LEFT TO THE COLUMN DEFAULT (`CURRENT_DATE`) and read back by the insert, never stamped from Go.
	// The day this row buckets into is the database session's date, and the event announcing the row
	// carries the same value — a Go-side date would be the host's calendar, a second clock for one fact.
	PostedOn time.Time `gorm:"type:date;default:CURRENT_DATE"`

	// Points backwards at the row this one undoes, or nil. Nothing ever points forwards.
	ReversesID *uint64

	Note string

	CreatedAt time.Time
}

func (SettlementLog) TableName() string {
	return "settlement_logs"
}
