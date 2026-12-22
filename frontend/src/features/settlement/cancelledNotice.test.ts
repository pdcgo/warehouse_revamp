import { describe, expect, it } from "vitest";

import { hasLiveCancel, type OrderSettlement, type SettlementEntry } from "../../pages/order-settlement/model";
import {
  cancelledNoBreakdown,
  cancelledWithDeductions,
  noEstimate,
  shortNoBreakdown,
  withDeductions,
} from "../../pages/order-settlement/fixtures";

// A CANCELLED ORDER IS TOLD APART FROM ONE WITH NO MARKETPLACE PRICE (#513). Both read `initialTotal` 0; only the
// cancelled one holds a live *Estimasi dibatalkan* row, which is what makes the ledger panel say *Pesanan dibatalkan —
// estimasi harga jual sudah dibalik* instead of *Harga jual marketplace tidak tercatat untuk pesanan ini*.
describe("hasLiveCancel — the order was cancelled", () => {
  it("Order C cancelled (its breakdown reversed too) holds a live cancel", () => {
    expect(cancelledWithDeductions.initialTotal).toBe(0);
    expect(hasLiveCancel(cancelledWithDeductions)).toBe(true);
  });

  it("Order B cancelled (no breakdown) holds a live cancel", () => {
    expect(cancelledNoBreakdown.initialTotal).toBe(0);
    expect(hasLiveCancel(cancelledNoBreakdown)).toBe(true);
  });

  it("a phone order — no price ever recorded — holds none, so it keeps today's notice", () => {
    expect(noEstimate.initialTotal).toBe(0);
    expect(hasLiveCancel(noEstimate)).toBe(false);
  });

  it("a live order holds none", () => {
    expect(hasLiveCancel(withDeductions)).toBe(false);
    expect(hasLiveCancel(shortNoBreakdown)).toBe(false);
  });

  it("a cancel undone by a later row is not live, and the undoing row is no cancel of its own", () => {
    const cancel = cancelledNoBreakdown.entries.find((e) => e.settlementType === "initial_total_cancel")!;
    const undo: SettlementEntry = {
      ...cancel,
      id: "undo-cancel",
      uniqueId: "order-uncancelled:11",
      change: -cancel.change,
      reversesId: cancel.id,
    };
    const undone: OrderSettlement = { ...cancelledNoBreakdown, entries: [...cancelledNoBreakdown.entries, undo] };
    expect(hasLiveCancel(undone)).toBe(false);
  });
});
