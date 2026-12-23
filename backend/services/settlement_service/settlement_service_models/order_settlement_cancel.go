package settlement_service_models

import "time"

// OrderSettlementCancel is a row of `order_settlement_cancels` (00017) — an order's cancel, KEPT so a placement that
// arrives after it opens nothing that stays open (ordering-is-each-services-job, #549).
//
// The placement and the cancel ride two topics with no ordering key: a cancel delivered first finds no live sale and
// posts nothing, and the late placement then reads this row and closes what it opened — the cancel's own row and its
// deductions' opposites, on the cancel's day, by the cancel's actor, under the cancel's keys. Not money: the ledger is
// `settlement_logs`, and this row only says what the order's cancel was.
type OrderSettlementCancel struct {
	// ⚠ ONE ROW PER ORDER — the first cancel kept, a redelivery inserting nothing.
	OrderID uint64 `gorm:"primaryKey"`
	TeamID  uint64
	ShopID  uint64

	// The cancel's ACT date (the event's occurred_at in Jakarta) — the day its rows count on, and the date in their keys
	// (#the-cancel-key-is-order-plus-act-date).
	OccurredOn time.Time `gorm:"type:date"`

	// Who cancelled, and whether as an override (an-override-is-stamped-in-every-service) — the cancel's rows name them.
	ActorID    uint64
	IsOverride bool

	CreatedAt time.Time
}

func (OrderSettlementCancel) TableName() string {
	return "order_settlement_cancels"
}
