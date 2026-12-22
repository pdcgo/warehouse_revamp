import { describe, expect, it } from "vitest";
import { create } from "@bufbuild/protobuf";

import {
  OrderSettlementSchema,
  SettlementEntrySchema,
  SettlementType,
  SourceType,
} from "../../gen/warehouse/settlement/v1/settlement_pb";
import { isEstimate, netReceived } from "../../pages/order-settlement/model";
import { entryFromWire, settlementFromWire, wireSettlementType } from "./adapt";

// WHAT REACHED US LEAVES THE CREATE DEDUCTIONS OUT (an-order-carries-its-marketplace-deductions — #497's rework). The
// wire's `deduction_total` reaches the screen's model, and every read of "what reached us" goes through `netReceived`:
// Order C — Harga jual 100.000, its deductions −12.000, the payout 88.000 — reads 88.000, never 100.000.
describe("an order's create deductions are the estimate, never money that reached us", () => {
  it("the wire's deduction_total reaches the model, and netReceived adds it", () => {
    const orderC = settlementFromWire(
      create(OrderSettlementSchema, { orderId: 9n, initialTotal: 100_000, deductionTotal: -12_000, lastBalance: 0 }),
    );

    expect(orderC.deductionTotal).toBe(-12_000);
    expect(netReceived(orderC)).toBe(88_000);
  });

  it("an order without the breakdown reads as before — lastBalance + initialTotal", () => {
    const orderB = settlementFromWire(create(OrderSettlementSchema, { orderId: 8n, initialTotal: 102_000, lastBalance: -7_000 }));

    expect(orderB.deductionTotal).toBe(0);
    expect(netReceived(orderB)).toBe(95_000);
  });

  it("a Potongan row is the type `deduction` — part of the estimate — both ways on the wire", () => {
    const row = entryFromWire(
      create(SettlementEntrySchema, {
        id: 3n,
        uniqueId: "order-create-deduction:9:2",
        settlementType: SettlementType.DEDUCTION,
        sourceType: SourceType.ORDER_CREATE_DEDUCTION,
        change: 8_000,
      }),
    );

    expect(row.settlementType).toBe("deduction");
    expect(wireSettlementType.deduction).toBe(SettlementType.DEDUCTION);
    expect(isEstimate("deduction")).toBe(true);
    expect(isEstimate("initial_total")).toBe(true);
    expect(isEstimate("initial_total_cancel")).toBe(true);
    expect(isEstimate("fund")).toBe(false);
    expect(isEstimate("other")).toBe(false);
  });
});
