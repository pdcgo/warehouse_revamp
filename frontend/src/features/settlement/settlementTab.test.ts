import { describe, expect, it } from "vitest";

import { OrderSettlementListTab } from "../../gen/warehouse/settlement/v1/settlement_pb";
import type { OrderSettlement, SettlementEntry, SettlementType } from "../../pages/order-settlement/model";
import { SETTLEMENT_TABS, settlementTabOf } from "../../pages/order-settlement/settlementTab";
import { wireSettlementTab } from "./adapt";

// THE LIST'S TAB ROW (the-settlement-list-prototype-is-accepted): what the route sends for each tab, and the stories'
// copy of the server's rule (`tabClause` in settlement_list.go, pinned there by settlement_list_tab_test.go).

describe("wireSettlementTab", () => {
  it("sends each tab as its own enum, Semua as the unset one", () => {
    expect(SETTLEMENT_TABS.map((tab) => wireSettlementTab(tab))).toEqual([
      OrderSettlementListTab.UNSPECIFIED,
      OrderSettlementListTab.AWAITING,
      OrderSettlementListTab.MINUS,
      OrderSettlementListTab.PLUS,
      OrderSettlementListTab.UNRECORDED,
    ]);
  });
});

let nextId = 1;

function entry(settlementType: SettlementType, change: number, reversesId?: string): SettlementEntry {
  return {
    id: String(nextId++),
    uniqueId: `u-${nextId}`,
    settlementType,
    change,
    balance: 0,
    sourceType: "manual",
    actorName: "",
    occurredOn: "2026-12-01",
    postedOn: "2026-12-01",
    reversesId,
  };
}

function order(initialTotal: number, entries: SettlementEntry[]): OrderSettlement {
  const lastBalance = entries.reduce((sum, e) => sum + e.change, 0);
  return {
    orderId: 1n,
    orderRef: "R",
    shopId: 1n,
    shopName: "",
    teamName: "",
    initialTotal,
    deductionTotal: 0,
    lastBalance,
    goodsCost: 0,
    entries,
  };
}

describe("settlementTabOf (the stories' copy of the server's rule)", () => {
  it("puts an order whose only payout was reversed in full back in Belum cair", () => {
    const sale = entry("initial_total", -100_000);
    const fund = entry("fund", 98_000);
    const undo = entry("fund", -98_000, fund.id);
    expect(settlementTabOf(order(100_000, [sale, fund, undo]))).toBe("awaiting");
  });

  it("reads an ads fee as no payout", () => {
    expect(settlementTabOf(order(100_000, [entry("initial_total", -100_000), entry("external_ads_fee", -5_000)]))).toBe(
      "awaiting",
    );
  });

  it("reads a live payout by the balance's sign, an exact match in Semua only", () => {
    const sale = () => entry("initial_total", -100_000);
    expect(settlementTabOf(order(100_000, [sale(), entry("fund", 95_000)]))).toBe("minus");
    expect(settlementTabOf(order(100_000, [sale(), entry("fund", 103_000)]))).toBe("plus");
    expect(settlementTabOf(order(100_000, [sale(), entry("fund", 100_000)]))).toBeNull();
  });

  it("puts an order with no recorded sale in Tanpa harga jual only", () => {
    expect(settlementTabOf(order(0, [entry("fund", 50_000)]))).toBe("unrecorded");
  });
});
