import { afterEach, describe, expect, it, vi } from "vitest";

import { STATEMENT_DETAIL, STATEMENT_LIST, readTiktokStatementPage } from "./settlementReader";
import type { TiktokStatementListAsk, TiktokStatementRun } from "./settlementReader";
import { readTiktokShopPage } from "./shopReader";

// The Transaksi page's reader runs inside a TikTok Shop Seller Center tab; here it runs in Node over a fake page —
// `document.cookie` and `fetch` stubbed, Seller Center answering in step 5's probe shapes (2026-12-11) with MADE-UP rows.
// Its sign-in check is the shop reader's, written out again: both run on the same signed-out pages here. The function
// Chrome sends is SERIALISED: the last tests run it rebuilt from its own text (`new Function`), which fails on any
// import or closure.

const OPEN_ID = "7000000000000000001";
const COOKIE = `lang=id; oec_seller_id_unified_seller_env=${OPEN_ID}`;
const QUICK = { waitMs: 200, everyMs: 5 };
const SELLERS = "/api/v1/seller/workbench/get_all_sellers";

/** 00:00 WIB of 1 Dec 2026 and 23:59:59.999 WIB of 3 Dec 2026, in milliseconds. */
const LOWER = Date.UTC(2026, 10, 30, 17, 0, 0, 0);
const UPPER = Date.UTC(2026, 11, 3, 16, 59, 59, 999);

const SETTLED_ASK: TiktokStatementListAsk = { settlementStatus: 2, from: 20, size: 20, timeKey: "settlement_time", lowerMs: LOWER, upperMs: UPPER };
const listRun = (ask: TiktokStatementListAsk = SETTLED_ASK): TiktokStatementRun => ({ ...QUICK, ask: { list: ask } });
const detailRun = (ids: string[]): TiktokStatementRun => ({ ...QUICK, ask: { detail: { ids } } });

const idr = (amount: string) => ({ amount, currency: "IDR", symbol: "Rp", format_with_symbol: "Rp…", format_without_symbol: "…" });

/** One made-up row as Seller Center gives it — with more keys than the reader hands back (as the real one). */
function realRecord(id: string) {
  return {
    statement_detail_id: id,
    reference_id: "580000000000000001",
    trade_order_id: "580000000000000001",
    trade_type: 1,
    placed_time: "1764640800000",
    settlement_time: "1764727200000",
    estimate_settle_time: "1764727200000",
    estimate_settle_time_not_delivery: { starling_key: "x" },
    delivery_time: "1764684000000",
    settlement_amount: idr("85000"),
    earning_amount: idr("100000"),
    fees: idr("-15000"),
    shipping_amount: idr("0"),
    settlement_status: 2,
    statement_id: "7300000000000000001",
    bill_period: "1764633600000",
    platform_name: "TikTok Shop",
    payment_id: "1",
    payment_status: 1,
    statement_version: 0,
  };
}

/** What the reader hands back of `realRecord` — the mapping's keys only. */
function picked(id: string) {
  return {
    statement_detail_id: id,
    reference_id: "580000000000000001",
    trade_order_id: "580000000000000001",
    trade_type: 1,
    settlement_status: 2,
    placed_time: "1764640800000",
    settlement_time: "1764727200000",
    estimate_settle_time: "1764727200000",
    to_settle_reason: undefined,
    settlement_amount: { amount: "85000" },
    earning_amount: { amount: "100000" },
    fees: { amount: "-15000" },
    other_fee: undefined,
  };
}

/** A made-up detail answer: the row plus its in / out lines. */
function realDetail(outLines: { type: string; amount: string }[]) {
  return {
    code: 0,
    message: "success",
    data: {
      order_record: {
        ...realRecord("7400000000000000001"),
        in_come: { fee_list: [{ type: "subtotal_after_discount", starling: { starling_key: "k", starling_text: "t" }, amount: idr("100000"), sub_fees: [] }], amount: idr("100000") },
        out_come: {
          fee_list: outLines.map((line) => ({ type: line.type, starling: { starling_key: "k", starling_text: "t" }, amount: idr(line.amount), fee_id: 1 })),
          amount: idr("-15000"),
        },
      },
    },
  };
}

type Answer = { status?: number; body: string };
const json = (value: unknown): Answer => ({ body: JSON.stringify(value) });
const signedIn: Answer = json({ code: 0, message: "success", data: { sellers_data: {} } });

/** A fake page: its cookie, and Seller Center's answers by path (the query string aside) — or `throws` by path. */
function page(cookie: string, answers: Record<string, Answer | ((url: string) => Answer)>, throws: string[] = []) {
  const doc = { cookie };
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const path = url.split("?")[0]!;

    if (throws.includes(path)) {
      throw new TypeError("Failed to fetch");
    }

    const found = answers[path];
    const answer = typeof found === "function" ? found(url) : (found ?? { status: 404, body: "<html>not found</html>" });

    return { status: answer.status ?? 200, text: async () => answer.body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

/** The query a call sent, as ordered pairs. */
const queryOf = (url: string) => [...new URL(url, "https://seller-id.tokopedia.com").searchParams.entries()];

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readTiktokStatementPage — a page of the Transaksi list, read from inside a Seller Center page", () => {
  it("checks the session, then GETs order/list with the page's own params, the tab and the period in MILLISECONDS", async () => {
    const { fetch } = page(COOKIE, {
      [SELLERS]: signedIn,
      [STATEMENT_LIST]: json({ code: 0, data: { order_records: [realRecord("7400000000000000001")], total_record: 86, search_next_has_more: true } }),
    });

    const answer = await readTiktokStatementPage(listRun());

    expect(answer).toEqual({ signedIn: true, given: true, records: [picked("7400000000000000001")], total: 86, hasMore: true });
    expect(fetch.mock.calls.map((call) => call[0].split("?")[0])).toEqual([SELLERS, STATEMENT_LIST]);
    expect(fetch.mock.calls[0]![1]).toMatchObject({ method: "POST", credentials: "include", body: "{}" });

    const [url, init] = fetch.mock.calls[1]!;
    expect(init).toMatchObject({ credentials: "include" });
    expect(init?.method).toBeUndefined();
    expect(queryOf(url)).toEqual([
      ["pagination_type", "1"],
      ["from", "20"],
      ["size", "20"],
      ["terminal_type", "1"],
      ["page_type", "6"],
      ["settlement_status", "2"],
      ["need_total_amount", "false"],
      ["no_need_sku_record", "true"],
      ["statement_version", "0"],
      ["settlement_time_lower", String(LOWER)],
      ["settlement_time_upper", String(UPPER)],
    ]);
  });

  it("asks Untuk Dibayar (settlement_status 1) by the order's time — place_time_lower/upper", async () => {
    const { fetch } = page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_LIST]: json({ code: 0, data: { order_records: [], total_record: 0, search_next_has_more: false } }) });

    await readTiktokStatementPage(listRun({ settlementStatus: 1, from: 0, size: 20, timeKey: "place_time", lowerMs: LOWER, upperMs: UPPER }));

    const query = Object.fromEntries(queryOf(fetch.mock.calls[1]![0]));
    expect(query).toMatchObject({ settlement_status: "1", from: "0", place_time_lower: String(LOWER), place_time_upper: String(UPPER) });
    expect(query).not.toHaveProperty("settlement_time_lower");
  });

  it("hands back an adjustment's kind and words — and no sku, buyer or shipping", async () => {
    page(COOKIE, {
      [SELLERS]: signedIn,
      [STATEMENT_LIST]: json({
        code: 0,
        data: {
          order_records: [
            {
              ...realRecord("7400000000000000002"),
              trade_type: 2,
              sku_records: [{ sku_name: "x" }],
              buyer: { name: "x" },
              other_fee: { type: 14, starling: { starling_key: "statement_detail_top_up_ads_from_settled_balance", starling_text: "Biaya iklan" }, amount: idr("-25000") },
            },
          ],
          total_record: 1,
          search_next_has_more: false,
        },
      }),
    });

    const answer = await readTiktokStatementPage(listRun());
    const record = answer.signedIn && answer.given && "records" in answer ? answer.records[0] : undefined;

    expect(record?.other_fee).toEqual({ type: 14, starling: { starling_text: "Biaya iklan" } });
    expect(Object.keys(record ?? {}).sort()).toEqual(Object.keys(picked("x")).sort());
  });

  it("passes odd shapes through for the mapping to judge — no list where one is expected reads as none", async () => {
    page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_LIST]: json({ code: 0, data: { order_records: "nope" } }) });

    expect(await readTiktokStatementPage(listRun())).toEqual({ signedIn: true, given: true, records: [], total: undefined, hasMore: undefined });
  });

  it("reads Seller Center refusing the list (a code other than 0) and an answer that is not JSON as not given", async () => {
    page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_LIST]: json({ code: 98001001, message: "param error" }) });
    expect(await readTiktokStatementPage(listRun())).toEqual({ signedIn: true, given: false, code: 98001001, message: "param error" });

    page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_LIST]: { status: 502, body: "<html>bad gateway</html>" } });
    expect(await readTiktokStatementPage(listRun())).toEqual({ signedIn: true, given: false, code: -1, message: "HTTP 502: <html>bad gateway</html>" });
  });

  it("is not signed in when get_all_sellers refuses — and reads nothing — on the same pages as the shop reader", async () => {
    const pages: [string, Answer][] = [
      [COOKIE, json({ code: 10000, message: "login expired", data: null })],
      ["", { status: 302, body: "<html>login</html>" }],
    ];

    for (const [cookie, sellers] of pages) {
      for (const run of [listRun(), detailRun(["7400000000000000001"])]) {
        const { fetch } = page(cookie, { [SELLERS]: sellers });

        const statement = await readTiktokStatementPage(run);
        const shop = await readTiktokShopPage(QUICK);

        expect(statement.signedIn).toBe(false);
        expect(shop.signedIn).toBe(false);
        expect(!statement.signedIn && statement.reason).toBe(!shop.signedIn && shop.reason);
        expect(fetch.mock.calls.map((call) => call[0].split("?")[0]).filter((path) => path !== SELLERS)).toEqual([]);
      }
    }
  });

  it("waits for the open-shop cookie, then asks — a page still signing in sets it late", async () => {
    const { doc, fetch } = page("lang=id", { [SELLERS]: signedIn, [STATEMENT_LIST]: json({ code: 0, data: { order_records: [], total_record: 0 } }) });
    setTimeout(() => {
      doc.cookie = COOKIE;
    }, 20);

    const answer = await readTiktokStatementPage({ waitMs: 2000, everyMs: 5, ask: { list: SETTLED_ASK } });

    expect(answer).toMatchObject({ signedIn: true, given: true, records: [] });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("lets a fetch that throws fail the read — the route reports it", async () => {
    page(COOKIE, { [SELLERS]: signedIn }, [STATEMENT_LIST]);

    await expect(readTiktokStatementPage(listRun())).rejects.toThrow("Failed to fetch");
  });
});

describe("readTiktokStatementPage — each row's detail", () => {
  it("GETs transaction/detail once per id, in order, with the page's own params — and hands back only the out lines' type and amount", async () => {
    const { fetch } = page(COOKIE, {
      [SELLERS]: signedIn,
      [STATEMENT_DETAIL]: (url) =>
        new URL(url, "https://x").searchParams.get("statement_detail_id") === "7400000000000000001"
          ? json(realDetail([{ type: "platform_commission", amount: "-3000" }, { type: "affiliate_commission", amount: "-1000" }, { type: "affiliate_shop_ads_commission", amount: "-500" }]))
          : json(realDetail([{ type: "platform_commission", amount: "-3000" }])),
    });

    const answer = await readTiktokStatementPage(detailRun(["7400000000000000001", "7400000000000000002"]));

    expect(answer).toEqual({
      signedIn: true,
      given: true,
      details: [
        {
          id: "7400000000000000001",
          lines: [
            { type: "platform_commission", amount: "-3000" },
            { type: "affiliate_commission", amount: "-1000" },
            { type: "affiliate_shop_ads_commission", amount: "-500" },
          ],
        },
        { id: "7400000000000000002", lines: [{ type: "platform_commission", amount: "-3000" }] },
      ],
    });
    expect(fetch.mock.calls.slice(1).map((call) => queryOf(call[0]))).toEqual(
      ["7400000000000000001", "7400000000000000002"].map((id) => [
        ["terminal_type", "1"],
        ["page_type", "8"],
        ["statement_detail_id", id],
        ["statement_version", "0"],
      ]),
    );
  });

  it("stops at the first detail Seller Center refuses, with its code — or one that is not JSON", async () => {
    const { fetch } = page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_DETAIL]: json({ code: 98001008, message: "record not found" }) });

    expect(await readTiktokStatementPage(detailRun(["1", "2"]))).toEqual({ signedIn: true, given: false, code: 98001008, message: "record not found" });
    expect(fetch).toHaveBeenCalledTimes(2);

    page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_DETAIL]: { status: 500, body: "oops" } });
    expect(await readTiktokStatementPage(detailRun(["1"]))).toEqual({ signedIn: true, given: false, code: -1, message: "HTTP 500: oops" });
  });

  it("reads a detail with no out lines as none", async () => {
    page(COOKIE, { [SELLERS]: signedIn, [STATEMENT_DETAIL]: json({ code: 0, data: { order_record: {} } }) });

    expect(await readTiktokStatementPage(detailRun(["1"]))).toEqual({ signedIn: true, given: true, details: [{ id: "1", lines: [] }] });
  });
});

describe("readTiktokStatementPage as Chrome sends it — serialised, run alone", () => {
  const alone = () => new Function(`return (${readTiktokStatementPage.toString()});`)() as typeof readTiktokStatementPage;

  it("reads the list and a detail with no import or closure", async () => {
    page(COOKIE, {
      [SELLERS]: signedIn,
      [STATEMENT_LIST]: json({ code: 0, data: { order_records: [realRecord("7400000000000000001")], total_record: 1, search_next_has_more: false } }),
      [STATEMENT_DETAIL]: json(realDetail([{ type: "affiliate_commission", amount: "-1000" }])),
    });

    expect(await alone()(listRun())).toEqual({ signedIn: true, given: true, records: [picked("7400000000000000001")], total: 1, hasMore: false });
    expect(await alone()(detailRun(["7400000000000000001"]))).toEqual({
      signedIn: true,
      given: true,
      details: [{ id: "7400000000000000001", lines: [{ type: "affiliate_commission", amount: "-1000" }] }],
    });
  });

  it("is not signed in, alone too", async () => {
    page(COOKIE, { [SELLERS]: json({ code: 10000, message: "login expired" }) });

    expect(await alone()(listRun())).toEqual({ signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" });
  });
});
