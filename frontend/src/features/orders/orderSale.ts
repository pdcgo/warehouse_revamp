// THE ORDER'S HARGA JUAL, as the server counts it (harga-jual-is-the-subtotal-when-the-order-has-its-deductions).
//
// An order carrying the marketplace's income breakdown (an-order-carries-its-marketplace-deductions) sold for the
// breakdown's `sub_total` — Shopee's *Subtotal Pesanan*, the figure settlement's Estimasi opens on — and what the buyer
// paid (`platform_total`) is still shown, as a smaller *Dibayar pembeli* line. An order without one sold for
// `platform_total`, exactly as before.
//
// ⚠ ONE RULE, MIRRORED FROM THE SERVER — `COALESCE(income_sub_total, platform_total)` in
// `backend/services/selling_service/selling_v1/order_sale.go` (and `Order.Sale()` in the selling models). The breakdown
// is unset on the wire exactly when the order has none (`income_sub_total` is NULL), so "has a breakdown" is the whole
// test: a breakdown whose `sub_total` is 0 sells for 0, as the COALESCE keeps a 0. Every Harga jual figure and margin
// on the order list and the order page reads `orderSale`, so the row, the page and the server's sums and sort agree.

/** An order as the two functions below read it — `Order`'s two money facts. */
export interface OrderSaleFacts {
  /** What the buyer paid the platform. 0 = not recorded (an order placed before platform-total-is-required-at-finalize). */
  platformTotal: number;
  /** The marketplace's breakdown — absent when the order has none. */
  incomeBreakdown?: { subTotal: number };
}

/** The order's Harga jual: the breakdown's `sub_total` when it carries one, else `platform_total`. */
export function orderSale(order: OrderSaleFacts): number {
  return order.incomeBreakdown !== undefined ? order.incomeBreakdown.subTotal : order.platformTotal;
}

/**
 * What the buyer paid, for the smaller *Dibayar pembeli* line — only when the order carries a breakdown (without one,
 * Harga jual already IS what the buyer paid, and a second line would repeat it). `undefined` too when `platform_total`
 * is 0: not recorded, never "the buyer paid nothing".
 */
export function orderBuyerPaid(order: OrderSaleFacts): number | undefined {
  if (order.incomeBreakdown === undefined || order.platformTotal <= 0) {
    return undefined;
  }

  return order.platformTotal;
}
