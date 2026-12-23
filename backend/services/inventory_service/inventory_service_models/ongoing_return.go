package inventory_service_models

import "time"

// OngoingReturn is a row of `inventory_ongoing_returns` (inventory 00071) — an order's returned parcel on the way, from
// the order's `return` mark until the return warehouse accepts it (or the parcel is marked lost), for Analytic's Assets ▸
// Ongoing Stock (docs/business/analytic/rpc_provide_decision.md — analytic-gains-an-assets-category). One row per order,
// written only by inventory's listeners of selling's OrderStatusChanged and OrderReturnAccepted — events may arrive in any
// order, so each fills its own columns and keeps what is there. The units, products, suppliers and value are the take's
// own batch rows (TakeTransactionID), never copied here.
type OngoingReturn struct {
	OrderID uint64 `gorm:"primaryKey;autoIncrement:false"`
	// The SELLING team that owns the order.
	TeamID uint64
	// The selling team's configured return warehouse at the mark — where the parcel heads. 0 = none configured.
	WarehouseID uint64
	// The order's take. 0 = not known yet (the end arrived before the mark).
	TakeTransactionID uint64
	// The order's shop and its creator, as the mark names them (00073, Return Stock's shop and user rows). 0 = the mark
	// has not arrived yet.
	ShopID uint64
	UserID uint64
	// The move into `return`. nil = the mark has not arrived yet: the row counts nowhere.
	MarkedAt *time.Time
	// The accept, or the move `return → lost`. nil = still on the way.
	EndedAt *time.Time
	// The move `return → lost` (00073) — the return that never arrives, Return Stock's cancel. nil = not lost.
	LostAt *time.Time
	// The courier's ask at the return door (00073), Return Stock's accepted COD. 0 = none, or not accepted yet.
	CodAmount float64
	CreatedAt time.Time
	UpdatedAt time.Time
}

func (OngoingReturn) TableName() string {
	return "inventory_ongoing_returns"
}
