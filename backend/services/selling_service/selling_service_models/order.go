package selling_service_models

import "time"

// Order is a row of `orders` — the selling side of one order (#67): who ordered, from which shop,
// and the frozen money (whole rupiah). Fulfillment is not modelled here. Schema owned by goose;
// GORM only reads/writes rows.
type Order struct {
	ID     uint64 `gorm:"primaryKey"`
	TeamID uint64
	ShopID uint64

	// WHICH WAREHOUSE fulfils this order (#72) — chosen per order, stored here rather than inferred
	// from the shop, so a shop's default changing later cannot rewrite where past orders shipped from.
	// Opaque team_service id; no FK. 0 means "recorded before orders named a warehouse" and is not a
	// valid warehouse — the contract requires one on create, so zeros are historical only.
	//
	// #69 takes this order's stock out of THIS warehouse at placement; #70 puts it back on cancel.
	WarehouseID uint64

	// The OrderStatus enum stored as text ("placed", …) — mapped in selling_v1/order_mapper.go. No
	// DB CHECK (the mapper + proto validation guard it; cf. #80).
	Status string

	// ⚠ NO CUSTOMER OR ADDRESS COLUMNS (00045): who the parcel is for and where it goes are the order's ONE
	// `order_addresses` row (one-address-per-order-and-per-draft), names only (an-address-is-plain-names) — Address below.

	// THE BUYER'S USERNAME on the marketplace (00021, the-buyers-username-is-optional) — the name the buyer goes by in
	// the marketplace chat. Not CustomerName, which is who the parcel is addressed to. Trimmed at placement; '' = none,
	// which is a valid order on both doors.
	BuyerUsername string

	// THE COURIER (00044) — an OPAQUE shipment_service channel id, no FK (shipment-channel-is-an-id-into-shipment-service),
	// and nothing else about the channel is stored (the-channel-name-is-not-frozen): screens resolve the name at read
	// time. Required at create (no-order-without-a-courier); 0 only on a developer's order from before 00044.
	ShipmentChannelID uint64

	// THE MARKETPLACE'S OWN ID for this order (owner) — read off the storefront and typed in beside
	// the shop that took it. The only name this order has that a buyer, a payout report or the
	// marketplace's support can be asked about; `ID` above means nothing to any of them.
	//
	// Stored verbatim, never parsed. "" = no marketplace reference, the ordinary state of an order
	// taken over the phone.
	//
	// ⚠ NOT unique and nothing joins on it — whether two orders may share one is still open. It is
	// evidence of where an order came from, not a key.
	OrderExternalRefID string

	// THE KEY THE ORDER WAS CREATED WITH (00035, the-order-stores-its-idempotency-key) — minted by the form inside every
	// submit (every-submit-mints-a-new-key) and UNIQUE (the-idempotency-key-is-unique, orders_idempotency_key_idx).
	// Required: OrderCreate refuses an empty one, a used one (the-order-refuses-a-used-key) and one starting `order:`,
	// the shape the migration filled a developer's older rows with (revamp-has-no-real-orders-yet).
	IdempotencyKey string
	// The inventory transaction the take wrote — the take's answer, stored in the transaction that inserts the order
	// (the-placement-page-reads-racks-by-transaction-id). nil = none recorded (a developer's row from before 00036).
	TransactionID *uint64
	// THE RETURN'S inventory transaction (00049) — the `return` transaction the accepted return was put back on the shelf
	// in (inventory's OrderTransactionReturn), written by OrderReturnAccept in the move to return_completed. nil = not
	// accepted back.
	ReturnTransactionID *uint64

	// THE ORDER'S MONEY — the owner's three header figures (00027), and nothing else: no subtotal, no shipping
	// (an-order-records-no-shipping-cost).
	//
	// GoodsCost is the owner's `goods_cost`: Σ the lines' frozen Total — a borrowed line WITH its owner's markup, what
	// the goods cost the seller (the-cross-charge-lives-on-the-line) — exact, never rounded, a double since 00042 (the-backend-never-rounds-money). The warehouse fee
	// is priced on it (the-fee-is-priced-on-goods-cost). Denormalised onto the header because OrderList returns a
	// summary without lines. 0 means unknown, not free.
	GoodsCost float64
	// The owner's `total_cost`: GoodsCost + WarehouseFee, frozen beside them — what the order cost the seller ("total
	// beli"). Unrounded rupiah, like the fee. A never-priced fee counts as nothing here.
	TotalCost float64

	// WHAT THE BUYER PAID on the platform — the owner's `platform_total` (00026,
	// the-total-is-ours-the-platform-total-is-theirs): what the storefront actually took once its vouchers and
	// subsidies had been applied. A fact read off the storefront, required at placement since 00022; 0 = not recorded,
	// on an order placed before that. margin = PlatformTotal − TotalCost. A double since 00041, frozen exact as
	// typed at placement (the-backend-never-rounds-money).
	PlatformTotal float64

	// WHAT THE MARKETPLACE SAYS IT WILL PAY OUT for this order (00065, an-order-carries-its-marketplace-deductions): its
	// subtotal, each line it takes or adds (IncomeDeductions, order_income.go) and the total — kept from the draft the
	// order was created from, as that draft's row stood when the order's transaction deleted it. All three nil = the
	// order has none (an order typed by hand, one from before this, a file import): the CHECK
	// orders_income_breakdown_whole holds them together. Once set, IncomeSubTotal is the order's Harga jual (Sale()).
	IncomeSubTotal   *float64
	IncomeTotal      *float64
	IncomeDeductions IncomeDeductions `gorm:"type:jsonb"`

	// The SHIPPING RECEIPT attached to this order (owner) — the courier's slip or the marketplace's
	// PDF. A REFERENCE to a document_service document: the id is opaque (no FK across services), and
	// the two labels are a snapshot of what the file was called and what kind of file it is, so a row
	// can be rendered without calling document_service. '' = no receipt.
	//
	// The document is private; viewing it is a GetDownloadUrl call scoped to the team.
	ReceiptDocumentID string
	ReceiptFilename   string
	ReceiptMimeType   string

	// THE TRACKING NUMBER printed on that slip (00018) — the owner's `orders.receipt`: what a buyer chases a parcel by
	// and what a label scan matches beside the marketplace ref (a-label-scan-reads-the-ref-or-the-receipt). Verbatim,
	// never parsed. '' = not recorded. The proto calls it `receipt_code`, because `receipt` there is the file.
	Receipt string

	// THE WAREHOUSE'S FEE, frozen at create (00019, the-flat-rate-is-dropped-last step 3): WarehouseFeeCalculate on the
	// goods cost, never recomputed. Unrounded rupiah (rupiah-is-floating-point).
	//
	// ⚠ nil is NEVER PRICED — an order placed before fees were frozen. 0 is a warehouse that chose to charge nothing.
	WarehouseFee *float64

	// THE PLATFORM'S TWO DATES (00020). PlatformCreatedAt is when the buyer ordered on the storefront — required when an
	// order is placed (platform-created-at-is-required-at-finalize), nil only on orders placed before the column.
	// PlatformShipmentDeadline is the marketplace's ship-by time, optional (the-shipment-deadline-is-the-platforms-and-optional).
	PlatformCreatedAt        *time.Time
	PlatformShipmentDeadline *time.Time

	// ⚠ NO NOTE COLUMN. An order's notes are rows of its timeline with no status (a-note-is-a-timeline-row) — the note
	// typed at placement is the first of them. Selling 00029 moved the old `note` column into those rows and dropped it.

	// WHO CREATED THE ORDER (00013) — read from the authenticated caller at placement, never from the
	// request, and never updated. settlement_service stamps it onto the order's account. 0 = not
	// recorded.
	CreatedByUserID uint64

	// WHETHER THAT CREATOR WAS OUTSIDE THE TEAM (00033) — Root or the Administrator placing it through the root-team
	// bypass, not a membership (an-override-is-stamped-in-every-service). Read from the access interceptor's resolved
	// role at placement (san_auth.IsOverride), never from the request, and never updated.
	IsOverride bool

	// WHEN ITS SETTLEMENT ACCOUNT OPENED (00040, a-missing-account-is-found-by-its-opened-at) — stamped once, by
	// settlement through the in-process seam (Service.SettlementOpened), at its first `initial_total`. nil = NOT YET: the
	// open failed, is dead-lettered, or never ran — the order committed all the same. Never written by placement.
	SettlementOpenedAt *time.Time

	// CETAK ULANG LABEL's two stamps (00054, a-changed-label-asks-the-warehouse-to-reprint). LabelPrintedAt is when the
	// print page's Print last put this order's label in its PDF (OrderLabels with record_print) — nil = never printed
	// there; the order page's label viewer does not count. ReceiptChangedAt is when Edit Resi (OrderReceiptUpdate) last
	// changed the number or the file — nil = never; a request naming only what is there writes nothing. The mark is a
	// change after the print, on a parcel still in the building (selling_v1.needsReprint, reprintLabelCondition).
	LabelPrintedAt   *time.Time
	ReceiptChangedAt *time.Time

	// HOW MANY UNITS — the sum of the lines' quantities (the-warehouse-row-fills-from-shop-and-user-by-ids). Not a
	// column: OrderList selects it with a subquery, and OrderDetail sums the lines it loads. Read-only to GORM.
	ItemQuantity int64 `gorm:"->;-:migration"`

	// WHEN IT ENTERED ITS CURRENT STATUS — the newest timeline row moving it into Status
	// (a-filtered-status-shows-its-own-date). Not a column: OrderList selects it with a subquery, OrderDetail reads it
	// off the timeline it loads. nil = no row records the move. Read-only to GORM.
	StatusAt *time.Time `gorm:"->;-:migration"`

	// WHEN IT FIRST ENTERED THE STATUS THE LIST'S DATE FILTER READS (the-order-list-filters-by-seven-dates). Not a
	// column: OrderList selects it only when the filter dates a status. nil = not asked, or no row records it.
	DateEnteredAt *time.Time `gorm:"->;-:migration"`

	// WHERE A RETURN OF IT GOES — the selling team's configured return warehouse, read with the order (OrderList's column,
	// OrderDetail's own read), never stored on it (the-return-warehouse-is-read-when-the-return-happens). 0 = none.
	ReturnWarehouseID uint64 `gorm:"->;-:migration"`

	// The lines; loaded on demand (OrderDetail).
	Items []OrderItem `gorm:"foreignKey:OrderID"`

	// THE BUYER AND WHERE THE PARCEL GOES — the order's one `order_addresses` row (00045), loaded on demand
	// (loadOrderAddresses / Preload). nil = not loaded, or a developer's row seeded without one; read through the
	// nil-safe getters below.
	Address *OrderAddress `gorm:"foreignKey:OrderID"`

	// The order's timeline, oldest first; loaded on demand (OrderDetail), like Items
	// (order-timeline-logs-replaces-order-events).
	//
	// ⚠ The timeline is the HISTORY; `Status` above is the CURRENT STATE, and both are kept. The list
	// filters, sorts and counts on the column — which a child table cannot do cheaply — while the
	// timeline reads these. Neither is derivable from the other: the column cannot say when or by whom,
	// and rebuilding "where is it now" by replaying rows on every list query would be absurd.
	TimelineLogs []OrderTimelineLog `gorm:"foreignKey:OrderID"`

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (Order) TableName() string {
	return "orders"
}

// Customer is the order's customer name, from its address row — "" when the row is not loaded.
func (o *Order) Customer() string {
	if o.Address == nil {
		return ""
	}

	return o.Address.CustomerName
}

// Phone is the order's customer phone, from its address row — "" when the row is not loaded.
func (o *Order) Phone() string {
	if o.Address == nil {
		return ""
	}

	return o.Address.CustomerPhone
}
