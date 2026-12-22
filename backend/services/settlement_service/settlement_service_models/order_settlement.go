package settlement_service_models

import "time"

// OrderSettlement is a row of `order_settlements` — one order's current position, and a PROJECTION of
// SettlementLog rather than a fact of its own.
//
// It exists because "what did this order net" is asked far more often than it changes. Every figure
// below is recomputable from the log alone, which is what keeps the ledger auditable:
//
//	InitialTotal   = −SUM(Change) over the two initial types
//	DeductionTotal = −SUM(Change) over the order's `deduction` rows
//	LastBalance    =  SUM(Change) over every row
//
// What reached us is `LastBalance + InitialTotal + DeductionTotal` — every row but the estimate, read off one row.
type OrderSettlement struct {
	// ⚠ THE ORDER IS THE KEY. One account per order, and the row a writer LOCKS to serialise
	// concurrent posts.
	OrderID uint64 `gorm:"primaryKey"`

	// ⚠ THE LIVE SALE, STORED POSITIVE — the one place the log's sign convention is inverted, so no
	// screen ever negates by hand. A cancel zeroes it rather than leaving the historical figure.
	//
	// ⚠ 0 MEANS NOT RECORDED, never "sold for nothing".
	InitialTotal float64

	// The order's LIVE create deductions (the-create-deductions-are-sourced-order-create-deduction, 00016), in the
	// MARKETPLACE's own sign: *Biaya Platform* −8.000 is −8.000 here and +8.000 on its row — inverted like InitialTotal,
	// because both are the estimate as the marketplace states it. A cancel's opposite rows bring it back to 0; 0 for an
	// order without the breakdown. It exists so "what reached us" stays a one-row read: a deduction moves LastBalance
	// and never InitialTotal, so without it every deduction would read as money received.
	DeductionTotal float64

	// The current position. Negative means part of what the buyer paid never reached us, and it is
	// NOT expected to reach zero — the residual is the platform's unitemised take.
	LastBalance float64

	TeamID uint64
	ShopID uint64

	// WHO CREATED THE ORDER (00004), stamped by the post that OPENS the account and never changed. The
	// per-user report attributes this order's movements to it. 0 = not recorded.
	CreatedByUserID uint64

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (OrderSettlement) TableName() string {
	return "order_settlements"
}
