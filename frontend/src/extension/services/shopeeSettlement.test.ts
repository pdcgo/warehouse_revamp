import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettlementFlow, ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { WALLET_TRANSACTIONS_PATH, WALLET_TRANSACTION_TYPES, readShopeeWalletPage } from "../shopee/settlementReader";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "../shopee/settlementReader";
import { WALLET_TITLE_KEYS } from "../shopee/walletLabels";
import { NOT_SIGNED_IN, orderReadLimits } from "./shopeeOrder";
import { settlementPage, shopeeSettlementRoutes } from "./shopeeSettlement";

// ShopeeSettlementService.ExtractSettlementList through `createRouterTransport` over the SAME routes the service
// worker serves, reading through the real `extensionTabs` (platform.ts) over a FAKE `chrome` — the tabs already open, the
// tab it opens, the page it lands on, the wallet reader's answer (penyelesaian-lists-shopees-income — the wallet page).
// Made-up values only — this repo is public.

/** Thursday 3 Dec 2026, 10:00 WIB: this month is 1–3 Dec — 00:00 WIB of 1 Dec to 23:59:59 WIB of 3 Dec. */
const NOW = new Date(Date.UTC(2026, 11, 3, 3, 0));
const DEC_1_START = Date.UTC(2026, 10, 30, 17, 0) / 1000;
const DEC_3_END = Date.UTC(2026, 11, 3, 16, 59, 59) / 1000;

const GIVEN: Extract<ShopeeWalletPageAnswer, { given: true }> = {
  signedIn: true,
  given: true,
  nextCursor: "cur-wallet-2",
  hasMore: true,
  transactions: [
    {
      transaction_id: "7700000000000000201",
      transaction_type: 101,
      money_flow: 2,
      amount: 110_000,
      create_time: 1_764_700_000,
      comment: "",
      order_id: 900000201,
      order_sn: "261201SWXW0201",
      user_name: "pembeli.contoh",
      product_name: "Kaos Polos Katun",
      item_length: 2,
    },
    { transaction_id: "7700000000000004000", transaction_type: 4000, money_flow: 3, amount: -50_000, create_time: 1_764_600_000, comment: "" },
  ],
};

type Updated = (id: number, change: { status?: string; url?: string }, tab: { id: number; url?: string; windowId: number; active: boolean }) => void;

interface OpenTab {
  id: number;
  url?: string;
  active: boolean;
}

interface FakeOptions {
  /** The tabs open before the call (their address — `undefined` for a site the extension may not read). */
  open?: OpenTab[];
  /** Where a tab the worker opens finishes loading (default: its URL); `null`: it never finishes. */
  landsAt?: (url: string) => string | undefined | null;
  /** What the wallet reader answers in a tab; `run`: the REAL serialised reader runs over a stubbed page. */
  answer?: ShopeeWalletPageAnswer | undefined | "run";
  /** How long the reader takes, ms. */
  readMs?: number;
}

/** A fake `chrome` for the service worker: windows, tabs (query, create, remove, onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const tabs = new Map<number, OpenTab>((options.open ?? []).map((tab) => [tab.id, tab]));
  let nextId = 41;
  const answer = "answer" in options ? options.answer : GIVEN;

  const chrome = {
    runtime: { id: "swx-test" },
    sidePanel: {},
    windows: { getLastFocused: vi.fn(async () => ({ id: 7 })) },
    tabs: {
      query: vi.fn(async (_info: object) => [...tabs.values()].map((tab) => ({ ...tab, windowId: 7 }))),
      create: vi.fn(async ({ url }: { url: string; active?: boolean; windowId?: number }) => {
        const id = nextId++;
        tabs.set(id, { id, url, active: false });
        const landed = options.landsAt ? options.landsAt(url) : url;

        if (landed !== null) {
          setTimeout(() => {
            for (const l of [...listeners]) l(id, { status: "complete" }, { id, url: landed, windowId: 7, active: false });
          }, 5);
        }

        return { id, windowId: 7, active: false, url };
      }),
      remove: vi.fn(async (id: number) => {
        tabs.delete(id);
      }),
      onUpdated: { addListener: (l: Updated) => listeners.add(l), removeListener: (l: Updated) => listeners.delete(l) },
    },
    scripting: {
      executeScript: vi.fn(async (injection: { target: { tabId: number }; func: unknown; args?: unknown[] }) => {
        if (options.readMs) await new Promise((r) => setTimeout(r, options.readMs));

        if (answer === "run") {
          // The function as Chrome sends it: serialised, run alone, over the page.
          const alone = new Function(`return (${String(injection.func)});`)() as typeof readShopeeWalletPage;

          return [{ frameId: 0, result: await alone(injection.args![0] as ShopeeWalletPageRun) }];
        }

        return [{ frameId: 0, result: answer }];
      }),
    },
  };

  vi.stubGlobal("chrome", chrome);

  return { chrome, tabs, listeners };
}

const client = () => createClient(ShopeeSettlementService, createRouterTransport(shopeeSettlementRoutes()));

async function errorOf(call: Promise<unknown>): Promise<ConnectError | undefined> {
  return call.then(
    () => undefined,
    (e: unknown) => ConnectError.from(e),
  );
}

/** The reader's first run. */
const runOf = (fake: ReturnType<typeof fakeChrome>) => fake.chrome.scripting.executeScript.mock.calls[0]?.[0];

const savedLimits = { ...orderReadLimits };
const SELLER_TAB: OpenTab = { id: 6, url: "https://seller.shopee.co.id/portal/finance/wallet/shopeepay", active: true };

beforeEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ExtractSettlementList — Seller Centre's wallet transactions, read in a Seller Centre tab", () => {
  it("reads in a Seller Centre tab already open — the active one, none opened or closed — and answers the page mapped", async () => {
    const fake = fakeChrome({
      open: [
        { id: 2, active: true },
        { id: 3, url: "https://seller.shopee.co.id/portal/sale/order", active: false },
        SELLER_TAB,
      ],
    });

    const res = await client().extractSettlementList({});

    expect(runOf(fake)?.target).toEqual({ tabId: 6 });
    expect(runOf(fake)?.func).toBe(readShopeeWalletPage);
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
    expect([...fake.tabs.keys()]).toEqual([2, 3, 6]);
    expect(res.nextCursor).toBe("cur-wallet-2");
    expect(res.settlements.map((s) => s.transactionId)).toEqual(["7700000000000000201", "7700000000000004000"]);
    expect(res.settlements[0]).toMatchObject({
      transactionType: 101,
      label: "Penghasilan dari Pesanan #261201SWXW0201",
      flow: SettlementFlow.IN,
      amount: 110_000,
      createdAt: 1_764_700_000n,
      orderSn: "261201SWXW0201",
      orderId: "900000201",
      buyerUsername: "pembeli.contoh",
    });
    expect(res.settlements[1]).toMatchObject({ flow: SettlementFlow.OUT, amount: 50_000 });
  });

  it("with no Seller Centre tab, opens Seller Centre's home in the background, reads it and closes it", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: "https://shopee.co.id/", active: true }] });

    const res = await client().extractSettlementList({});

    expect(res.settlements).toHaveLength(2);
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: "https://seller.shopee.co.id/", active: false, windowId: 7 });
    expect(runOf(fake)?.target).toEqual({ tabId: 41 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledTimes(1);
    expect([...fake.tabs.keys()]).toEqual([3]);
    expect(fake.listeners.size).toBe(0);
  });

  it("with no days asks this month in WIB — the page's own default — every type, 20 a page, no cursor", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    await client().extractSettlementList({});

    expect(runOf(fake)?.args).toEqual([
      {
        beginTime: DEC_1_START,
        endTime: DEC_3_END,
        types: WALLET_TRANSACTION_TYPES,
        limit: 20,
        knownTitleKeys: WALLET_TITLE_KEYS,
        waitMs: orderReadLimits.pageWaitMs,
        everyMs: orderReadLimits.pollMs,
      },
    ]);
    expect(settlementPage.limit).toBe(20);
  });

  it("asks the request's days (WIB bounds), the cursor passed on", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    await client().extractSettlementList({ startDate: "2026-11-01", endDate: "2026-11-30", cursor: "cur-wallet-2" });

    expect(runOf(fake)?.args?.[0]).toMatchObject({
      beginTime: Date.UTC(2026, 9, 31, 17, 0) / 1000,
      endTime: Date.UTC(2026, 10, 30, 16, 59, 59) / 1000,
      cursor: "cur-wallet-2",
    });
  });

  // penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*: the panel sends
  // the wallet page's own filter; the reader asks Seller Centre with exactly that.
  it("given the wallet page's own filter, asks with it VERBATIM — its time and its types — the cursor passed on", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });
    // "Transaksi Keluar" + Terapkan: 25 of the 50 types (a made-up pick), over 1–5 Dec 2026 WIB.
    const outTypes = WALLET_TRANSACTION_TYPES.filter((t) => t !== 101 && t !== 102).slice(0, 25);

    await client().extractSettlementList({ transactionTypes: outTypes, beginTime: 1_796_058_000n, endTime: 1_796_489_999n, cursor: "cur-wallet-2" });

    expect(outTypes).toHaveLength(25);
    expect(runOf(fake)?.args).toEqual([
      {
        beginTime: 1_796_058_000,
        endTime: 1_796_489_999,
        types: outTypes,
        limit: 20,
        cursor: "cur-wallet-2",
        knownTitleKeys: WALLET_TITLE_KEYS,
        waitMs: orderReadLimits.pageWaitMs,
        everyMs: orderReadLimits.pollMs,
      },
    ]);
  });

  it("the page's filter wins over the days; no types given is every type; a begin after the end is refused, no tab looked for", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    await client().extractSettlementList({ startDate: "2026-11-01", endDate: "2026-11-30", beginTime: 1_796_058_000n, endTime: 1_796_489_999n });

    expect(runOf(fake)?.args?.[0]).toMatchObject({ beginTime: 1_796_058_000, endTime: 1_796_489_999, types: WALLET_TRANSACTION_TYPES });

    const refused = fakeChrome({ open: [SELLER_TAB] });
    for (const req of [{ beginTime: 1_796_489_999n, endTime: 1_796_058_000n }, { beginTime: -1n }]) {
      expect((await errorOf(client().extractSettlementList(req)))?.code, String(req.beginTime)).toBe(Code.InvalidArgument);
    }
    expect(refused.chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it("the REAL serialised reader sends the page's types and time in Seller Centre's body as they are", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
    vi.stubGlobal("location", { href: SELLER_TAB.url, host: "seller.shopee.co.id", pathname: "/portal/finance/wallet/shopeepay" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/selleraccount/shop_info/?")) return { status: 200, text: async () => '{"code":0,"data":{}}' };
        bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);

        return { status: 200, text: async () => JSON.stringify({ error: 0, error_msg: "", data: { transactions: [], next_cursor: "", pagination: { has_more: false } } }) };
      }),
    );

    await client().extractSettlementList({ transactionTypes: [4000, 4001, 402], beginTime: 1_793_466_000n, endTime: 1_796_057_999n });

    expect(bodies).toEqual([{ wallet_provider: 0, begin_time: 1_793_466_000, end_time: 1_796_057_999, transaction_types: [4000, 4001, 402], limit: 20 }]);
  });

  it("leaves out the other direction's transactions — Keluar keeps money out only, Masuk money in only", async () => {
    fakeChrome({ open: [SELLER_TAB] });

    const outs = await client().extractSettlementList({ flow: SettlementFlow.OUT });
    const ins = await client().extractSettlementList({ flow: SettlementFlow.IN });

    expect(outs.settlements.map((s) => s.transactionId)).toEqual(["7700000000000004000"]);
    expect(ins.settlements.map((s) => s.transactionId)).toEqual(["7700000000000000201"]);
    expect(outs.nextCursor).toBe("cur-wallet-2");
  });

  it("refuses a malformed day and a first day after the last with invalid_argument — no tab looked for", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    for (const req of [{ startDate: "2026-02-30" }, { startDate: "2026-12-03", endDate: "2026-12-01" }]) {
      expect((await errorOf(client().extractSettlementList(req)))?.code, JSON.stringify(req)).toBe(Code.InvalidArgument);
    }
    expect(fake.chrome.tabs.query).not.toHaveBeenCalled();
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — with the reader's reason, leaving the person's tab open", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB], answer: { signedIn: false, reason: "the shop does not read (2 not login)" } });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the shop does not read (2 not login))`);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — when the tab it opened lands where the extension may not read", async () => {
    const fake = fakeChrome({ landsAt: () => undefined });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(true);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers failed_precondition with Shopee's error and message when Seller Centre refuses the read", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: { signedIn: true, given: false, code: 90001, message: "wallet busy" } });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe("Seller Centre does not give the wallet transactions (90001 wallet busy)");
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(false);
  });

  it("answers internal when the reader gives nothing back", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: undefined });

    expect((await errorOf(client().extractSettlementList({})))?.code).toBe(Code.Internal);
  });

  it("answers deadline_exceeded when the read outlasts the limit — the person's tab left open", async () => {
    orderReadLimits.timeoutMs = 30;
    const fake = fakeChrome({ open: [SELLER_TAB], readMs: 200 });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(err?.rawMessage).toBe("Seller Centre did not show the wallet transactions within 0.03 s");
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers canceled when the caller cancels mid-read — the tab it opened closed", async () => {
    const fake = fakeChrome({ readMs: 300 });
    const abort = new AbortController();
    const call = errorOf(client().extractSettlementList({}, { signal: abort.signal }));

    await vi.waitFor(() => expect(fake.chrome.scripting.executeScript).toHaveBeenCalled());
    abort.abort();

    expect((await call)?.code).toBe(Code.Canceled);
    await vi.waitFor(() => expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41));
  });

  it("runs the REAL serialised reader in the tab: page 1, then page 2 by the top-level cursor it answered", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const bodies: Record<string, unknown>[] = [];
    vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
    vi.stubGlobal("location", { href: SELLER_TAB.url, host: "seller.shopee.co.id", pathname: "/portal/finance/wallet/shopeepay" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (url.startsWith("/api/selleraccount/shop_info/?")) return { status: 200, text: async () => '{"code":0,"data":{}}' };

        expect(url.startsWith(`${WALLET_TRANSACTIONS_PATH}?`)).toBe(true);
        const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
        bodies.push(body);
        const later = body.cursor === "cur-wallet-2";
        const data = later
          ? { transactions: [{ ...GIVEN.transactions[1] }], next_cursor: "", pagination: { has_more: false } }
          : { transactions: [{ ...GIVEN.transactions[0] }], next_cursor: "cur-wallet-2", pagination: { has_more: true } };

        return { status: 200, text: async () => JSON.stringify({ error: 0, error_msg: "", data }) };
      }),
    );

    const first = await client().extractSettlementList({});
    const second = await client().extractSettlementList({ cursor: first.nextCursor });

    expect(first.settlements.map((s) => s.transactionId)).toEqual(["7700000000000000201"]);
    expect(first.nextCursor).toBe("cur-wallet-2");
    expect(second.settlements.map((s) => s.transactionId)).toEqual(["7700000000000004000"]);
    expect(second.nextCursor).toBeUndefined();
    expect(bodies.map((b) => b.cursor)).toEqual([undefined, "cur-wallet-2"]);
    expect(bodies[0]).toMatchObject({ wallet_provider: 0, begin_time: DEC_1_START, end_time: DEC_3_END, limit: 20 });
  });

  // penyelesaian-lists-shopees-income, its 🔄 *Shopee's own title and reason are read too*: the REAL serialised reader
  // looks a `txn_title` the extension's table does not name up in the tab's loaded catalogue file (MADE-UP host, key
  // and words); a key the table names resolves with no fetch; the reason comes through; a catalogue that fails to
  // fetch fails nothing.
  it("runs the REAL serialised reader with Shopee's own title: a known key by the table, an unknown one from the tab's catalogue", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const COL = "https://catalogue.example.test/tsp/id.col1.json";
    const fetched: string[] = [];
    vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
    vi.stubGlobal("location", { href: SELLER_TAB.url, host: "seller.shopee.co.id", pathname: "/portal/finance/wallet/shopeepay" });
    vi.stubGlobal("performance", { getEntriesByType: (type: string) => (type === "resource" ? [{ name: COL }] : []) });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        fetched.push(url.split("?")[0]!);
        if (url.startsWith("/api/selleraccount/shop_info/?")) return { status: 200, text: async () => '{"code":0,"data":{}}' };
        if (url === COL) return { status: 200, text: async () => '{"swx_contoh_biaya":"Biaya Contoh Pesanan {order_sn} {campaign_name}"}' };
        const transactions = [
          { ...GIVEN.transactions[0], transaction_id: "7700000000000000478", transaction_type: 478, txn_title: "swx_contoh_biaya", reason: " Selisih contoh " },
          { ...GIVEN.transactions[1], transaction_id: "7700000000000000479", transaction_type: 479, txn_title: "ps_wallet_adjustment", reason: "" },
          { ...GIVEN.transactions[1], transaction_id: "7700000000000000483", transaction_type: 483, txn_title: "", reason: "" },
        ];

        return { status: 200, text: async () => JSON.stringify({ error: 0, error_msg: "", data: { transactions, next_cursor: "", pagination: { has_more: false } } }) };
      }),
    );

    const res = await client().extractSettlementList({});

    expect(res.settlements.map((s) => [s.transactionType, s.label, s.titleKey, s.shopeeTitle, s.reason])).toEqual([
      [478, "Biaya Contoh Pesanan 261201SWXW0201", "swx_contoh_biaya", "Biaya Contoh Pesanan 261201SWXW0201", "Selisih contoh"],
      [479, "Penyesuaian oleh Shopee (Lihat Rincian)", "ps_wallet_adjustment", undefined, undefined],
      [483, "", undefined, undefined, undefined],
    ]);
    expect(fetched.filter((url) => url.includes(".col"))).toEqual([COL]);
  });

  it("answers the page when the tab's catalogue file fails to fetch — no title, nothing refused", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const COL = "https://catalogue.example.test/tsp/id.col1.json";
    vi.stubGlobal("document", { cookie: "SPC_CDS=abc-123" });
    vi.stubGlobal("location", { href: SELLER_TAB.url, host: "seller.shopee.co.id", pathname: "/portal/finance/wallet/shopeepay" });
    vi.stubGlobal("performance", { getEntriesByType: (type: string) => (type === "resource" ? [{ name: COL }] : []) });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        if (url.startsWith("/api/selleraccount/shop_info/?")) return { status: 200, text: async () => '{"code":0,"data":{}}' };
        if (url === COL) throw new TypeError("Failed to fetch");
        const transactions = [{ ...GIVEN.transactions[1], transaction_id: "7700000000000000484", transaction_type: 484, txn_title: "swx_contoh_biaya" }];

        return { status: 200, text: async () => JSON.stringify({ error: 0, error_msg: "", data: { transactions, next_cursor: "", pagination: { has_more: false } } }) };
      }),
    );

    const res = await client().extractSettlementList({});

    expect(res.settlements.map((s) => [s.transactionType, s.label, s.titleKey, s.shopeeTitle])).toEqual([[484, "", "swx_contoh_biaya", undefined]]);
  });

  it("is limited as OrderInfo is — 30 s open to close", () => {
    expect(savedLimits.timeoutMs).toBe(30_000);
  });
});
