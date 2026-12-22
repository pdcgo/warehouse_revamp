package selling_service_models

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
)

// IncomeDeduction is one line of what the marketplace takes or adds on the way to an order's payout
// (an-order-carries-its-marketplace-deductions): its own words for the line as read at the push (Shopee's top line
// `display_name`, e.g. "Biaya Layanan"), its own code ("SERVICE_FEES", empty when it gives none) and the amount SIGNED
// as it gave it — a fee below 0, a voucher or shipping line above — exact, never rounded (the-backend-never-rounds-money).
type IncomeDeduction struct {
	Name   string  `json:"name"`
	Code   string  `json:"code"`
	Amount float64 `json:"amount"`
}

// IncomeDeductions is the `income_deductions` JSONB column of `orders` and `order_drafts` (selling 00065) — a JSON
// array of {name, code, amount} in the marketplace's order. Its two neighbours, IncomeSubTotal and IncomeTotal, are set
// with it or not at all (the `<table>_income_breakdown_whole` CHECK). ProductLogChanges' shape (product_service), with
// one difference: nil is NO BREAKDOWN, written as SQL NULL — never `[]`, which is a breakdown whose marketplace listed
// no line. ⚠ Build detail: the lines ride on their row rather than in a child table, since they are only ever read with
// it — never searched, filtered or joined — so a push, a create and a list page each stay one statement on the row.
type IncomeDeductions []IncomeDeduction

// Value writes the array; nil is SQL NULL (no breakdown), an empty slice is `[]`.
func (d IncomeDeductions) Value() (driver.Value, error) {
	if d == nil {
		return nil, nil
	}

	raw, err := json.Marshal([]IncomeDeduction(d))
	if err != nil {
		return nil, err
	}

	return string(raw), nil
}

// Scan reads the array back, as Postgres returns jsonb: text or bytes. SQL NULL reads as nil (no breakdown); `[]` as an
// empty, non-nil slice.
func (d *IncomeDeductions) Scan(src any) error {
	var raw []byte

	switch v := src.(type) {
	case nil:
		*d = nil

		return nil
	case []byte:
		raw = v
	case string:
		raw = []byte(v)
	default:
		return fmt.Errorf("income_deductions: cannot scan %T", src)
	}

	lines := []IncomeDeduction{}

	err := json.Unmarshal(raw, &lines)
	if err != nil {
		return err
	}

	*d = lines

	return nil
}

// Sale is the order's HARGA JUAL (harga-jual-is-the-subtotal-when-the-order-has-its-deductions): its `sub_total` —
// Shopee's Subtotal Pesanan, the figure settlement's Estimasi opens on — when the order carries its marketplace income
// breakdown, else what the buyer paid (`platform_total`), today's rule for every order without one. Its SQL twin, for a
// query that sums or sorts the sale, is selling_v1's orderSaleSQL; supplier_service reads it off Order Placed.
func (o Order) Sale() float64 {
	if o.IncomeSubTotal != nil {
		return *o.IncomeSubTotal
	}

	return o.PlatformTotal
}
