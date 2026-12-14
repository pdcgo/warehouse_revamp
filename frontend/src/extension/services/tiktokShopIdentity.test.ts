import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { readTiktokShopPage } from "../tiktok/shopReader";
import type { TiktokShopPageAnswer } from "../tiktok/shopReader";
import { NOT_SIGNED_IN, orderReadLimits } from "./shopeeOrder";
import { TIKTOK_SELLER_HOME, TIKTOK_SELLER_TABS, isTiktokSellerUrl, tiktokOrderRoutes } from "./tiktokOrder";

// TiktokOrderService.ShopIdentity (the-panel-also-reads-tiktok-shop, step 1) through `createRouterTransport` over the
// SAME routes the service worker serves, reading through the real `extensionTabs` (platform.ts) over a FAKE `chrome` —
// the tabs already open, the tab it opens, the page it lands on, the shop reader's answer. Made-up values only — this
// repo is public.

const OPEN_ID = "7000000000000000001";

const SIGNED_IN: TiktokShopPageAnswer = {
  signedIn: true,
  openSellerId: OPEN_ID,
  shops: [
    { seller_id: "7000000000000000002", shop_name: "Toko Lain", shop_code: "IDLCXYZ9QRS45" },
    { seller_id: OPEN_ID, shop_name: " Toko Contoh ", shop_code: "IDLCABC1DEF23" },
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
  /** What the shop reader answers in a tab. */
  answer?: TiktokShopPageAnswer | undefined;
  /** How long the reader takes, ms. */
  readMs?: number;
}

/** A fake `chrome` for the service worker: windows, tabs (query, create, remove, onUpdated) and scripting. */
function fakeChrome(options: FakeOptions = {}) {
  const listeners = new Set<Updated>();
  const tabs = new Map<number, OpenTab>((options.open ?? []).map((tab) => [tab.id, tab]));
  let nextId = 41;
  const answer = "answer" in options ? options.answer : SIGNED_IN;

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
      executeScript: vi.fn(async (_injection: { target: { tabId: number }; func: unknown; args?: unknown[] }) => {
        if (options.readMs) await new Promise((r) => setTimeout(r, options.readMs));

        return [{ frameId: 0, result: answer }];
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

describe("ShopIdentity — the TikTok shop Seller Center has open, read in a Seller Center tab", () => {
  it("reads only the probe's host — any page of it — and opens its order list when none is open", () => {
    expect(TIKTOK_SELLER_TABS).toBe("https://seller-id.tokopedia.com/*");
    expect(TIKTOK_SELLER_HOME).toBe("https://seller-id.tokopedia.com/order");
    expect(isTiktokSellerUrl("https://seller-id.tokopedia.com/order/detail?order_no=1")).toBe(true);
    expect(isTiktokSellerUrl("https://seller-id.tiktok.com/order")).toBe(false);
    expect(isTiktokSellerUrl("https://seller-id.tokopedia.com.example.com/")).toBe(false);
    expect(isTiktokSellerUrl(undefined)).toBe(false);
  });

  it("reads in a Seller Center tab already open — none opened, none closed — and answers the open shop's id, name and code", async () => {
    const fake = fakeChrome({
      open: [
        { id: 2, active: true },
        { id: 3, url: "https://seller.shopee.co.id/portal/sale/order", active: false },
        { id: 5, url: "https://seller-id.tokopedia.com/order?tab=all", active: true },
      ],
    });

    const res = await client().shopIdentity({});

    expect(res.shopId).toBe(OPEN_ID);
    expect(res.shopName).toBe("Toko Contoh");
    expect(res.shopCode).toBe("IDLCABC1DEF23");
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5 },
      func: readTiktokShopPage,
      args: [{ waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }],
    });
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("with no Seller Center tab — a Shopee tab or an unconfirmed TikTok host only — opens the order list in the BACKGROUND, reads it, closes it", async () => {
    const fake = fakeChrome({
      open: [
        { id: 3, url: "https://seller.shopee.co.id/portal/sale/order", active: true },
        { id: 4, url: "https://seller-id.tiktok.com/order", active: false },
      ],
    });

    const res = await client().shopIdentity({});

    expect(res.shopId).toBe(OPEN_ID);
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: TIKTOK_SELLER_HOME, active: false, windowId: 7 });
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith(expect.objectContaining({ target: { tabId: 41 } }));
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.tabs.has(41)).toBe(false);
  });

  it("answers failed_precondition, not signed in, when Seller Center refuses get_all_sellers — and reads nothing else", async () => {
    fakeChrome({
      open: [{ id: 5, url: "https://seller-id.tokopedia.com/order", active: true }],
      answer: { signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" },
    });

    const err = await errorOf(client().shopIdentity({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (Seller Center does not name its shops (10000 login expired))`);
  });

  it("answers failed_precondition when a background tab lands off the host (a login elsewhere) — read nothing, tab closed", async () => {
    const fake = fakeChrome({ landsAt: () => "https://www.tiktok.com/login" });

    const err = await errorOf(client().shopIdentity({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the tab is at https://www.tiktok.com/login)`);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers failed_precondition when Seller Center names no open shop — the cookie's shop is not in its list", async () => {
    fakeChrome({
      open: [{ id: 5, url: "https://seller-id.tokopedia.com/order", active: true }],
      answer: { signedIn: true, openSellerId: "7000000000000000009", shops: SIGNED_IN.signedIn ? SIGNED_IN.shops : [] },
    });

    const err = await errorOf(client().shopIdentity({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe("Seller Center names no open shop (the open shop is not among Seller Center's 2 shop(s))");
  });

  it("answers internal when the reader gives no answer", async () => {
    fakeChrome({ open: [{ id: 5, url: "https://seller-id.tokopedia.com/order", active: true }], answer: undefined });

    const err = await errorOf(client().shopIdentity({}));

    expect(err?.code).toBe(Code.Internal);
  });

  it("answers deadline_exceeded when the read takes too long — the background tab still closed", async () => {
    orderReadLimits.timeoutMs = 40;
    const fake = fakeChrome({ readMs: 500 });

    const err = await errorOf(client().shopIdentity({}));

    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(err?.rawMessage).toBe("Seller Centre did not show the TikTok shop within 0.04 s");
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });
});
