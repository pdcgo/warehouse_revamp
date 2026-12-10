import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { readTiktokOrdersPage } from "../tiktok/orderReader";
import type { TiktokOrdersPageAnswer, TiktokOrdersRun } from "../tiktok/orderReader";
import { tiktokMainOrder, tiktokShippedOrder } from "../tiktok/sampleOrders";
import { NOT_SIGNED_IN, orderReadLimits } from "./shopeeOrder";
import { tiktokOrderListPage, tiktokOrderRoutes } from "./tiktokOrder";

// TiktokOrderService.OrderInfo and ExtractOrderList (the-panel-also-reads-tiktok-shop, step 2) through
// `createRouterTransport` over the SAME routes the service worker serves, reading through the real `extensionTabs`
// (platform.ts) over a FAKE `chrome` — the tabs already open, the tab it opens, the page it lands on, the orders reader's
// answer. Made-up orders only (tiktok/sampleOrders.ts).

const ID = "500000000000000001";
const ID2 = "500000000000000002";
const ORDER_URL = `https://seller-id.tokopedia.com/order/detail?order_no=${ID}&shop_region=ID`;
const LIST_URL = "https://seller-id.tokopedia.com/order?order_status[]=1&selected_sort=11&tab=to_ship";

type Updated = (id: number, change: { status?: string; url?: string }, tab: { id: number; url?: string; windowId: number; active: boolean }) => void;

interface OpenTab {
  id: number;
  url?: string;
  active: boolean;
}

interface FakeOptions {
  open?: OpenTab[];
  landsAt?: (url: string) => string | undefined | null;
  /** What the orders reader answers for a run. */
  answer?: (run: TiktokOrdersRun) => TiktokOrdersPageAnswer | undefined;
  readMs?: number;
}

const found = (orders = [tiktokShippedOrder(ID)], total: unknown = undefined): TiktokOrdersPageAnswer => ({ signedIn: true, found: true, orders, total });

/** A fake `chrome` for the service worker: windows, tabs (query, create, remove, onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const tabs = new Map<number, OpenTab>((options.open ?? []).map((tab) => [tab.id, tab]));
  let nextId = 41;
  const answer = options.answer ?? (() => found());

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

        return [{ frameId: 0, result: answer(injection.args?.[0] as TiktokOrdersRun) }];
      }),
    },
  };

  vi.stubGlobal("chrome", chrome);

  return { chrome, tabs };
}

const client = () => createClient(TiktokOrderService, createRouterTransport(tiktokOrderRoutes()));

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

const SELLER_TAB: OpenTab = { id: 5, url: "https://seller-id.tokopedia.com/order?tab=all", active: true };

describe("OrderInfo — a TikTok order page's order, read in a Seller Center tab", () => {
  it("reads in ANY Seller Center tab already open — none opened or closed — asking the URL's number, and answers the order", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: "https://seller.shopee.co.id/portal/sale/order", active: true }, SELLER_TAB] });

    const res = await client().orderInfo({ url: ORDER_URL });

    expect(res.order?.orderId).toBe(ID);
    expect(res.order?.status).toBe("Dikirim");
    expect(res.order?.statusCode).toBe(102);
    expect(res.order?.courier).toBe("J&T Express");
    expect(res.order?.tracking.map((parcel) => parcel.number)).toEqual(["JX0000000001"]);
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5 },
      func: readTiktokOrdersPage,
      args: [{ waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs, ask: { order: ID } }],
    });
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("with no Seller Center tab, opens the order's page in the BACKGROUND, reads it, closes it", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: "https://seller.shopee.co.id/portal/sale/order", active: true }] });

    await client().orderInfo({ url: ORDER_URL });

    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: ORDER_URL, active: false, windowId: 7 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers the main_order whose id is the URL's — not_found when Seller Center's answer holds another", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => found([tiktokMainOrder(ID2, 101), tiktokMainOrder(ID, 103)]) });
    expect((await client().orderInfo({ url: ORDER_URL })).order?.statusCode).toBe(103);

    fakeChrome({ open: [SELLER_TAB], answer: () => found([tiktokMainOrder(ID2, 101)]) });
    const err = await errorOf(client().orderInfo({ url: ORDER_URL }));
    expect(err?.code).toBe(Code.NotFound);
  });

  it("refuses an address that is not an order page with invalid_argument — and touches no tab", async () => {
    for (const url of [LIST_URL, "https://seller.shopee.co.id/portal/sale/order/123", "https://seller-id.tiktok.com/order/detail?order_no=1"]) {
      const fake = fakeChrome({ open: [SELLER_TAB] });

      const err = await errorOf(client().orderInfo({ url }));

      expect(err?.code).toBe(Code.InvalidArgument);
      expect(fake.chrome.tabs.query).not.toHaveBeenCalled();
      expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    }
  });

  it("answers not_found when Seller Center refuses the order, with its code and message", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: true, found: false, code: 98001008, message: "Not found" }) });

    const err = await errorOf(client().orderInfo({ url: ORDER_URL }));

    expect(err?.code).toBe(Code.NotFound);
    expect(err?.rawMessage).toBe(`Seller Center does not give order ${ID} (98001008 Not found)`);
  });

  it("answers failed_precondition when not signed in to Seller Center, and when a background tab lands off the host", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" }) });
    let err = await errorOf(client().orderInfo({ url: ORDER_URL }));
    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (Seller Center does not name its shops (10000 login expired))`);

    const fake = fakeChrome({ landsAt: () => "https://www.tiktok.com/login" });
    err = await errorOf(client().orderInfo({ url: ORDER_URL }));
    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers internal when the reader gives no answer, deadline_exceeded when it takes too long (the tab still closed)", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => undefined });
    expect((await errorOf(client().orderInfo({ url: ORDER_URL })))?.code).toBe(Code.Internal);

    orderReadLimits.timeoutMs = 40;
    const fake = fakeChrome({ readMs: 500 });
    const err = await errorOf(client().orderInfo({ url: ORDER_URL }));
    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(err?.rawMessage).toBe("Seller Centre did not show the order within 0.04 s");
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });
});

describe("ExtractOrderList — the list page's tab of orders, read in a Seller Center tab", () => {
  it("reads in ANY Seller Center tab already open, asking the address's conditions, its sort and the page's 20 — and answers the tab", async () => {
    const fake = fakeChrome({ open: [SELLER_TAB], answer: () => found([tiktokMainOrder(ID, 101), tiktokMainOrder("", 101), tiktokShippedOrder(ID2)], 37) });

    const res = await client().extractOrderList({ url: LIST_URL });

    expect(tiktokOrderListPage.count).toBe(20);
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5 },
      func: readTiktokOrdersPage,
      args: [
        {
          waitMs: orderReadLimits.pageWaitMs,
          everyMs: orderReadLimits.pollMs,
          ask: { list: { conditions: { search_tab: { value: ["101"] }, order_status: { value: ["1"] } }, sort: "11", count: 20 } },
        },
      ],
    });
    expect(res.tab).toBe("to_ship");
    expect(res.total).toBe(37);
    expect(res.orders.map((order) => [order.orderId, order.status])).toEqual([
      [ID, "Perlu dikirim"],
      [ID2, "Dikirim"],
    ]);
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
  });

  it("with no Seller Center tab, opens the list page in the BACKGROUND, reads it, closes it", async () => {
    const fake = fakeChrome();

    await client().extractOrderList({ url: LIST_URL });

    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: LIST_URL, active: false, windowId: 7 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("refuses an address that is not the list page — an order page too — with invalid_argument", async () => {
    for (const url of [ORDER_URL, "https://seller.shopee.co.id/portal/sale/order", "https://seller-id.tokopedia.com/finance/transactions"]) {
      const fake = fakeChrome({ open: [SELLER_TAB] });

      const err = await errorOf(client().extractOrderList({ url }));

      expect(err?.code).toBe(Code.InvalidArgument);
      expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    }
  });

  it("answers unavailable when Seller Center refuses the list — naming the tab, with its code and message", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: true, found: false, code: 99999999, message: "system error" }) });

    const err = await errorOf(client().extractOrderList({ url: "https://seller-id.tokopedia.com/order?tab=shipped" }));

    expect(err?.code).toBe(Code.Unavailable);
    expect(err?.rawMessage).toBe("Seller Center does not list the shipped orders (99999999 system error)");
  });

  it("answers failed_precondition when not signed in to Seller Center", async () => {
    fakeChrome({ open: [SELLER_TAB], answer: () => ({ signedIn: false, reason: "Seller Center does not name its shops (-1 HTTP 302: x)" }) });

    expect((await errorOf(client().extractOrderList({ url: LIST_URL })))?.code).toBe(Code.FailedPrecondition);
  });
});
