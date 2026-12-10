package product_service_models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"
)

// ProductLog is a row of `product_logs` — one line of a product's history (backlog #149, #179), read by the product
// page's Riwayat Produk card (ProductLogList). Append-only. Two kinds:
//
//   - `code_changed` — the code it took when its team's code changed (a-team-code-change-recomposes-its-product-codes):
//     `old_code` → `new_code`. Its `old_code` is also the product's FORMER code, which still finds it (the decision's Q1
//     "A", backlog #152) — every former-code read filters on this kind;
//   - `updated` — Root or the Administrator edited the product of a team they hold no role in (ProductUpdate as an
//     override, a-root-edit-of-a-product-writes-a-riwayat-line): `changes` holds each field the edit changed, the codes
//     are empty (a code correction is one of the changes, so it never reads as a former code).
type ProductLog struct {
	ID        uint64 `gorm:"primaryKey"`
	ProductID uint64
	Kind      string
	OldCode   string
	NewCode   string
	// The opaque user_service id of whoever changed the team code or saved the edit, and whether they were Root or the
	// Administrator outside the team (an-override-is-stamped-in-every-service) — always, on an `updated` line.
	ActorID    uint64
	IsOverride bool
	// An `updated` line's changed fields, in the form's order; `[]` on a `code_changed` line (product 00013).
	Changes   ProductLogChanges `gorm:"type:jsonb"`
	CreatedAt time.Time
}

func (ProductLog) TableName() string {
	return "product_logs"
}

// ProductLogCodeChanged is the kind of the line a team code change writes.
const ProductLogCodeChanged = "code_changed"

// ProductLogUpdated is the kind of the line an override edit writes (a-root-edit-of-a-product-writes-a-riwayat-line).
const ProductLogUpdated = "updated"

// The fields an `updated` line names — ProductUpdate's, as stored in `changes[].field`. A description and the pictures
// are NAMED ONLY (both values empty): neither has a short text value a line can show old → new.
const (
	ProductLogFieldProductCode   = "product_code"
	ProductLogFieldName          = "name"
	ProductLogFieldDescription   = "description"
	ProductLogFieldCategory      = "category"
	ProductLogFieldImages        = "images"
	ProductLogFieldCrossMarkup   = "cross_markup"
	ProductLogFieldCrossLocked   = "cross_locked"
	ProductLogFieldReservedStock = "reserved_stock"
	// The product's own Riset switch (a-research-team-marks-its-research-products) — "true" / "false".
	ProductLogFieldResearch = "research"
)

// ProductLogChange is one field an `updated` line changed: the field's word and its value before and after as text —
// ids, basis points and units in decimal, a lock as "true" / "false", a name or a code as saved; the screen formats them.
type ProductLogChange struct {
	Field string `json:"field"`
	Old   string `json:"old"`
	New   string `json:"new"`
}

// ProductLogChanges is the `changes` JSONB column (product 00013) — a JSON array, `[]` when empty. ⚠ Build detail: the
// changes ride on their line rather than in a child table, since they are only ever read WITH it (the Riwayat page's one
// SELECT) — never searched, filtered or joined — so one row keeps the edit to one INSERT and the page to one read.
type ProductLogChanges []ProductLogChange

// Value writes the array; nil is `[]`, never SQL NULL (the column is NOT NULL).
func (c ProductLogChanges) Value() (driver.Value, error) {
	if c == nil {
		return "[]", nil
	}

	raw, err := json.Marshal([]ProductLogChange(c))
	if err != nil {
		return nil, err
	}

	return string(raw), nil
}

// Scan reads the array back, as Postgres returns jsonb: text or bytes.
func (c *ProductLogChanges) Scan(src any) error {
	var raw []byte

	switch v := src.(type) {
	case nil:
		*c = nil

		return nil
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return fmt.Errorf("product_logs.changes: cannot scan %T", src)
	}

	return json.Unmarshal(raw, (*[]ProductLogChange)(c))
}
