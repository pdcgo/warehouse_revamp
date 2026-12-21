package selling_service_models

import "time"

// OrderDraft is a row of `order_drafts` (#190) — an INCOMPLETE order pushed in by a third-party app,
// which a person finishes and promotes into a real `orders` row. It lives in its own table so that
// `orders` keeps every constraint it has; here almost nothing is required, because incompleteness is
// what a draft is. Schema owned by goose; GORM only reads/writes rows.
//
// A draft is PERSONAL to its author and never publishes OrderCreatedEvent — placement does, and a
// draft was never placed by anybody.
type OrderDraft struct {
	ID     uint64 `gorm:"primaryKey"`
	TeamID uint64
	// Whoever's login the pushing app runs under — there is no machine identity here, so every draft
	// has a human accountable on it. The list handler narrows to this in addition to the team scope.
	AuthorUserID uint64
	// Whether that author pushed it from OUTSIDE the team (00033) — Root or the Administrator in by the root-team bypass
	// (an-override-is-stamped-in-every-service). It follows the push exactly as the author does.
	IsOverride bool

	// The external reference: which app pushed this, and the marketplace's own id for it. UNIQUE
	// together with TeamID, which is what makes OrderDraftPush idempotent — a retry updates the draft
	// in place rather than adding another.
	Source     string
	ExternalID string `gorm:"column:external_id"`

	// A JSON array of field names a human has edited. Held as a string: the pgx driver sends a string
	// to a jsonb column as text, which jsonb parses, and reads it back the same way — the same shape
	// team_service's warehouse schedules use. OrderDraftPush writes only fields NOT listed here.
	TouchedFields string `gorm:"type:jsonb"`

	// 0 until known. Opaque cross-service ids; no FK, so both can be deleted underneath a draft —
	// promote re-checks them and names which reference died.
	ShopID      uint64
	WarehouseID uint64

	// The buyer and the address: the draft's ONE `order_draft_addresses` row (00046, one-address-per-order-and-per-draft),
	// names only. Not a GORM association — written and read beside the draft by the handlers (order_draft_address.go), in
	// the draft's transaction. nil = not loaded.
	Address *OrderDraftAddress `gorm:"-"`

	// The buyer's marketplace username (00021, the-buyers-username-is-optional), trimmed as the app pushed it or a
	// person corrected it. '' = none — never a reason Promote refuses. Promote copies it onto the order.
	BuyerUsername string

	// The courier as the app converted it or a person picked it (00044, the-app-converts-the-courier-to-a-channel-id) —
	// a shipment channel id; 0 = not known yet, which a draft may be. OrderCreate requires one (no-order-without-a-courier).
	ShipmentChannelID uint64

	// WHAT THE BUYER PAID on the platform — the owner's `order_drafts.platform_total` (00022, renamed by 00026;
	// platform-total-is-required-at-finalize), a double (00041), as the app pushed it or a person typed it. 0 = not known
	// yet, which a draft may be; Promote copies it onto the order, where placeOrder refuses a 0. Nothing here can derive
	// what the buyer paid. A draft carries no shipping money (00027, an-order-records-no-shipping-cost).
	PlatformTotal float64

	// WHAT THE MARKETPLACE SAYS IT WILL PAY OUT for this order (00065, an-order-carries-its-marketplace-deductions), as
	// the app read it at its last push that sent one: the subtotal, each line (IncomeDeductions, order_income.go) and
	// the total. All three nil = none (the CHECK order_drafts_income_breakdown_whole holds them together). Written by
	// OrderDraftPush only, whole — the marketplace's read, never a person's edit, so never touched. The order created
	// from the draft keeps it.
	IncomeSubTotal   *float64
	IncomeTotal      *float64
	IncomeDeductions IncomeDeductions `gorm:"type:jsonb"`

	// THE PLATFORM'S TWO DATES (00020), as the app pushed them or a person corrected them. Either may be nil on a draft:
	// Promote refuses a missing order date (platform-created-at-is-required-at-finalize), never a missing deadline.
	PlatformCreatedAt        *time.Time
	PlatformShipmentDeadline *time.Time

	// THE RESI (00061) — the courier's tracking number, as the app pushed it or a person corrected it, trimmed, up to 64
	// characters (the order's own rule, OrderCreateRequest.receipt_code). '' = none. Not unique and not indexed: the order
	// form opened from the draft starts with it, and placing sends what that field holds.
	ReceiptCode string

	// THE LABEL FILE (00062) — the document the resi is printed on, as the side panel uploaded it or a person replaced
	// it (the-panel-uploads-the-label-file): a document_service id plus a snapshot of its name and kind, the order's own
	// shape (Order.ReceiptDocumentID). '' = none; a removed file takes its two labels with it. Not verified, as an
	// order's is not.
	ReceiptDocumentID string
	ReceiptFilename   string
	ReceiptMimeType   string

	// THE MARKETPLACE the app read the order on (00063, an-extension-draft-carries-its-marketplace) — the shops table's
	// own codes (san_marketplace: 'shopee', 'tiktok', …); '' = not known. Written by OrderDraftPush only (a new draft,
	// or a re-push that sends one) — the tab's fact, never a person's edit, so never touched. Not the order's: an
	// order's marketplace is its shop's.
	Marketplace string

	// The lines; loaded on demand (OrderDraftDetail).
	Items []OrderDraftItem `gorm:"foreignKey:DraftID"`

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (OrderDraft) TableName() string {
	return "order_drafts"
}
