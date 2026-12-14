import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SettlementStatus, TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { STATEMENT_DETAIL, STATEMENT_LIST, readTiktokStatementPage } from "../tiktok/settlementReader";
import type { TiktokStatementPageAnswer, TiktokStatementRecord, TiktokStatementRun } from "../tiktok/settlementReader";
import { NOT_SIGNED_IN, orderReadLimits } from "./shopeeOrder";
import { TIKTOK_TRANSACTIONS_PAGE, tiktokSettlementRoutes } from "./tiktokSettlement";

// TiktokSettlementService.ExtractSettlementList and ExtractSettlementDetail (the-panel-also-reads-tiktok-shop, step 5)
// through `createRouterTransport` over the SAME routes the service worker serves, reading through the real
// `extensionTabs` (platform.ts) over a FAKE `chrome` — the tabs already open, the tab it opens, the page it lands on,
// the reader's answer (or the REAL serialised reader over a stubbed page). Made-up rows only — this repo is public.

/** Thursday 3 Dec 2026, 10:00 WIB: this month is 1–3 Dec. */
const NOW = new Date(Date.UTC(2026, 11, 3, 3, 0));
const DEC_1_START_MS = Date.UTC(2026, 10, 30, 17, 0, 0, 0);
const DEC_3_END_MS = Date.UTC(2026, 11, 3, 16, 59, 59, 999);

const TRANSACTIONS = "https://seller-id.tokopedia.com/finance/transactions?tab=settled_tab&shop_region=ID";
const SELLER_TAB: OpenTab = { id: 6, url: "https://seller-id.tokopedia.com/order?tab=all", active: true };

function record(id: string, over: Partial<TiktokStatementRecord> = {}): TiktokStatementRecord {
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
    ...over,
  };
}

const LISTED: TiktokStatementPageAnswer = {
  signedIn: true,
  given: true,
  records: [record("7400000000000000001"), record("7400000000000000002")],
  total: 86,
  hasMore: true,
};

type Updated = (id: number, change: { status?: string; url?: string }, tab: { id: number; url?: string; windowId: number; active: boolean }) => void;

interface OpenTab {
  id: number;
  url?: string;
  active: boolean;
}

interface FakeOptions {
  open?: OpenTab[];
  landsAt?: (url: string) => string | undefined | null;
  /** What the reader answers for a run; `run`: the REAL serialised reader runs over a stubbed page. */
  answer?: ((run: TiktokStatementRun) => TiktokStatementPageAnswer | undefined) | "run";
}

/** A fake `chrome` for the service worker: windows, tabs (query, create, remove, onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const tabs = new Map<number, OpenTab>((options.open ?? []).map((tab) => [tab.id, tab]));
  let nextId = 41;
  const answer = options.answer ?? (() => LISTED);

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
        const run = injection.args![0] as TiktokStatementRun;

        if (answer === "run") {
          // The function as Chrome sends it: serialised, run alone, over the page.
          const alone = new Function(`return (${String(injection.func)});`)() as typeof readTiktokStatementPage;

          return [{ frameId: 0, result: await alone(run) }];
        }

        return [{ frameId: 0, result: answer(run) }];
      }),
    },
  };

  vi.stubGlobal("chrome", chrome);

  return { chrome, tabs, listeners };
}

const client = () => createClient(TiktokSettlementService, createRouterTransport(tiktokSettlementRoutes()));

async function errorOf(call: Promise<unknown>): Promise<ConnectError | undefined> {
  return call.then(
    () => undefined,
    (e: unknown) => ConnectError.from(e),
  );
}

/** The reader's runs. */
const runsOf = (fake: ReturnType<typeof fakeChrome>) => fake.chrome.scripting.executeScript.mock.calls.map((call) => call[0]);

const savedLimits = { ...orderReadLimits };

beforeEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.useFakeTimers({ toFake: ["Date"], now: NOW });
});

afterEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("ExtractSettlementList — the Transaksi page's rows, read in a Seller Center tab", () => {
  it("reads in a Seller Center tab already open — none opened or closed — and answers the page mapped", async () => {
    const fake = fakeChrome({ open: [{ id: 2, url: "https://seller.shopee.co.id/portal/sale/order", active: false }, SELLER_TAB] });

    const res = await client().extractSettlementList({});

    expect(runsOf(fake)[0]?.target).toEqual({ tabId: 6 });
    expect(runsOf(fake)[0]?.func).toBe(readTiktokStatementPage);
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
    expect(res.settlements.map((s) => s.transactionId)).toEqual(["7400000000000000001", "7400000000000000002"]);
    expect(res.settlements[0]).toMatchObject({ label: "Pesanan", status: SettlementStatus.SETTLED, amount: 85000, fees: -15000, settledAt: 1764727200n });
    expect(res.total).toBe(86);
    expect(res.nextCursor).toBe("2");
  });

  it("with no Seller Center tab, opens the Transaksi page in the background, reads it and closes it", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: "https://shopee.co.id/", active: true }] });

    await client().extractSettlementList({});

    expect(TIKTOK_TRANSACTIONS_PAGE).toBe(TRANSACTIONS);
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: TRANSACTIONS, active: false, windowId: 7 });
    expect(runsOf(fake)[0]?.target).toEqual({ tabId: 41 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect([...fake.tabs.keys()]).toEqual([3]);
    expect(fake.listeners.size).toBe(0);
  });

  it("with nothing asked reads Selesai over this month by the settlement's time — Jakarta days in milliseconds, 20 from row 0", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    await client().extractSettlementList({});

    expect(runsOf(fake)[0]?.args).toEqual([
      {
        waitMs: orderReadLimits.pageWaitMs,
        everyMs: orderReadLimits.pollMs,
        ask: { list: { settlementStatus: 2, from: 0, size: 20, timeKey: "settlement_time", lowerMs: DEC_1_START_MS, upperMs: DEC_3_END_MS } },
      },
    ]);
  });

  it("reads Untuk Dibayar by the order's time from the cursor's offset — and passes the next offset on", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    const res = await client().extractSettlementList({ status: SettlementStatus.TO_SETTLE, startDate: "2026-11-01", endDate: "2026-11-30", cursor: "40" });

    expect(runsOf(fake)[0]?.args?.[0]).toMatchObject({
      ask: {
        list: {
          settlementStatus: 1,
          from: 40,
          size: 20,
          timeKey: "place_time",
          lowerMs: Date.UTC(2026, 9, 31, 17, 0, 0, 0),
          upperMs: Date.UTC(2026, 10, 30, 16, 59, 59, 999),
        },
      },
    });
    expect(res.nextCursor).toBe("42");
  });

  it("the REAL serialised reader GETs Seller Center's list with the tab, the page and the period", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const urls: string[] = [];
    vi.stubGlobal("document", { cookie: "oec_seller_id_unified_seller_env=7000000000000000001" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        const body = url.startsWith(STATEMENT_LIST)
          ? { code: 0, data: { order_records: [], total_record: 0, search_next_has_more: false } }
          : { code: 0, data: { sellers_data: {} } };

        return { status: 200, text: async () => JSON.stringify(body) };
      }),
    );

    const res = await client().extractSettlementList({ status: SettlementStatus.TO_SETTLE, cursor: "20" });

    expect(res.settlements).toEqual([]);
    expect(res.nextCursor).toBeUndefined();
    const query = Object.fromEntries(new URL(urls[1]!, "https://x").searchParams.entries());
    expect(query).toMatchObject({ from: "20", size: "20", settlement_status: "1", place_time_lower: String(DEC_1_START_MS), place_time_upper: String(DEC_3_END_MS) });
  });

  it("refuses a malformed day, a first day after the last and a cursor that is not an offset — no tab looked for", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    for (const req of [{ startDate: "2026-02-30" }, { startDate: "2026-12-03", endDate: "2026-12-01" }, { cursor: "next-page" }]) {
      expect((await errorOf(client().extractSettlementList(req)))?.code, JSON.stringify(req)).toBe(Code.InvalidArgument);
    }
    expect(fake.chrome.tabs.query).not.toHaveBeenCalled();
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — with the reader's reason, leaving the person's tab open", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" }) });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (Seller Center does not name its shops (10000 login expired))`);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — when the tab it opened lands off the host, and closes it", async () => {
    const fake = fakeChrome({ landsAt: () => "https://www.tiktok.com/login" });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(true);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers unavailable naming Seller Center's code when it refuses the list (or answers no JSON)", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: true, given: false, code: 98001001, message: "param error" }) });

    const err = await errorOf(client().extractSettlementList({}));

    expect(err?.code).toBe(Code.Unavailable);
    expect(err?.rawMessage).toBe("Seller Center does not give the settlements (98001001 param error)");
  });

  it("answers internal when the reader gives nothing back", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => undefined });

    expect((await errorOf(client().extractSettlementList({})))?.code).toBe(Code.Internal);
  });
});

describe("ExtractSettlementDetail — each row's affiliate commission", () => {
  it("asks the reader for every id at once, in one tab, and answers each id's affiliate sum in the ids' order", async () => {
    const fake = fakeChrome({
      open: [SELLER_TAB],
      answer: () => ({
        signedIn: true,
        given: true,
        details: [
          { id: "7400000000000000001", lines: [{ type: "affiliate_commission", amount: "-1000" }, { type: "affiliate_shop_ads_commission", amount: "-500" }, { type: "platform_commission", amount: "-3000" }] },
          { id: "7400000000000000002", lines: [{ type: "platform_commission", amount: "-3000" }] },
        ],
      }),
    });

    const res = await client().extractSettlementDetail({ ids: ["7400000000000000001", "7400000000000000002"] });

    expect(runsOf(fake)).toHaveLength(1);
    expect(runsOf(fake)[0]?.args?.[0]).toMatchObject({ ask: { detail: { ids: ["7400000000000000001", "7400000000000000002"] } } });
    expect(res.details.map((d) => [d.transactionId, d.affiliateCommission])).toEqual([
      ["7400000000000000001", -1500],
      ["7400000000000000002", 0],
    ]);
  });

  it("the REAL serialised reader GETs one detail per id with the page's own params", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: "run" });
    const urls: string[] = [];
    vi.stubGlobal("document", { cookie: "oec_seller_id_unified_seller_env=7000000000000000001" });
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        const body = url.startsWith(STATEMENT_DETAIL)
          ? { code: 0, data: { order_record: { out_come: { fee_list: [{ type: "affiliate_commission", amount: { amount: "-700" } }] } } } }
          : { code: 0, data: { sellers_data: {} } };

        return { status: 200, text: async () => JSON.stringify(body) };
      }),
    );

    const res = await client().extractSettlementDetail({ ids: ["11", "12"] });

    expect(res.details.map((d) => d.affiliateCommission)).toEqual([-700, -700]);
    expect(urls.slice(1)).toEqual([
      `${STATEMENT_DETAIL}?terminal_type=1&page_type=8&statement_detail_id=11&statement_version=0`,
      `${STATEMENT_DETAIL}?terminal_type=1&page_type=8&statement_detail_id=12&statement_version=0`,
    ]);
  });

  it("refuses no id, more than 20, an empty or a non-digit id — no tab looked for", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB] });

    for (const ids of [[], Array.from({ length: 21 }, (_, i) => String(i + 1)), [""], ["74-1"]]) {
      expect((await errorOf(client().extractSettlementDetail({ ids })))?.code, JSON.stringify(ids)).toBe(Code.InvalidArgument);
    }
    expect(fake.chrome.tabs.query).not.toHaveBeenCalled();
  });

  it("answers failed_precondition when not signed in, unavailable when Seller Center refuses a detail", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: false, reason: "x" }) });
    expect((await errorOf(client().extractSettlementDetail({ ids: ["1"] })))?.code).toBe(Code.FailedPrecondition);

    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: true, given: false, code: 98001008, message: "record not found" }) });
    const err = await errorOf(client().extractSettlementDetail({ ids: ["1"] }));
    expect(err?.code).toBe(Code.Unavailable);
    expect(err?.rawMessage).toBe("Seller Center does not give the settlement details (98001008 record not found)");
  });
});
