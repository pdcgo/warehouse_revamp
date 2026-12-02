package selling_service_models

import "time"

// Shop is a row of `shops` — one marketplace storefront owned by a SELLING team. Schema owned by
// goose (db_migrations); GORM only reads and writes rows (no AutoMigrate).
type Shop struct {
	ID       uint64 `gorm:"primaryKey"`
	TeamID   uint64
	Name     string
	ShopCode string `gorm:"column:shop_code"`

	// The marketplace enum stored as TEXT ("shopee", …) — mapped to/from the proto enum in
	// selling_v1/mapper.go. No DB CHECK on the value: the mapper + proto validation are the guard,
	// and a CHECK IN-list is just another place to forget when the enum grows (cf. #80).
	Marketplace string

	Description string

	// URL is the link to the shop's storefront on its marketplace, for a person to open (a-shop-has-an-optional-url):
	// "" = none, else an absolute http(s) link with a host (selling_v1's shopURL is the guard). Not unique, not searched.
	URL string `gorm:"column:url"`

	// Status is "open" or "closed" (ShopOpen, ShopClosed) — a shop is closed, never deleted
	// (a-shop-is-closed-never-deleted). ClosedAt is when it closed; nil while it is open (a CHECK holds the two together).
	// An empty Status is left to the column's default, open — a row written without one is an open shop.
	Status   string `gorm:"default:open"`
	ClosedAt *time.Time

	// The shop's primary CS, read from shop_users — never a column of shops, because the flag lives on
	// the grant (the-primary-cs-is-a-flag-on-a-grant). Filled by selling_v1's loadPrimaries; 0 = none.
	PrimaryUserID uint64 `gorm:"-"`

	CreatedAt time.Time
	UpdatedAt time.Time
}

func (Shop) TableName() string {
	return "shops"
}

// A shop's two states (a-shop-is-closed-never-deleted). Text in the column, guarded by shops_status_known.
const (
	ShopOpen   = "open"
	ShopClosed = "closed"
)

// IsClosed says whether the shop is closed — it takes no new selling (a-closed-shop-refuses-only-new-selling).
func (s *Shop) IsClosed() bool {
	return s.Status == ShopClosed
}
