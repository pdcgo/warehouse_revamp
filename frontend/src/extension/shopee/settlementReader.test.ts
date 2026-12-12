import { afterEach, describe, expect, it, vi } from "vitest";

import { readShopeeOrderPage } from "./pageReader";
import { WALLET_TRANSACTIONS_PATH, WALLET_TRANSACTION_TYPES, readShopeeWalletPage } from "./settlementReader";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "./settlementReader";
import { WALLET_TITLE_KEYS } from "./walletLabels";

// The wallet reader runs inside a Seller Centre tab; here it runs in Node over a fake page — `document.cookie`,
// `location` and `fetch` stubbed, Seller Centre's `get_wallet_transactions` answered with MADE-UP transactions in the
// real answer's shape (penyelesaian-lists-shopees-income — the wallet page). Made-up values only — this repo is public.

const WALLET_PAGE = { href: "https://seller.shopee.co.id/portal/finance/wallet/shopeepay", host: "seller.shopee.co.id", pathname: "/portal/finance/wallet/shopeepay" };
/** 1 Dec 2026 00:00 WIB to 3 Dec 2026 23:59:59 WIB. */
const RUN: ShopeeWalletPageRun = {
  beginTime: 1_764_522_000,
  endTime: 1_764_781_199,
  types: WALLET_TRANSACTION_TYPES,
  limit: 20,
  waitMs: 200,
  everyMs: 5,
};

const SHOP_INFO = "/api/selleraccount/shop_info/";
const CURSOR_2 = "cur-wallet-page-2-000000000000000000000000000000";

/** A made-up transaction as get_wallet_transactions lists it — more keys than the reader hands back, as the real one. */
function transaction(n: number, moneyFlow = 2) {
  return {
    transaction_id: `77000000000000${String(n).padStart(5, "0")}`,
    transaction_type: moneyFlow === 2 ? 101 : 4000,
    status: 3,
    money_flow: moneyFlow,
    amount: 125_000 + n,
    create_time: 1_764_700_000 - n,
    comment: "",
    reason: "",
    txn_title: "",
    order_id: 900000100 + n,
    order_sn: `261201SWXW${String(n).padStart(4, "0")}`,
    user_id: 5,
    user_name: `pembeli.${n}`,
    product_name: "Kaos Polos Katun",
    item_length: 2,
    refund_sn: "",
    old_available: 0,
    new_available: 0,
    target_shop_name: null,
    wallet_type: null,
  };
}

interface Stub {
  status?: number;
  body: string | ((request: Record<string, unknown>) => string);
}

/** Seller Centre's wallet read, as the real one pages: page 1 (no cursor) answers 2 transactions and has_more; ONLY the
 *  body's top-level `cursor` turns the page (a `pagination.cursor` answers page 1 again — as the real one). */
function walletAnswer(request: Record<string, unknown>): string {
  return request.cursor === CURSOR_2
    ? JSON.stringify({ error: 0, error_msg: "", data: { transactions: [transaction(3, 3)], next_cursor: "", pagination: { has_more: false } } })
    : JSON.stringify({
        error: 0,
        error_msg: "",
        data: { transactions: [transaction(1), transaction(2)], next_cursor: CURSOR_2, prev_cursor: "", pagination: { cursor: "", limit: 20, has_more: true } },
      });
}

/** A fake page: its cookie, its address, and Seller Centre's answer per API path. */
function page(cookie: string, location: Partial<Location>, answers: Record<string, Stub> = {}) {
  const doc = { cookie };
  const byPath: Record<string, Stub> = {
    [SHOP_INFO]: { body: '{"code":0,"data":{}}' },
    [WALLET_TRANSACTIONS_PATH]: { body: walletAnswer },
    ...answers,
  };
  const fetch = vi.fn(async (url: string, init?: RequestInit) => {
    const answer = byPath[url.split("?")[0]!] ?? { status: 404, body: "<html>no such stub</html>" };
    const body = typeof answer.body === "function" ? answer.body(JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>) : answer.body;

    return { status: answer.status ?? 200, text: async () => body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", location);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

/** The JSON each wallet POST carried, in order. */
const posted = (fetch: ReturnType<typeof page>["fetch"]) =>
  fetch.mock.calls
    .filter((call) => call[0].startsWith(`${WALLET_TRANSACTIONS_PATH}?`))
    .map((call) => JSON.parse(String(call[1]?.body)) as Record<string, unknown>);

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("readShopeeWalletPage — Seller Centre's wallet read from inside the page, as San Remote reads it", () => {
  it("checks the session, then POSTs get_wallet_transactions — the page's cookies, SPC_CDS in every query", async () => {
    const { fetch } = page("language=id; SPC_CDS=abc-123; SPC_EC=x", WALLET_PAGE);

    const answer = await readShopeeWalletPage(RUN);

    expect(answer.signedIn && answer.given).toBe(true);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      "/api/selleraccount/shop_info/?SPC_CDS=abc-123&SPC_CDS_VER=2",
      "/api/v4/seller/local_wallet/get_wallet_transactions?SPC_CDS=abc-123&SPC_CDS_VER=2",
    ]);
    expect(fetch.mock.calls[1]![1]).toMatchObject({
      method: "POST",
      credentials: "include",
      headers: { accept: "application/json", "content-type": "application/json" },
    });
  });

  it("asks the first page as the wallet page does — its 50 types, the time, 20 a page, no cursor", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE);

    await readShopeeWalletPage(RUN);

    expect(posted(fetch)).toEqual([
      { wallet_provider: 0, begin_time: 1_764_522_000, end_time: 1_764_781_199, transaction_types: [...WALLET_TRANSACTION_TYPES], limit: 20 },
    ]);
    expect(posted(fetch)[0]!.transaction_types).toHaveLength(50);
    expect(posted(fetch)[0]).not.toHaveProperty("cursor");
  });

  it("sends the page's own 50 types, as its default request does", () => {
    expect(WALLET_TRANSACTION_TYPES).toEqual([
      101, 102, 402, 401, 404, 405, 460, 406, 407, 408, 412, 415, 416, 417, 411, 461, 413, 414, 418, 419, 464, 462, 463, 465,
      468, 469, 471, 472, 473, 477, 474, 478, 479, 483, 484, 502, 501, 503, 450, 301, 504, 505, 302, 451, 203, 201, 4001,
      4000, 801, 802,
    ]);
    expect(new Set(WALLET_TRANSACTION_TYPES).size).toBe(50);
  });

  it("asks a later page with the cursor at the body's TOP level — never inside a pagination — and reads page 2", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE);

    const second = await readShopeeWalletPage({ ...RUN, cursor: CURSOR_2 });

    expect(posted(fetch)[0]).toEqual({
      wallet_provider: 0,
      begin_time: 1_764_522_000,
      end_time: 1_764_781_199,
      transaction_types: [...WALLET_TRANSACTION_TYPES],
      limit: 20,
      cursor: CURSOR_2,
    });
    expect(posted(fetch)[0]).not.toHaveProperty("pagination");
    expect(second.signedIn && second.given && second.transactions.map((t) => t.transaction_id)).toEqual(["7700000000000000003"]);
    expect(second.signedIn && second.given && second.hasMore).toBe(false);
  });

  it("hands back only the fields the mapping reads, raw, with next_cursor and has_more — no balance, no extras", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE);

    const first = await readShopeeWalletPage(RUN);

    expect(first).toEqual({
      signedIn: true,
      given: true,
      nextCursor: CURSOR_2,
      hasMore: true,
      transactions: [1, 2].map((n) => ({
        transaction_id: `770000000000000000${n}`,
        transaction_type: 101,
        money_flow: 2,
        amount: 125_000 + n,
        create_time: 1_764_700_000 - n,
        comment: "",
        order_id: 900000100 + n,
        order_sn: `261201SWXW000${n}`,
        user_name: `pembeli.${n}`,
        product_name: "Kaos Polos Katun",
        item_length: 2,
        txn_title: "",
        reason: "",
        status: 3,
      })),
    } satisfies ShopeeWalletPageAnswer);
    expect(JSON.stringify(first)).not.toContain("new_available");
    expect(first.signedIn && first.given && first.transactions[0]).not.toHaveProperty("shopee_title");
  });

  it("hands back what is there when Seller Centre's data lacks keys or is not an object", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: { body: '{"error":0,"data":{"transactions":[null,"x"]}}' } });

    const answer = await readShopeeWalletPage(RUN);

    expect(answer.signedIn && answer.given && answer.nextCursor).toBeUndefined();
    expect(answer.signedIn && answer.given && answer.hasMore).toBeUndefined();
    expect(answer.signedIn && answer.given && answer.transactions[1]).toEqual({
      transaction_id: undefined,
      transaction_type: undefined,
      money_flow: undefined,
      amount: undefined,
      create_time: undefined,
      comment: undefined,
      order_id: undefined,
      order_sn: undefined,
      user_name: undefined,
      product_name: undefined,
      item_length: undefined,
      txn_title: undefined,
      reason: undefined,
      status: undefined,
    });
  });

  it("answers given: false with Seller Centre's error and error_msg when the read does not answer error 0", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: { body: '{"error":90001,"error_msg":"wallet busy","data":null}' } });

    expect(await readShopeeWalletPage(RUN)).toEqual({ signedIn: true, given: false, code: 90001, message: "wallet busy" });
  });

  it("answers given: false when the answer carries no error at all, or is not JSON — its status and start as the message", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: { body: '{"data":{"transactions":[]}}' } });
    expect(await readShopeeWalletPage(RUN)).toEqual({ signedIn: true, given: false, code: -1, message: "" });

    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: { status: 502, body: "<html>Bad Gateway</html>" } });
    expect(await readShopeeWalletPage(RUN)).toEqual({ signedIn: true, given: false, code: -1, message: "HTTP 502: <html>Bad Gateway</html>" });
  });

  it("waits for SPC_CDS with timers (a background tab gets no animation frames), then sends it", async () => {
    // The wait runs on a fake clock stepped by hand: on real time, a loaded machine that stalls the event loop past
    // RUN.waitMs ends the reader's wait before the page's cookie timer runs, and the read goes out without SPC_CDS.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { doc, fetch } = page("", WALLET_PAGE);
    vi.stubGlobal("requestAnimationFrame", () => {
      throw new Error("a background tab gets no animation frames");
    });
    setTimeout(() => (doc.cookie = "SPC_CDS=late-1"), 20);

    const reading = readShopeeWalletPage(RUN);

    await vi.advanceTimersByTimeAsync(15);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5 + RUN.everyMs);
    await reading;

    expect(fetch).toHaveBeenCalledWith(`${WALLET_TRANSACTIONS_PATH}?SPC_CDS=late-1&SPC_CDS_VER=2`, expect.anything());
  });

  it("still runs SERIALISED ALONE, as chrome.scripting.executeScript sends it — no import, no closure", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE);
    const alone = new Function(`return (${readShopeeWalletPage.toString()});`)() as typeof readShopeeWalletPage;

    const answer = await alone(RUN);

    expect(answer.signedIn && answer.given && answer.transactions).toHaveLength(2);
  });
});

// ── Shopee's own title — `txn_title`, looked up in the catalogue files the tab has loaded ────────────────────────────

// MADE-UP catalogue files on a made-up host (no address is named by the reader: it takes the tab's resource entries).
const COL_1 = "https://catalogue.example.test/tsp/id.col1.json";
const COL_7 = "https://catalogue.example.test/tsp/id.col7.json";
const EN_COL = "https://catalogue.example.test/tsp/en.col1.json";
const SCRIPT = "https://catalogue.example.test/tsp/app.js";

/** The tab's loaded resources, as `performance.getEntriesByType("resource")` lists them. */
function loaded(...names: string[]) {
  vi.stubGlobal("performance", { getEntriesByType: (type: string) => (type === "resource" ? names.map((name) => ({ name })) : []) });
}

/** One wallet page whose transactions carry a `txn_title` (and a `reason`), type 478 unless given. */
function titled(...rows: { n: number; key: string; reason?: string; type?: number }[]): Stub {
  const transactions = rows.map((r) => ({ ...transaction(r.n), transaction_type: r.type ?? 478, txn_title: r.key, reason: r.reason ?? "" }));

  return { body: JSON.stringify({ error: 0, error_msg: "", data: { transactions, next_cursor: "", pagination: { has_more: false } } }) };
}

/** A catalogue file's answer. */
const catalogue = (entries: Record<string, unknown>): Stub => ({ body: JSON.stringify(entries) });

/** The catalogue files fetched, in order. */
const fetchedFiles = (fetch: ReturnType<typeof page>["fetch"]) => fetch.mock.calls.map((call) => call[0]).filter((url) => url.includes(".col"));

/** The answer's `shopee_title` per transaction (`-` where it has none). */
const titlesOf = (answer: ShopeeWalletPageAnswer) =>
  answer.signedIn && answer.given ? answer.transactions.map((t) => ("shopee_title" in t ? t.shopee_title : "-")) : [];

const KNOWN: ShopeeWalletPageRun = { ...RUN, knownTitleKeys: WALLET_TITLE_KEYS };

describe("Shopee's own title — a txn_title looked up in the catalogue files the tab has loaded", () => {
  it("hands back txn_title and reason as Shopee gives them, raw", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: " ps_wallet_adjustment ", reason: " Selisih ongkir contoh " }) });
    loaded();

    const answer = await readShopeeWalletPage(KNOWN);

    expect(answer.signedIn && answer.given && answer.transactions[0]).toMatchObject({ txn_title: " ps_wallet_adjustment ", reason: " Selisih ongkir contoh " });
  });

  it("finds an unknown key in the tab's Indonesian files — the first file holding it wins; each file fetched once", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }, { n: 2, key: " swx_contoh_judul_b " }, { n: 3, key: "swx_contoh_judul_a" }),
      [COL_1]: catalogue({ swx_contoh_judul_a: "Judul Contoh A untuk {order_sn}", swx_lain: "Lain" }),
      [COL_7]: catalogue({ swx_contoh_judul_a: "Judul dari file kedua", swx_contoh_judul_b: "Judul Contoh B" }),
      [EN_COL]: catalogue({ swx_contoh_judul_b: "Example title B" }),
    });
    loaded(SCRIPT, EN_COL, COL_1, `${COL_7}?v=3`, COL_1);

    const answer = await readShopeeWalletPage(KNOWN);

    expect(titlesOf(answer)).toEqual(["Judul Contoh A untuk {order_sn}", "Judul Contoh B", "Judul Contoh A untuk {order_sn}"]);
    expect(fetchedFiles(fetch)).toEqual([COL_1, `${COL_7}?v=3`]);
    expect(fetch).toHaveBeenCalledWith(COL_1, { credentials: "omit", cache: "force-cache" });
  });

  it("stops once every key is found — a later file is not fetched", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }),
      [COL_1]: catalogue({ swx_contoh_judul_a: "Judul Contoh A" }),
      [COL_7]: catalogue({ swx_contoh_judul_a: "Judul dari file kedua" }),
    });
    loaded(COL_1, COL_7);

    expect(titlesOf(await readShopeeWalletPage(KNOWN))).toEqual(["Judul Contoh A"]);
    expect(fetchedFiles(fetch)).toEqual([COL_1]);
  });

  it("never looks up a key walletLabels.ts names, nor a blank one — no file fetched, no title", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "ps_wallet_adjustment", type: 401 }, { n: 2, key: "" }, { n: 3, key: "   " }),
      [COL_1]: catalogue({ ps_wallet_adjustment: "Kata dari katalog" }),
    });
    loaded(COL_1);

    expect(titlesOf(await readShopeeWalletPage(KNOWN))).toEqual(["-", "-", "-"]);
    expect(fetchedFiles(fetch)).toEqual([]);
  });

  it("gives no title for a key in no file, or whose words are blank or not text", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_tidak_ada" }, { n: 2, key: "swx_kosong" }, { n: 3, key: "swx_angka" }, { n: 4, key: "toString" }),
      [COL_1]: catalogue({ swx_kosong: "  ", swx_angka: 5 }),
    });
    loaded(COL_1);

    expect(titlesOf(await readShopeeWalletPage(KNOWN))).toEqual(["-", "-", "-", "-"]);
  });

  it("gives no title when the tab has loaded no catalogue file — and fetches nothing more", async () => {
    const { fetch } = page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }) });
    loaded(SCRIPT, EN_COL);

    const answer = await readShopeeWalletPage(KNOWN);

    expect(answer.signedIn && answer.given).toBe(true);
    expect(titlesOf(answer)).toEqual(["-"]);
    expect(fetchedFiles(fetch)).toEqual([]);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("skips a file whose fetch throws, answers 404 or is not JSON — the read still answers, the next file still gives", async () => {
    const BROKEN = "https://catalogue.example.test/tsp/id.col2.json";
    const MISSING = "https://catalogue.example.test/tsp/id.col3.json";
    const HTML = "https://catalogue.example.test/tsp/id.col4.json";
    page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }, { n: 2, key: "swx_tidak_ada" }),
      [BROKEN]: {
        body: () => {
          throw new TypeError("Failed to fetch");
        },
      },
      [MISSING]: { status: 404, body: '{"swx_contoh_judul_a":"dari halaman 404"}' },
      [HTML]: { body: "<html>Bad Gateway</html>" },
      [COL_1]: catalogue({ swx_contoh_judul_a: "Judul Contoh A" }),
    });
    loaded(BROKEN, MISSING, HTML, COL_1);

    const answer = await readShopeeWalletPage(KNOWN);

    expect(answer.signedIn && answer.given && answer.transactions).toHaveLength(2);
    expect(titlesOf(answer)).toEqual(["Judul Contoh A", "-"]);
  });

  it("answers without a title when the tab's resource entries cannot be read", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, { [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }) });
    vi.stubGlobal("performance", {
      getEntriesByType: () => {
        throw new Error("no entries here");
      },
    });

    const answer = await readShopeeWalletPage(KNOWN);

    expect(answer.signedIn && answer.given && answer.transactions).toHaveLength(1);
    expect(titlesOf(answer)).toEqual(["-"]);
  });

  it("looks every key up when the run names no known keys", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "ps_wallet_adjustment" }),
      [COL_1]: catalogue({ ps_wallet_adjustment: "Kata dari katalog" }),
    });
    loaded(COL_1);

    expect(titlesOf(await readShopeeWalletPage(RUN))).toEqual(["Kata dari katalog"]);
  });

  it("still looks up SERIALISED ALONE — no import, no closure", async () => {
    page("SPC_CDS=abc-123", WALLET_PAGE, {
      [WALLET_TRANSACTIONS_PATH]: titled({ n: 1, key: "swx_contoh_judul_a" }),
      [COL_1]: catalogue({ swx_contoh_judul_a: "Judul Contoh A" }),
    });
    loaded(COL_1);
    const alone = new Function(`return (${readShopeeWalletPage.toString()});`)() as typeof readShopeeWalletPage;

    expect(titlesOf(await alone(KNOWN))).toEqual(["Judul Contoh A"]);
  });
});

// The wallet reader's sign-in check and `api()` are the order reader's, written out again (a serialised function
// carries its own helpers): both must read the same pages the same way.
describe("its sign-in check is the order reader's", () => {
  const SIGNED_OUT: [string, string, Partial<Location>, Record<string, Stub>][] = [
    ["Seller Centre's login page", "", { href: "https://seller.shopee.co.id/account/signin?next=x", host: "seller.shopee.co.id", pathname: "/account/signin" }, {}],
    ["Shopee's accounts host", "", { href: "https://accounts.shopee.co.id/seller/login", host: "accounts.shopee.co.id", pathname: "/seller/login" }, {}],
    ["shop_info not answering code 0", "SPC_CDS=abc-123", WALLET_PAGE, { [SHOP_INFO]: { body: '{"code":2,"message":"not login"}' } }],
    ["shop_info not JSON", "SPC_CDS=abc-123", WALLET_PAGE, { [SHOP_INFO]: { status: 502, body: "<html>Bad Gateway</html>" } }],
  ];

  for (const [what, cookie, location, answers] of SIGNED_OUT) {
    it(`${what}: not signed in, with the order reader's reason — and no transaction asked`, async () => {
      const { fetch } = page(cookie, location, answers);
      const wallet = await readShopeeWalletPage(RUN);
      const walletCalls = posted(fetch).length;

      page(cookie, location, answers);
      const order = await readShopeeOrderPage({ orderId: "123456789", waitMs: RUN.waitMs, everyMs: RUN.everyMs });

      expect(wallet.signedIn).toBe(false);
      expect(wallet).toEqual(order);
      expect(walletCalls).toBe(0);
    });
  }
});
