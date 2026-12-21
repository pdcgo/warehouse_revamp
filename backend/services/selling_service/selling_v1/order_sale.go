package selling_v1

import "fmt"

// orderSaleSQL is the order's HARGA JUAL as SQL (harga-jual-is-the-subtotal-when-the-order-has-its-deductions) —
// selling_service_models.Order.Sale() for a query: the marketplace's `sub_total` (Shopee's Subtotal Pesanan) when the
// order carries its income breakdown (an-order-carries-its-marketplace-deductions), else what the buyer paid,
// `platform_total` — today's figure for every order without one. `income_sub_total` is NULL exactly when the order has
// no breakdown (the `orders_income_breakdown_whole` CHECK, selling 00065), so the COALESCE is the whole rule.
//
// EVERY query that SUMS or SORTS an order's sale reads it through orderSale — OrderStat's money and its margin's
// measurable test, OrderList's PLATFORM_TOTAL sort, the Analytic re-fold's `mp_total` — so the figures and the
// order of the rows can never disagree on which number an order sold for. A per-row figure (the order's own
// `platform_total` on the wire, the export's Platform total column) stays what the buyer paid.
//
// %[1]s is the `orders` row's qualifier, "" or "o." (orderSale). A var, not a const, only so a test can time the
// previous shape on the same seed (SetOrderSaleSQL).
var orderSaleSQL = `COALESCE(%[1]sincome_sub_total, %[1]splatform_total)`

// orderSale is orderSaleSQL over the `orders` row named `alias` — "" for a query whose only orders row is unqualified.
func orderSale(alias string) string {
	if alias != "" {
		alias += "."
	}

	return fmt.Sprintf(orderSaleSQL, alias)
}
