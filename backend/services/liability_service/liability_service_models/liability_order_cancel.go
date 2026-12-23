package liability_service_models

import "time"

// LiabilityOrderCancel is a row of `liability_order_cancels` (00019) — an order's cancel, KEPT so a placement that
// arrives after it charges nothing that stays charged (ordering-is-each-services-job, #549).
//
// The placement and the cancel ride two topics with no ordering key: a cancel delivered first finds no fee to reverse,
// and the late placement then reads this row and reverses the fees it just posted, named by the canceller. Not money:
// the ledger is `liability_logs`, and this row only says who cancelled the order.
type LiabilityOrderCancel struct {
	// ⚠ ONE ROW PER ORDER — the first cancel kept, a redelivery inserting nothing.
	OrderID uint64 `gorm:"primaryKey"`

	// The SELLING team — the debtor of every fee the order charges.
	TeamID uint64

	// Who cancelled, and whether as an override (an-override-is-stamped-in-every-service) — the reversals name them.
	ActorID    uint64
	IsOverride bool

	CreatedAt time.Time
}

func (LiabilityOrderCancel) TableName() string {
	return "liability_order_cancels"
}
