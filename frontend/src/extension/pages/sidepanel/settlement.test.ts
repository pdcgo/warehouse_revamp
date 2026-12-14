import { Code, ConnectError } from "@connectrpc/connect";
import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { ExtractSettlementListResponseSchema, SettlementFlow } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ExtractSettlementListResponse } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { NOT_SIGNED_IN } from "../../services/shopeeOrder";
import {
  SETTLEMENT_PERIODS,
  SETTLEMENT_VIEWS,
  isNotSignedIn,
  noteLineOf,
  pageAskOf,
  settlementAskKey,
  settlementAskOf,
  settlementListStateOf,
  settlementNoteOf,
  settlementRequestOf,
  signedAmountOf,
} from "./settlement";
import type { SettlementPageRead } from "./settlement";

// The Penyelesaian tab's rules (penyelesaian-lists-shopees-income — the wallet page): what a direction and period ask,
// how an amount is signed, and how the pages' reads show. Made-up values only.

/** Thursday 3 Dec 2026, 10:00 WIB. */
const THU = new Date(Date.UTC(2026, 11, 3, 3, 0));

const answer = (ids: string[], nextCursor?: string): ExtractSettlementListResponse =>
  create(ExtractSettlementListResponseSchema, { settlements: ids.map((transactionId) => ({ transactionId })), nextCursor });

const read = (over: Partial<SettlementPageRead> = {}): SettlementPageRead => ({
  data: undefined,
  error: null,
  isFetching: false,
  isPending: true,
  isPlaceholderData: false,
  ...over,
});
const done = (data: ExtractSettlementListResponse, over: Partial<SettlementPageRead> = {}) => read({ data, isPending: false, ...over });

// penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*.
describe("following the wallet page — what the page's filter asks", () => {
  const note = (seq: number, types = [4000, 4001, 402]) =>
    ({ kind: "swx-wallet-filter", filter: { begin_time: 1_796_058_000, end_time: 1_796_489_999, transaction_types: types }, seq }) as const;

  it("asks the page's types and time alone, verbatim — no direction, no days — and a later page its cursor", () => {
    const ask = pageAskOf(note(2));

    expect(settlementRequestOf(ask)).toEqual({ transactionTypes: [4000, 4001, 402], beginTime: 1_796_058_000n, endTime: 1_796_489_999n });
    expect(settlementRequestOf(ask, "cur-2")).toEqual({
      transactionTypes: [4000, 4001, 402],
      beginTime: 1_796_058_000n,
      endTime: 1_796_489_999n,
      cursor: "cur-2",
    });
  });

  it("the tab's own filters still ask their direction and days", () => {
    expect(settlementRequestOf(settlementAskOf("out", "month", THU))).toEqual({ flow: SettlementFlow.OUT, startDate: "2026-12-01", endDate: "2026-12-03" });
    expect(settlementRequestOf(settlementAskOf("all", "week", THU), "cur-3")).toEqual({
      flow: SettlementFlow.UNSPECIFIED,
      startDate: "2026-11-30",
      endDate: "2026-12-03",
      cursor: "cur-3",
    });
  });

  it("each new request of the page is a new ask (Terapkan again too), so is another filter; the own filters' key as before", () => {
    expect(settlementAskKey(pageAskOf(note(2)))).toBe(settlementAskKey(pageAskOf(note(2))));
    expect(settlementAskKey(pageAskOf(note(3)))).not.toBe(settlementAskKey(pageAskOf(note(2))));
    expect(settlementAskKey(pageAskOf(note(2, [4000])))).not.toBe(settlementAskKey(pageAskOf(note(2))));
    expect(settlementAskKey(settlementAskOf("in", "month", THU))).toBe(`${SettlementFlow.IN}:2026-12-01:2026-12-03`);
  });
});

describe("settlementAskOf — what each direction and period asks", () => {
  it("Semua asks both ways, Masuk money in, Keluar money out", () => {
    expect(settlementAskOf("all", "month", THU).flow).toBe(SettlementFlow.UNSPECIFIED);
    expect(settlementAskOf("in", "month", THU).flow).toBe(SettlementFlow.IN);
    expect(settlementAskOf("out", "month", THU).flow).toBe(SettlementFlow.OUT);
  });

  it("asks the period's days: Bulan Ini the 1st–today, Minggu Ini Monday–today, 30 Hari 30 days", () => {
    expect(settlementAskOf("all", "month", THU)).toEqual({ flow: SettlementFlow.UNSPECIFIED, startDate: "2026-12-01", endDate: "2026-12-03" });
    expect(settlementAskOf("out", "week", THU)).toEqual({ flow: SettlementFlow.OUT, startDate: "2026-11-30", endDate: "2026-12-03" });
    expect(settlementAskOf("in", "days30", THU)).toEqual({ flow: SettlementFlow.IN, startDate: "2026-11-04", endDate: "2026-12-03" });
  });

  it("offers Semua first and Bulan Ini first — the wallet page's defaults", () => {
    expect(SETTLEMENT_VIEWS).toEqual(["all", "in", "out"]);
    expect(SETTLEMENT_PERIODS).toEqual(["month", "week", "days30"]);
  });
});

describe("signedAmountOf — the amount with its direction", () => {
  it("is positive in, negative out, unsigned when Shopee gave no direction, none without an amount", () => {
    expect(signedAmountOf({ amount: 125_500, flow: SettlementFlow.IN })).toBe(125_500);
    expect(signedAmountOf({ amount: 50_000, flow: SettlementFlow.OUT })).toBe(-50_000);
    expect(signedAmountOf({ amount: 7_000, flow: SettlementFlow.UNSPECIFIED })).toBe(7_000);
    expect(signedAmountOf({ amount: undefined, flow: SettlementFlow.OUT })).toBeUndefined();
  });
});

describe("settlementNoteOf / noteLineOf — what of Shopee's note a row and its detail show, never raw JSON", () => {
  const SAMPLE = "Adjustment for Affiliate Free Sample Shipping Fee";

  it("shows a JSON note's labelled fields — the first as the row's line — and nothing raw", () => {
    const note = settlementNoteOf({ label: SAMPLE, orderSn: undefined, description: '{"free_sample_order_id":"1700000000000000001","x":1}' });

    expect(note).toEqual({ fields: [{ key: "free_sample_order_id", label: "Free Sample Order ID", value: "1700000000000000001" }] });
    expect(noteLineOf(note)).toBe("Free Sample Order ID: 1700000000000000001");
  });

  it("leaves out a field that only repeats the row's order number — keeps one naming another order", () => {
    const same = settlementNoteOf({ label: "x", orderSn: "261201SWXW0010", description: '{"order_sn":"261201SWXW0010","tracking_number":"SPXID000000000010"}' });
    const other = settlementNoteOf({ label: "x", orderSn: "261201SWXW0010", description: '{"order_sn":"261201SWXW0011"}' });

    expect(same.fields.map((f) => f.key)).toEqual(["tracking_number"]);
    expect(noteLineOf(same)).toBe("No. Resi: SPXID000000000010");
    expect(other.fields.map((f) => f.value)).toEqual(["261201SWXW0011"]);
  });

  it("shows a plain-text note as its text — unless it only repeats the title — and nothing for no note", () => {
    const plain = settlementNoteOf({ label: "Penarikan", orderSn: undefined, description: " Catatan contoh dari Shopee " });

    expect(plain).toEqual({ fields: [], text: "Catatan contoh dari Shopee" });
    expect(noteLineOf(plain)).toBe("Catatan contoh dari Shopee");
    expect(settlementNoteOf({ label: SAMPLE, orderSn: undefined, description: ` ${SAMPLE.toUpperCase()} ` })).toEqual({ fields: [] });
    expect(noteLineOf(settlementNoteOf({ label: "Penarikan", orderSn: undefined, description: undefined }))).toBeUndefined();
    expect(noteLineOf(settlementNoteOf({ label: "Penarikan", orderSn: undefined, description: '{"secret":"1"}' }))).toBeUndefined();
  });

  // The 🔄 *Shopee's own title and reason are read too*: the reason, under its label, when no labelled field leads.
  it("shows Shopee's reason under its label when the note has no labelled field — before a plain-text note", () => {
    const reason = { label: "Alasan Penyesuaian", value: "Selisih ongkir contoh" };
    const plain = settlementNoteOf({ label: "Penarikan", orderSn: undefined, description: " Catatan contoh dari Shopee " });
    const labelled = settlementNoteOf({ label: "x", orderSn: undefined, description: '{"tracking_number":"SPXID000000000012"}' });

    expect(noteLineOf({ fields: [] }, reason)).toBe("Alasan Penyesuaian: Selisih ongkir contoh");
    expect(noteLineOf(plain, reason)).toBe("Alasan Penyesuaian: Selisih ongkir contoh");
    expect(noteLineOf(labelled, reason)).toBe("No. Resi: SPXID000000000012");
    expect(noteLineOf(plain, undefined)).toBe("Catatan contoh dari Shopee");
  });
});

describe("isNotSignedIn — failed_precondition naming the sign-in, never Seller Centre refusing the read", () => {
  it("tells the two failed_preconditions apart by their words", () => {
    expect(isNotSignedIn(new ConnectError(`${NOT_SIGNED_IN} (the shop does not read (2 not login))`, Code.FailedPrecondition))).toBe(true);
    expect(isNotSignedIn(new ConnectError("Seller Centre does not give the wallet transactions (90001 x)", Code.FailedPrecondition))).toBe(false);
    expect(isNotSignedIn(new ConnectError(NOT_SIGNED_IN, Code.Unavailable))).toBe(false);
    expect(isNotSignedIn(new Error("boom"))).toBe(false);
  });
});

describe("settlementListStateOf — the pages' reads on screen", () => {
  it("is loading before the first page lands", () => {
    expect(settlementListStateOf([read()])).toEqual({ kind: "loading" });
    expect(settlementListStateOf([])).toEqual({ kind: "loading" });
  });

  it("says not signed in, or failed (Seller Centre refusing too), when the first page fails", () => {
    expect(settlementListStateOf([read({ error: new ConnectError(`${NOT_SIGNED_IN} (x)`, Code.FailedPrecondition), isPending: false })])).toEqual({
      kind: "not-signed-in",
    });
    expect(
      settlementListStateOf([read({ error: new ConnectError("Seller Centre does not give the wallet transactions (9 x)", Code.FailedPrecondition) })]),
    ).toEqual({ kind: "failed" });
    expect(settlementListStateOf([read({ error: new ConnectError("late", Code.DeadlineExceeded) })])).toEqual({ kind: "failed" });
  });

  it("lists the first page, with its cursor as the next page — none at the end", () => {
    expect(settlementListStateOf([done(answer(["T1", "T2"], "cur-2"))])).toEqual({
      kind: "listed",
      rows: [expect.objectContaining({ transactionId: "T1" }), expect.objectContaining({ transactionId: "T2" })],
      next: "cur-2",
      loadingMore: false,
      moreFailed: false,
      refreshing: false,
    });
    expect(settlementListStateOf([done(answer([]))])).toMatchObject({ kind: "listed", rows: [], next: undefined });
  });

  it("keeps a page with no row of the direction asked AND a next cursor — more to look through", () => {
    expect(settlementListStateOf([done(answer([], "cur-2"))])).toMatchObject({ kind: "listed", rows: [], next: "cur-2" });
  });

  it("adds each later page's rows under the first, in order — the next cursor the LAST page's", () => {
    const state = settlementListStateOf([done(answer(["T1"], "cur-2")), done(answer(["T2", "T3"], "cur-3")), done(answer(["T4"]))]);

    expect(state.kind === "listed" && state.rows.map((r) => r.transactionId)).toEqual(["T1", "T2", "T3", "T4"]);
    expect(state.kind === "listed" && state.next).toBeUndefined();
    expect(settlementListStateOf([done(answer(["T1"], "cur-2")), done(answer(["T2"], "cur-3"))])).toMatchObject({ next: "cur-3" });
  });

  it("while a later page reads: the rows so far, loading more, no next cursor yet", () => {
    expect(settlementListStateOf([done(answer(["T1"], "cur-2")), read({ isFetching: true })])).toMatchObject({
      kind: "listed",
      rows: [expect.objectContaining({ transactionId: "T1" })],
      next: undefined,
      loadingMore: true,
      moreFailed: false,
    });
  });

  it("a later page that failed: the rows so far, more failed — the first page's state untouched", () => {
    expect(settlementListStateOf([done(answer(["T1"], "cur-2")), read({ error: new Error("x"), isPending: false })])).toMatchObject({
      kind: "listed",
      next: undefined,
      loadingMore: false,
      moreFailed: true,
    });
  });

  it("the last list's rows kept while another direction or period reads: refreshing, and NO Muat Lagi from its cursor", () => {
    expect(settlementListStateOf([done(answer(["OLD1"], "cur-old"), { isPlaceholderData: true, isFetching: true })])).toMatchObject({
      kind: "listed",
      rows: [expect.objectContaining({ transactionId: "OLD1" })],
      next: undefined,
      refreshing: true,
    });
  });

  it("is refreshing while a page already drawn reads again (the tab picked again)", () => {
    expect(settlementListStateOf([done(answer(["T1"], "cur-2"), { isFetching: true })])).toMatchObject({ refreshing: true, next: "cur-2" });
    expect(settlementListStateOf([done(answer(["T1"], "cur-2")), done(answer(["T2"]), { isFetching: true })])).toMatchObject({ refreshing: true });
  });
});
