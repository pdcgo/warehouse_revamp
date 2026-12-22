import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { OrderIncomeBreakdownSchema, OrderSchema } from "../../gen/warehouse/selling/v1/order_pb";
import { orderBuyerPaid, orderSale } from "./orderSale";

// THE ORDER'S HARGA JUAL — `orderSale` mirrors the server's `COALESCE(income_sub_total, platform_total)`
// (selling_v1/order_sale.go), `orderBuyerPaid` gives the smaller *Dibayar pembeli* line its figure. Read off the
// GENERATED `Order`, so an unset breakdown is exactly what the wire hands the page: `undefined`.
//
// `npm run test:unit` (vitest.unit.config.ts — plain Node, no browser).

/** Order C's breakdown: Shopee's subtotal 100.000, its three non-zero lines, total 88.000. */
const breakdown = (subTotal = 100_000) =>
  create(OrderIncomeBreakdownSchema, {
    subTotal,
    deductions: [
      { name: "Voucher & Subsidi", code: "VOUCHER", amount: 2_000 },
      { name: "Biaya Platform", code: "COMMISSION_FEE", amount: -8_000 },
      { name: "Biaya Layanan", code: "SERVICE_FEE", amount: -6_000 },
    ],
    total: 88_000,
  });

describe("orderSale / orderBuyerPaid", () => {
  it("no breakdown: Harga jual is what the buyer paid, and there is no second line", () => {
    const order = create(OrderSchema, { platformTotal: 102_000 });

    expect(order.incomeBreakdown).toBeUndefined();
    expect(orderSale(order)).toBe(102_000);
    expect(orderBuyerPaid(order)).toBeUndefined();
  });

  it("a breakdown: Harga jual is its sub_total, and what the buyer paid is the smaller line", () => {
    const order = create(OrderSchema, { platformTotal: 105_000, incomeBreakdown: breakdown() });

    expect(orderSale(order)).toBe(100_000);
    expect(orderBuyerPaid(order)).toBe(105_000);
  });

  it("platform_total 0 without a breakdown: 0 — not recorded, which every cell draws as a dash", () => {
    const order = create(OrderSchema, { platformTotal: 0 });

    expect(orderSale(order)).toBe(0);
    expect(orderBuyerPaid(order)).toBeUndefined();
  });

  it("platform_total 0 with a breakdown: the sub_total still sells, and no 'paid Rp 0' line", () => {
    const order = create(OrderSchema, { platformTotal: 0, incomeBreakdown: breakdown() });

    expect(orderSale(order)).toBe(100_000);
    expect(orderBuyerPaid(order)).toBeUndefined();
  });

  it("a breakdown whose sub_total is 0 sells for 0 — the COALESCE keeps a 0, only NULL falls through", () => {
    const order = create(OrderSchema, { platformTotal: 105_000, incomeBreakdown: breakdown(0) });

    expect(orderSale(order)).toBe(0);
    expect(orderBuyerPaid(order)).toBe(105_000);
  });

  it("a fraction is kept exact — nothing here rounds (the-backend-never-rounds-money)", () => {
    const order = create(OrderSchema, { platformTotal: 105_000.5, incomeBreakdown: breakdown(99_999.75) });

    expect(orderSale(order)).toBe(99_999.75);
    expect(orderBuyerPaid(order)).toBe(105_000.5);
  });
});
