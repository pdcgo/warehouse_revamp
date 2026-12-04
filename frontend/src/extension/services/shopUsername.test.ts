import { Code, ConnectError, createClient, createRouterTransport } from "@connectrpc/connect";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { readShopeeAccountPage } from "../shopee/accountReader";
import type { ShopeeAccountPageAnswer } from "../shopee/accountReader";
import { NOT_SIGNED_IN, SELLER_CENTRE_HOME, orderReadLimits, shopeeOrderRoutes } from "./shopeeOrder";

// ShopeeOrderService.ShopUsername through `createRouterTransport` over the SAME routes the service worker serves,
// reading through the real `extensionTabs` (platform.ts) over a FAKE `chrome` — the tabs already open, the tab it opens,
// the page it lands on, the account reader's answer. Made-up values only — this repo is public.

const SIGNED_IN: Extract<ShopeeAccountPageAnswer, { signedIn: true }> = {
  signedIn: true,
  user_info: { code: 0, message: "", data: { user_name: " toko.contoh " } },
  shop_info: { data: { shop_id: 880000001, name: "Toko Contoh" } },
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
  /** What the account reader answers in a tab. */
  answer?: ShopeeAccountPageAnswer | undefined;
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

  return { chrome, tabs, listeners };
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

describe("ShopUsername — the signed-in shop's Shopee username, read in a Seller Centre tab", () => {
  it("reads in a Seller Centre tab already open — no tab opened, none closed — and answers the username, the shop's id and name", async () => {
    const fake = fakeChrome({
      open: [
        { id: 2, active: true },
        { id: 5, url: "https://seller.shopee.co.id/portal/product/list/all", active: true },
      ],
    });

    const res = await client().shopUsername({});

    expect(res.username).toBe("toko.contoh");
    expect(res.shopId).toBe(880000001n);
    expect(res.shopName).toBe("Toko Contoh");
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledWith({
      target: { tabId: 5 },
      func: readShopeeAccountPage,
      args: [{ waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }],
    });
    expect(fake.chrome.tabs.create).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
    expect([...fake.tabs.keys()]).toEqual([2, 5]);
  });

  it("takes ANY Seller Centre page — the active one first — and never another host or a look-alike", async () => {
    const fake = fakeChrome({
      open: [
        { id: 3, url: "https://seller.shopee.co.id.example.test/portal", active: true },
        { id: 4, url: "https://shopee.co.id/", active: true },
        { id: 6, url: "https://seller.shopee.co.id/portal/sale/order/123", active: false },
        { id: 8, url: "https://seller.shopee.co.id/", active: true },
      ],
    });

    await client().shopUsername({});

    expect(fake.chrome.scripting.executeScript.mock.calls.map((call) => call[0].target)).toEqual([{ tabId: 8 }]);

    // None active on Seller Centre: the first Seller Centre tab found.
    const other = fakeChrome({
      open: [
        { id: 3, url: "https://seller.shopee.co.id.example.test/portal", active: true },
        { id: 6, url: "https://seller.shopee.co.id/portal/sale/order?type=toship#x", active: false },
        { id: 9, url: "https://seller.shopee.co.id/account/signin", active: false },
      ],
    });
    await client().shopUsername({});
    expect(other.chrome.scripting.executeScript.mock.calls.map((call) => call[0].target)).toEqual([{ tabId: 6 }]);
    expect(other.chrome.tabs.create).not.toHaveBeenCalled();
  });

  it("with no Seller Centre tab, opens Seller Centre in the background, reads it and closes it — as OrderInfo does", async () => {
    const fake = fakeChrome({ open: [{ id: 3, url: "https://shopee.co.id/", active: true }, { id: 2, active: false }] });

    const res = await client().shopUsername({});

    expect(res.username).toBe("toko.contoh");
    expect(SELLER_CENTRE_HOME).toBe("https://seller.shopee.co.id/");
    expect(fake.chrome.windows.getLastFocused).toHaveBeenCalledWith({ windowTypes: ["normal"] });
    expect(fake.chrome.tabs.create).toHaveBeenCalledWith({ url: "https://seller.shopee.co.id/", active: false, windowId: 7 });
    expect(fake.chrome.scripting.executeScript.mock.calls[0]?.[0].target).toEqual({ tabId: 41 });
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledTimes(1);
    expect([...fake.tabs.keys()]).toEqual([3, 2]);
    expect(fake.listeners.size).toBe(0);
  });

  it("reads the tab it opened when Seller Centre sends it on to another of its pages (its login included — the reader judges)", async () => {
    const fake = fakeChrome({ landsAt: () => "https://seller.shopee.co.id/account/signin?next=%2F", answer: { signedIn: false, reason: "the tab is at https://seller.shopee.co.id/account/signin?next=%2F" } });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the tab is at https://seller.shopee.co.id/account/signin?next=%2F)`);
    expect(fake.chrome.scripting.executeScript).toHaveBeenCalledTimes(1);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers failed_precondition when the tab it opened lands where the extension may not read (another host) — closed unread", async () => {
    const fake = fakeChrome({ landsAt: () => undefined });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage.startsWith(NOT_SIGNED_IN)).toBe(true);
    expect(fake.chrome.scripting.executeScript).not.toHaveBeenCalled();
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
  });

  it("answers failed_precondition — not signed in — with the reader's reason, leaving the person's tab open", async () => {
    const fake = fakeChrome({
      open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }],
      answer: { signedIn: false, reason: "the shop does not read (2 not login)" },
    });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the shop does not read (2 not login))`);
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers failed_precondition with Shopee's message when user_info refuses (a code other than 0)", async () => {
    fakeChrome({
      open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }],
      answer: { ...SIGNED_IN, user_info: { code: 2, message: "not login", data: { user_name: "toko.contoh" } } },
    });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (the account does not read (2 not login))`);
  });

  it("answers failed_precondition — not signed in to Seller Centre — when Seller Centre names no user", async () => {
    fakeChrome({
      open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }],
      answer: { ...SIGNED_IN, user_info: { code: 0, message: "", data: { user_name: "  " } } },
    });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.FailedPrecondition);
    expect(err?.rawMessage).toBe(`${NOT_SIGNED_IN} (Seller Centre names no user)`);
  });

  it("answers the username alone when shop_info gave no id and no name — both unset on the wire", async () => {
    fakeChrome({
      open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }],
      answer: { ...SIGNED_IN, shop_info: { data: { shop_id: undefined, name: " " } } },
    });

    const res = await client().shopUsername({});

    expect(res.username).toBe("toko.contoh");
    expect(res.shopId).toBeUndefined();
    expect(res.shopName).toBeUndefined();
  });

  it("answers internal when the reader gives nothing back", async () => {
    fakeChrome({ open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }], answer: undefined });

    expect((await errorOf(client().shopUsername({})))?.code).toBe(Code.Internal);
  });

  it("answers deadline_exceeded when the read in the person's tab outlasts the limit — the tab left open", async () => {
    orderReadLimits.timeoutMs = 30;
    const fake = fakeChrome({ open: [{ id: 6, url: "https://seller.shopee.co.id/", active: true }], readMs: 200 });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(err?.rawMessage).toBe("Seller Centre did not show the shop's account within 0.03 s");
    expect(fake.chrome.tabs.remove).not.toHaveBeenCalled();
  });

  it("answers deadline_exceeded when the tab it opened does not finish — closed, the listener gone", async () => {
    orderReadLimits.timeoutMs = 30;
    const fake = fakeChrome({ landsAt: () => null });

    const err = await errorOf(client().shopUsername({}));

    expect(err?.code).toBe(Code.DeadlineExceeded);
    expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41);
    expect(fake.listeners.size).toBe(0);
  });

  it("answers canceled when the caller cancels mid-read — the tab it opened closed", async () => {
    const fake = fakeChrome({ readMs: 300 });
    const abort = new AbortController();
    const call = errorOf(client().shopUsername({}, { signal: abort.signal }));

    await vi.waitFor(() => expect(fake.chrome.scripting.executeScript).toHaveBeenCalled());
    abort.abort();

    expect((await call)?.code).toBe(Code.Canceled);
    await vi.waitFor(() => expect(fake.chrome.tabs.remove).toHaveBeenCalledWith(41));
  });

  it("is limited as OrderInfo is — 30 s open to close", () => {
    expect(savedLimits.timeoutMs).toBe(30_000);
  });
});
