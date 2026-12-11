import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { SettlementStatus } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import {
  affiliateCommissionOf,
  settlementStatusOf,
  signedRupiah,
  tiktokDetailIdsOf,
  tiktokSettlementDetailsOf,
  tiktokSettlementOf,
  tiktokSettlementPageOf,
  tiktokSettlementQueryOf,
} from "./settlement";
import type { TiktokStatementRecord } from "./settlementReader";

// The Transaksi page's rows → TiktokSettlementService's answers, and a request → what the reader asks (step 5's
// probe's shapes, 2026-12-11). MADE-UP rows only — this repo is public.

/** Thursday 3 Dec 2026, 10:00 WIB: this month is 1–3 Dec. */
const NOW = new Date(Date.UTC(2026, 11, 3, 3, 0));
/** 00:00:00.000 WIB of 1 Dec and 23:59:59.999 WIB of 3 Dec, in milliseconds — counted here, not by the code. */
const DEC_1_START_MS = Date.UTC(2026, 10, 30, 17, 0, 0, 0);
const DEC_3_END_MS = Date.UTC(2026, 11, 3, 16, 59, 59, 999);

/** 2 Dec 2026 at `hour`:15 UTC, in TikTok's milliseconds as text — and the same in unix seconds. */
const ms = (hour: number) => String(Date.UTC(2026, 11, 2, hour, 15));
const sec = (hour: number) => BigInt(Date.UTC(2026, 11, 2, hour, 15) / 1000);

const money = (amount: unknown) => ({ amount });

/** A made-up settled order row, as the reader hands it back. */
function settledOrder(over: Partial<TiktokStatementRecord> = {}): TiktokStatementRecord {
  return {
    statement_detail_id: "7400000000000000001",
    reference_id: "580000000000000001",
    trade_order_id: "580000000000000001",
    trade_type: 1,
    settlement_status: 2,
    placed_time: ms(1),
    settlement_time: ms(9),
    estimate_settle_time: ms(8),
    to_settle_reason: undefined,
    settlement_amount: money("85000"),
    earning_amount: money("100000"),
    fees: money("-15000"),
    other_fee: undefined,
    ...over,
  };
}

describe("tiktokSettlementOf — one row of the Transaksi page", () => {
  it("maps a settled order: its ids as text, the page's badge, the signed amounts, ms → seconds, the settlement's time", () => {
    expect(tiktokSettlementOf(settledOrder())).toEqual({
      transactionId: "7400000000000000001",
      referenceId: "580000000000000001",
      orderId: "580000000000000001",
      tradeType: 1,
      otherFeeType: undefined,
      label: "Pesanan",
      otherFeeText: undefined,
      status: SettlementStatus.SETTLED,
      amount: 85000,
      earning: 100000,
      fees: -15000,
      placedAt: sec(1),
      settledAt: sec(9),
      // A settled row's estimate is not its date: only an Untuk Dibayar row carries one.
      estimatedSettleAt: undefined,
      toSettleReason: undefined,
    });
  });

  it("maps an Untuk Dibayar row: its estimated date and why it waits — never a settlement time", () => {
    const row = tiktokSettlementOf(settledOrder({ settlement_status: 1, settlement_time: ms(9), to_settle_reason: 1 }));

    expect(row?.status).toBe(SettlementStatus.TO_SETTLE);
    expect(row?.estimatedSettleAt).toBe(sec(8));
    expect(row?.settledAt).toBeUndefined();
    expect(row?.toSettleReason).toBe(1);
  });

  it("keeps a reason only on an Untuk Dibayar row, and only a whole number above 0", () => {
    expect(tiktokSettlementOf(settledOrder({ to_settle_reason: 3 }))?.toSettleReason).toBeUndefined();
    expect(tiktokSettlementOf(settledOrder({ settlement_status: 1, to_settle_reason: 0 }))?.toSettleReason).toBeUndefined();
    expect(tiktokSettlementOf(settledOrder({ settlement_status: 1, to_settle_reason: "3" }))?.toSettleReason).toBeUndefined();
  });

  it("maps an adjustment: Penyesuaian, its kind and Seller Center's own words trimmed — no order when trade_order_id is 0", () => {
    const row = tiktokSettlementOf(
      settledOrder({
        reference_id: "ADJ00000001",
        trade_order_id: "0",
        trade_type: 2,
        settlement_amount: money("-25000"),
        earning_amount: money("0"),
        fees: money("-25000"),
        other_fee: { type: 14, starling: { starling_text: "  Biaya iklan " } },
      }),
    );

    expect(row).toMatchObject({ referenceId: "ADJ00000001", tradeType: 2, label: "Penyesuaian", otherFeeType: 14, otherFeeText: "Biaya iklan", amount: -25000, earning: 0 });
    expect(row?.orderId).toBeUndefined();
  });

  it("leaves blank words, an empty order and an unknown type's badge unset", () => {
    const row = tiktokSettlementOf(settledOrder({ trade_order_id: "", trade_type: 4, other_fee: { type: 5, starling: { starling_text: "  " } } }));

    expect(row?.orderId).toBeUndefined();
    expect(row?.label).toBe("");
    expect(row?.otherFeeType).toBe(5);
    expect(row?.otherFeeText).toBeUndefined();
  });

  it("leaves out a row without an id — or with an id that is a number (19 digits do not survive one)", () => {
    expect(tiktokSettlementOf(settledOrder({ statement_detail_id: undefined }))).toBeUndefined();
    expect(tiktokSettlementOf(settledOrder({ statement_detail_id: 7400000000000000 }))).toBeUndefined();
    expect(tiktokSettlementOf(settledOrder({ statement_detail_id: "74x1" }))).toBeUndefined();
    expect(tiktokSettlementOf(null)).toBeUndefined();
  });

  it("never reads a 0 it was not given: no number → unset; a 0 time → unset; an unknown status → unspecified", () => {
    const row = tiktokSettlementOf(
      settledOrder({ settlement_status: 9, settlement_amount: money("Rp85.000"), earning_amount: money(""), fees: { amount: undefined }, placed_time: "0" }),
    );

    expect(row?.status).toBe(SettlementStatus.UNSPECIFIED);
    expect(row?.amount).toBeUndefined();
    expect(row?.earning).toBeUndefined();
    expect(row?.fees).toBeUndefined();
    expect(row?.placedAt).toBeUndefined();
    expect(row?.settledAt).toBeUndefined();
  });
});

describe("signedRupiah and settlementStatusOf", () => {
  it("reads whole or decimal rupiah as text, its sign kept; a finite number too", () => {
    expect(signedRupiah("12500")).toBe(12500);
    expect(signedRupiah("-12500")).toBe(-12500);
    expect(signedRupiah("12500.50")).toBe(12500.5);
    expect(signedRupiah(-300)).toBe(-300);
    expect(signedRupiah("1.000.000")).toBeUndefined();
    expect(signedRupiah(Number.NaN)).toBeUndefined();
    expect(signedRupiah(null)).toBeUndefined();
  });

  it("reads Seller Center's settlement_status 2 as Selesai and 1 as Untuk Dibayar", () => {
    expect(settlementStatusOf(2)).toBe(SettlementStatus.SETTLED);
    expect(settlementStatusOf(1)).toBe(SettlementStatus.TO_SETTLE);
    expect(settlementStatusOf(0)).toBe(SettlementStatus.UNSPECIFIED);
    expect(settlementStatusOf("2")).toBe(SettlementStatus.UNSPECIFIED);
  });
});

describe("tiktokSettlementPageOf — a page, its total and the next offset", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => settledOrder({ statement_detail_id: `74000000000000000${10 + i}` }));

  it("answers the rows in Seller Center's order, the total, and the next offset while search_next_has_more", () => {
    const page = tiktokSettlementPageOf(20, rows(20), 86, true);

    expect(page.settlements?.map((s) => s.transactionId)).toEqual(rows(20).map((r) => r.statement_detail_id));
    expect(page.total).toBe(86);
    expect(page.nextCursor).toBe("40");
  });

  it("answers a next offset while the rows read are fewer than total_record, has_more or not", () => {
    expect(tiktokSettlementPageOf(0, rows(20), 30, false).nextCursor).toBe("20");
    expect(tiktokSettlementPageOf(20, rows(10), 30, false).nextCursor).toBeUndefined();
    expect(tiktokSettlementPageOf(0, rows(12), 12, false).nextCursor).toBeUndefined();
  });

  it("never loops on a page of no rows, and counts a row it left out as read", () => {
    expect(tiktokSettlementPageOf(40, [], 86, true).nextCursor).toBeUndefined();

    const page = tiktokSettlementPageOf(0, [settledOrder({ statement_detail_id: "" }), ...rows(19)], 40, false);

    expect(page.settlements).toHaveLength(19);
    expect(page.nextCursor).toBe("20");
  });

  it("gives no total when Seller Center gives none it can count", () => {
    expect(tiktokSettlementPageOf(0, rows(1), undefined, false).total).toBeUndefined();
    expect(tiktokSettlementPageOf(0, rows(1), "86", false).total).toBeUndefined();
    expect(tiktokSettlementPageOf(0, rows(1), -1, false).total).toBeUndefined();
  });
});

describe("tiktokSettlementQueryOf — a request → the reader's ask", () => {
  it("reads Selesai over this month by the settlement's time, from the first row, 20 a page — in Jakarta milliseconds", () => {
    expect(tiktokSettlementQueryOf({}, NOW)).toEqual({
      status: SettlementStatus.SETTLED,
      days: { startDate: "2026-12-01", endDate: "2026-12-03" },
      ask: { settlementStatus: 2, from: 0, size: 20, timeKey: "settlement_time", lowerMs: DEC_1_START_MS, upperMs: DEC_3_END_MS },
    });
    expect(tiktokSettlementQueryOf({ status: SettlementStatus.UNSPECIFIED }, NOW).ask.settlementStatus).toBe(2);
  });

  it("reads Untuk Dibayar by the order's time (place_time), Seller Center's settlement_status 1", () => {
    const query = tiktokSettlementQueryOf({ status: SettlementStatus.TO_SETTLE, startDate: "2026-11-04", endDate: "2026-12-03", cursor: "20" }, NOW);

    expect(query.status).toBe(SettlementStatus.TO_SETTLE);
    expect(query.ask).toEqual({
      settlementStatus: 1,
      from: 20,
      size: 20,
      timeKey: "place_time",
      lowerMs: Date.UTC(2026, 10, 3, 17, 0, 0, 0),
      upperMs: DEC_3_END_MS,
    });
  });

  it("refuses a malformed day, a first day after the last, and a cursor that is not an offset — invalid_argument", () => {
    for (const req of [{ startDate: "2026-02-30" }, { endDate: "3 Dec" }, { startDate: "2026-12-04", endDate: "2026-12-03" }, { cursor: "AaA9=" }, { cursor: "-20" }]) {
      let err: ConnectError | undefined;

      try {
        tiktokSettlementQueryOf(req, NOW);
      } catch (e) {
        err = ConnectError.from(e);
      }

      expect(err?.code, JSON.stringify(req)).toBe(Code.InvalidArgument);
    }
  });

  it("reads a blank cursor as the first page", () => {
    expect(tiktokSettlementQueryOf({ cursor: " " }, NOW).ask.from).toBe(0);
  });
});

describe("the detail — its ids and each row's affiliate commission", () => {
  it("takes 1 to 20 ids of digits, trimmed — none, 21, a blank or a non-digit one → invalid_argument", () => {
    expect(tiktokDetailIdsOf([" 7400000000000000001 ", "7400000000000000002"])).toEqual(["7400000000000000001", "7400000000000000002"]);
    expect(tiktokDetailIdsOf(Array.from({ length: 20 }, (_, i) => String(i + 1)))).toHaveLength(20);

    for (const ids of [[], Array.from({ length: 21 }, (_, i) => String(i + 1)), [""], ["74a"], ["7400000000000000001", " "]]) {
      let err: ConnectError | undefined;

      try {
        tiktokDetailIdsOf(ids);
      } catch (e) {
        err = ConnectError.from(e);
      }

      expect(err?.code, JSON.stringify(ids)).toBe(Code.InvalidArgument);
    }
  });

  it("sums the out lines whose type starts affiliate — affiliate_shop_ads_commission too — and nothing else", () => {
    expect(
      affiliateCommissionOf([
        { type: "platform_commission", amount: "-3000" },
        { type: "affiliate_commission", amount: "-1000" },
        { type: "affiliate_shop_ads_commission", amount: "-500" },
        { type: "seller_shipping_fee", amount: "-9000" },
      ]),
    ).toBe(-1500);
  });

  it("is 0 when the detail has none — and a line with no number counts nothing", () => {
    expect(affiliateCommissionOf([{ type: "platform_commission", amount: "-3000" }])).toBe(0);
    expect(affiliateCommissionOf([])).toBe(0);
    expect(affiliateCommissionOf([{ type: "affiliate_commission", amount: "" }, null, { type: 7, amount: "-1" }])).toBe(0);
  });

  it("answers one detail per id, in the ids' order — an id the reader did not hand back has 0", () => {
    expect(
      tiktokSettlementDetailsOf(
        ["2", "1", "3"],
        [
          { id: "1", lines: [{ type: "affiliate_commission", amount: "-700" }] },
          { id: "2", lines: [] },
        ],
      ),
    ).toEqual({
      details: [
        { transactionId: "2", affiliateCommission: 0 },
        { transactionId: "1", affiliateCommission: -700 },
        { transactionId: "3", affiliateCommission: 0 },
      ],
    });
  });
});
