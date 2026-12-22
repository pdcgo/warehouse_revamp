package settlement_service_models

import "time"

// ShopSettlement is a row of `shop_settlements` — one shop's SHOP BALANCE, the flow of money in the shop
// (the-log-keeps-an-order-balance-and-a-shop-balance), one row for every shop with any log row.
//
// ⚠ IT EXISTS TO BE LOCKED. EVERY write computes the row's `shop_balance` from the previous one — an order row as
// well as a shop entry — so without a row to take FOR UPDATE two concurrent posts on one shop read the same previous
// value and the second silently overwrites the first's step. The lock order is ONE everywhere: the order's
// `order_settlements` row first (when the row names an order), then this row; an order's shop move locks both shops'
// rows in shop-id order.
//
// Like OrderSettlement it is a PROJECTION and recomputable from the log alone:
//
//	LastBalance = SUM(Change) over every row with ShopID = this, but the estimate (initial_total, initial_total_cancel,
//	deduction)
type ShopSettlement struct {
	// ⚠ THE SHOP IS THE KEY — one column, so the row is lockable by a single value. A shop belongs to
	// one team, so TeamID rides along denormalised rather than joining the key.
	ShopID uint64 `gorm:"primaryKey"`

	TeamID uint64

	// The shop balance now — the last row's `shop_balance`: every row of the shop but the estimate, payouts in,
	// withdrawals out, fees, adjustments. ⚠ NOT the report's position (`close_balance`, *Position to date*), which
	// folds the estimate too: two figures, named apart.
	LastBalance float64

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (ShopSettlement) TableName() string {
	return "shop_settlements"
}
