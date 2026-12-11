import { describe, expect, it } from "vitest";

import { SettlementStatus } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import {
  TIKTOK_SETTLEMENT_VIEWS,
  isEstimated,
  tiktokRowDateOf,
  tiktokSettlementAskKey,
  tiktokSettlementAskOf,
  tiktokSettlementRequestOf,
} from "./tiktokSettlement";

// Penyelesaian on a TikTok tab — what each segment and period asks, and which day a row is listed by (the Transaksi
// page's own columns). The days come from THIS file's arithmetic, never from the code under test.

/** Thursday 10 Dec 2026, 10:00 WIB: this month is 1–10 Dec, this week 7–10 Dec, 30 days 11 Nov–10 Dec. */
const NOW = new Date(Date.UTC(2026, 11, 10, 3, 0));

describe("tiktokSettlementAskOf — a segment and a period → the request", () => {
  it("opens on Selesai — and each period is Shopee's, on the Jakarta calendar", () => {
    expect(TIKTOK_SETTLEMENT_VIEWS).toEqual(["settled", "toSettle"]);
    expect(tiktokSettlementAskOf("settled", "month", NOW)).toEqual({ status: SettlementStatus.SETTLED, startDate: "2026-12-01", endDate: "2026-12-10" });
    expect(tiktokSettlementAskOf("toSettle", "week", NOW)).toEqual({ status: SettlementStatus.TO_SETTLE, startDate: "2026-12-07", endDate: "2026-12-10" });
    expect(tiktokSettlementAskOf("settled", "days30", NOW)).toEqual({ status: SettlementStatus.SETTLED, startDate: "2026-11-11", endDate: "2026-12-10" });
  });

  it("sends the tab and the days, a later page its cursor — keyed so another tab or period starts over", () => {
    const ask = tiktokSettlementAskOf("toSettle", "month", NOW);

    expect(tiktokSettlementRequestOf(ask)).toEqual({ status: SettlementStatus.TO_SETTLE, startDate: "2026-12-01", endDate: "2026-12-10" });
    expect(tiktokSettlementRequestOf(ask, "20")).toMatchObject({ cursor: "20" });
    expect(tiktokSettlementAskKey(ask)).not.toBe(tiktokSettlementAskKey(tiktokSettlementAskOf("settled", "month", NOW)));
    expect(tiktokSettlementAskKey(ask)).not.toBe(tiktokSettlementAskKey(tiktokSettlementAskOf("toSettle", "week", NOW)));
  });
});

describe("a row's date and estimate", () => {
  it("lists an Untuk Dibayar row by its order's day and marks it estimated; every other row by its settlement", () => {
    const row = { placedAt: 100n, settledAt: 200n };

    expect(tiktokRowDateOf({ ...row, status: SettlementStatus.TO_SETTLE })).toBe(100n);
    expect(tiktokRowDateOf({ ...row, status: SettlementStatus.SETTLED })).toBe(200n);
    expect(tiktokRowDateOf({ ...row, status: SettlementStatus.UNSPECIFIED })).toBe(200n);
    expect(isEstimated({ status: SettlementStatus.TO_SETTLE })).toBe(true);
    expect(isEstimated({ status: SettlementStatus.SETTLED })).toBe(false);
  });
});
