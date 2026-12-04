import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { readShopeeOrderListPage } from "../shopee/listReader";
import type { ShopeeOrderListPageAnswer } from "../shopee/listReader";
import type { OrderListCard } from "../shopee/orderList";
import { NOT_SIGNED_IN, orderListPage, orderReadLimits, shopeeOrderRoutes } from "./shopeeOrder";

// ShopeeOrderService.ExtractOrderList through `createRouterTransport` over the SAME routes the service worker serves,
// reading through the real `extensionTabs` (platform.ts) over a FAKE `chrome` — the tabs already open, the tab it opens,
// the page it lands on, the list reader's answer. Made-up values only — this repo is public.

const LIST = "https://seller.shopee.co.id/portal/sale/order";
const TOSHIP = `${LIST}?type=toship`;

/** A made-up card, as the list reader hands it back. */
const card = (orderId: number, sn: string, totalUnits: number, extra: Partial<OrderListCard> = {}): OrderListCard => ({
  card_header: { order_sn: sn, buyer_info: { username: `pembeli.${sn.slice(-3)}` } },
  item_info_group: { item_info_list: [{ item_list: [{ name: "Kaos Polos Katun", amount: 2 }], item_ext_info: { is_bundle: false } }] },
  payment_info: { total_price: totalUnits },
  status_info: { status: "Perlu Dikirim" },
  fulfilment_info: { masked_channel_name: "J&T Express" },
  order_ext_info: { order_id: orderId, odp_url_path_query: `/portal/sale/order/${orderId}` },
  ...extra,
});

const LISTED: ShopeeOrderListPageAnswer = {
  signedIn: true,
  listed: true,
  total: 120,
  cards: [card(900000001, "251204LIST001", 13_400_000_000), card(900000002, "251204LIST002", 4_550_000)],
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
  /** What the list reader answers in a tab. */
  answer?: ShopeeOrderListPageAnswer | undefined;
  /** How long the reader takes, ms. */
  readMs?: number;
}

/** A fake `chrome` for the service worker: windows, tabs (query, create, remove, onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const tabs = new Map<number, OpenTab>((options.open ?? []).map((tab) => [tab.id, tab]));
  const created: number[] = [];
  let nextId = 41;
  const answer = "answer" in options ? options.answer : LISTED;

  const chrome = {
    runtime: { id: "swx-test" },
    sidePanel: {},
    windows: { getLastFocused: vi.fn(async () => ({ id: 7 })) },
    tabs: {
      query: vi.fn(async (_info: object) => [...tabs.values()].map((tab) => ({ ...tab, windowId: 7 }))),
      create: vi.fn(async ({ url }: { url: string; active?: boolean; windowId?: number }) => {
        const id = nextId++;
        tabs.set(id, { id, url, active: false });
        created.push(id);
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
      executeScript: vi.fn(async (_injection: { target: { tabId: number }; func: unknown; args?: unknown[] }) => {
        if (options.readMs) await new Promise((r) => setTimeout(r, options.readMs));

        return [{ frameId: 0, result: answer }];
      }),
    },
  };

  vi.stubGlobal("chrome", chrome);

  return { chrome, tabs, created, listeners };
}

const client = () => createClient(ShopeeOrderService, createRouterTransport(shopeeOrderRoutes()));

async function errorOf(call: Promise<unknown>): Promise<ConnectError | undefined> {
  return call.then(
    () => undefined,
    (e: unknown) => ConnectError.from(e),
  );
}

const savedLimits = { ...orderReadLimits };

beforeEach(() => {
  Object.assign(orderReadLimits, savedLimits);
});

afterEach(() => {
  Object.assign(orderReadLimits, savedLimits);
  vi.unstubAllGlobals();
});

describe("ExtractOrderList — the tab's orders, read where the list already is", () => {
  it("reads in the tab already showing the list — no tab opened, none closed — and answers the tab, its count, its orders", async () => {
    const fake = fakeChrome({ open: [{ id: 5, url: "https://seller.shopee.co.id/portal/sale/order/123", active: false }, { id: 6, url: TOSHIP, active: true }] });

    const res = await client().extractOrderList({ url: TOSHIP });

    expect(res.tab).toBe("toship");
    expect(res.total).toBe(120);
    expect(res.orders.map((o) => [o.orderId, o.orderSn, o.buyerUsername, o.status, o.total, o.courier])).toEqual([
      ["900000001", "251204LIST001", "pembeli.001", "Perlu Dikirim", 134000, "J&T Express"],
      ["900000002", "251204LIST002", "pembeli.002", "Perlu Dikirim", 45.5, "J&T Express"],
    ]);
    expect(res.orders[0]?.lines.map((l) => [l.name, l.quantity])).toEqual([["Kaos Polos Katun", 2]]);
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 6 },
      func: readShopeeOrderListPage,
      args: [
        {
          listTab: 300,
          toShip: true,
          pageSize: orderListPage.pageSize,
          batch: orderListPage.cardBatch,
          waitMs: orderReadLimits.pageWaitMs,
          everyMs: orderReadLimits.pollMs,
        },
      ],
    });
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
    expect([...fake.tabs.keys()]).toEqual([5, 6]);
  });

  it("asks for Shopee's own first page — 40 ids — and the cards 5 a call, Seller Centre's limit", () => {
    expect(orderListPage).toEqual({ pageSize: 40, cardBatch: 5 });
  });

  it("matches the address exactly, its hash aside — the active one first", async () => {
    const fake = fakeChrome({
      open: [
        { id: 3, url: `${LIST}?type=unpaid`, active: true },
        { id: 4, url: `${TOSHIP}#top`, active: false },
        { id: 8, url: `${TOSHIP}#bottom`, active: true },
      ],
    });

    await client().extractOrderList({ url: TOSHIP });

    expect(fake.chrome.scripting.executeScript.mock.calls[0]?.[0].target).toEqual({ tabId: 8 });

    // Another query is another address — the active tab on it is not taken.
    const other = fakeChrome({ open: [{ id: 4, url: `${TOSHIP}#top`, active: false }, { id: 9, url: `${TOSHIP}&page=2`, active: true }] });
    await client().extractOrderList({ url: `${TOSHIP}#x` });
    expect(other.chrome.scripting.executeScript.mock.calls[0]?.[0].target).toEqual({ tabId: 4 });
    expect(other.chrome.tabs.create).not.toHaveBeenCalled();
  });

  it("with no tab on that address, opens one in the background, reads it and closes it — as OrderInfo does", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: `${LIST}?type=unpaid`, active: true }, { id: 2, active: false }] });

    const res = await client().extractOrderList({ url: TOSHIP });

    expect(res.orders).toHaveLength(2);
    expect(fake.chrome.windows.getLastFocused).toHaveBeenCalledWith({ windowTypes: ["normal"] });
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: TOSHIP, active: false, windowId: 7 });
    expect(fake.chrome.scripting.executeScript.mock.calls[0]?.[0].target).toEqual({ tabId: 41 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledTimes(1);
    expect([...fake.tabs.keys()]).toEqual([3, 2]);
    expect(fake.listeners.size).toBe(0);
  });

  it("reads the tab the address names — all for none or an unknown ?type=, the code beside it", async () => {
    for (const [url, tab, code] of [
      [LIST, "all", 100],
      [`${LIST}?type=cancelled`, "all", 100],
      [`${LIST}?type=unpaid`, "unpaid", 200],
      [`${LIST}?type=shipping`, "shipping", 400],
      [`${LIST}?type=completed`, "completed", 500],
    ] as const) {
      const fake = fakeChrome({ open: [{ id: 6, url, active: true }] });
      const res = await client().extractOrderList({ url });

      expect(res.tab).toBe(tab);
      expect(fake.chrome.scripting.executeScript.mock.calls[0]?.[0].args?.[0]).toMatchObject({ listTab: code, toShip: false });
    }
  });

  it("refuses an address that is not the list page with invalid_argument — an order page too — opening and reading nothing", async () => {
    const fake = fakeChrome({ open: [{ id: 6, url: `${LIST}/123456789`, active: true }] });

    for (const url of [`${LIST}/123456789`, "https://seller.shopee.co.id/portal/product/list/all", "https://shopee.co.id/portal/sale/order", ""]) {
      expect((await errorOf(client().extractOrderList({ url })))?.code).toBe(Code.InvalidArgument);
    }

    expect(fake.chrome.tabs.query).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
  });

  it("answers failed_precondition — not signed in — with the reader's reason, leaving the person's tab open", async () => {
    const fake = fakeChrome({ open: [{ id: 6, url: TOSHIP, active: true }], answer: { signedIn: false, reason: "the shop does not read (2 not login)" } });

    const err = await errorOf(client().extractOrderList({ url: TOSHIP }));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the shop does not read (2 not login))`);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers failed_precondition when the tab it opened lands on Seller Centre's login — and closes it unread", async () => {
    const fake = fakeChrome({ landsAt: () => "https://seller.shopee.co.id/account/signin?next=%2Fportal%2Fsale%2Forder" });

    const err = await errorOf(client().extractOrderList({ url: TOSHIP }));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(true);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers unavailable with Seller Centre's code and message when the ids read refuses — the opened tab closed", async () => {
    const fake = fakeChrome({ answer: { signedIn: true, listed: false, call: "index", code: 40001, message: "list busy" } });

    const err = await errorOf(client().extractOrderList({ url: TOSHIP }));

    expect(err?.code).toBe(Code.Unavailable);
    expect(err?.rawMessage).toBe("Seller Centre does not list the toship orders (40001 list busy)");
    expect(fake.tabs.size).toBe(0);
  });

  it("answers unavailable naming the cards read when a card call refuses", async () => {
    fakeChrome({
      open: [{ id: 6, url: LIST, active: true }],
      answer: { signedIn: true, listed: false, call: "cards", code: 120410353, message: "Number of export orders is too big. " },
    });

    const err = await errorOf(client().extractOrderList({ url: LIST }));

    expect(err?.code).toBe(Code.Unavailable);
    expect(err?.rawMessage).toBe("Seller Centre does not give the cards of the all orders (120410353 Number of export orders is too big. )");
  });

  it("answers internal when the reader gives nothing back", async () => {
    fakeChrome({ open: [{ id: 6, url: TOSHIP, active: true }], answer: undefined });

    expect((await errorOf(client().extractOrderList({ url: TOSHIP })))?.code).toBe(Code.Internal);
  });

  it("answers deadline_exceeded when the read in the person's tab outlasts the limit — the tab left open", async () => {
    orderReadLimits.timeoutMs = 40;
    const fake = fakeChrome({ open: [{ id: 6, url: TOSHIP, active: true }], readMs: 300 });

    const err = await errorOf(client().extractOrderList({ url: TOSHIP }));

    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(err?.rawMessage).toBe("Seller Centre did not show the order list within 0.04 s");
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers deadline_exceeded when the tab it opened does not finish — closed, the listener gone", async () => {
    orderReadLimits.timeoutMs = 40;
    const fake = fakeChrome({ landsAt: () => null });

    expect((await errorOf(client().extractOrderList({ url: TOSHIP })))?.code).toBe(Code.DeadlineExceeded);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.listeners.size).toBe(0);
  });

  it("answers canceled when the caller cancels mid-read — the person's tab left open", async () => {
    const fake = fakeChrome({ open: [{ id: 6, url: TOSHIP, active: true }], readMs: 300 });
    const abort = new AbortController();

    const call = errorOf(client().extractOrderList({ url: TOSHIP }, { signal: abort.signal }));
    await vi.waitFor(() => expect(fake.chrome.scripting.executeScript).toHaveBeenCalled());
    abort.abort();

    expect((await call)?.code).toBe(Code.Canceled);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers what the card did not show unset, and a * in its text as text", async () => {
    fakeChrome({
      open: [{ id: 6, url: TOSHIP, active: true }],
      answer: {
        signedIn: true,
        listed: true,
        total: 1,
        cards: [
          card(900000003, "251204LIST003", 1_000_000_000, {
            card_header: { order_sn: "251204LIST003", buyer_info: { username: "toko*bintang" } },
            fulfilment_info: {},
            status_info: {},
          }),
        ],
      },
    });

    const [order] = (await client().extractOrderList({ url: TOSHIP })).orders;

    expect(order?.buyerUsername).toBe("toko*bintang");
    expect(order?.courier).toBeUndefined();
    expect(order?.status).toBeUndefined();
    expect(order?.total).toBe(10000);
  });

  it("answers an empty tab: no orders, Shopee's 0", async () => {
    fakeChrome({ open: [{ id: 6, url: TOSHIP, active: true }], answer: { signedIn: true, listed: true, total: 0, cards: [] } });

    const res = await client().extractOrderList({ url: TOSHIP });

    expect(res.total).toBe(0);
    expect(res.orders).toEqual([]);
  });
});
