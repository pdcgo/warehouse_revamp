import { afterEach, describe, expect, it, vi } from "vitest";

import { extensionPlatform, panelPathFor, panelTabOf } from "./platform";
import type { PanelTab } from "./platform";

// THE SIDE PANEL BELONGS TO ITS TAB (the-side-panel-belongs-to-the-tab-it-was-opened-on, owner B): platform.ts's seams
// over a fake `chrome` global, in the order Chrome sees the calls — the popup's Open turns the panel on for ITS tab and
// opens it there (both called at once, no `await` before `open`); the service worker's window-wide panel off; the panel
// reading its own tab from its address and following only that tab.

type Listener = (...args: never[]) => void;

class FakeEvent<T extends Listener> {
  readonly listeners = new Set<T>();
  addListener(l: T) {
    this.listeners.add(l);
  }
  removeListener(l: T) {
    this.listeners.delete(l);
  }
  emit(...args: Parameters<T>) {
    for (const l of [...this.listeners]) l(...args);
  }
}

type Updated = (tabId: number, change: { url?: string; status?: string; title?: string }, tab: { id: number; url?: string }) => void;
type FakeTab = { id: number; windowId: number; active: boolean; url?: string };

/** A `chrome` global as an extension page sees it: every sidePanel / tabs call logged in order. */
function fakeChrome(tabs: Record<number, string | undefined> = {}) {
  const calls: string[] = [];
  const onUpdated = new FakeEvent<Updated>();
  const api = {
    runtime: { id: "swx-test" },
    sidePanel: {
      setOptions: (options: object) => {
        calls.push(`setOptions ${JSON.stringify(options)}`);

        return Promise.resolve();
      },
      open: (options: object) => {
        calls.push(`open ${JSON.stringify(options)}`);

        return Promise.resolve();
      },
    },
    tabs: {
      query: async (info: object) => {
        calls.push(`query ${JSON.stringify(info)}`);

        return [{ id: 31, windowId: 2, active: true }];
      },
      get: async (tabId: number): Promise<FakeTab> => {
        calls.push(`get ${tabId}`);

        if (!(tabId in tabs)) throw new Error(`No tab with id: ${tabId}.`);

        return { id: tabId, windowId: 2, active: true, url: tabs[tabId] };
      },
      onUpdated,
    },
  };

  return { api, calls, onUpdated };
}

/** Lets every pending promise settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the panel's address names its tab", () => {
  it("panelPathFor puts the tab in the side panel page's query, and panelTabOf reads it back", () => {
    expect(panelPathFor(1692890201)).toBe("sidepanel.html?tab=1692890201");
    expect(panelTabOf("?tab=1692890201")).toBe(1692890201);
    expect(panelTabOf(new URL(`chrome-extension://abc/${panelPathFor(7)}`).search)).toBe(7);
    expect(panelTabOf("?lang=id&tab=0")).toBe(0);
  });

  it("panelTabOf reads no tab from an address naming none, or not as a whole number", () => {
    for (const search of ["", "?", "?tab=", "?tab=abc", "?tab=-3", "?tab=1.5", "?tab=12x", "?other=4"]) {
      expect(panelTabOf(search)).toBeUndefined();
    }
  });
});

describe("the popup's Open — the panel for ITS tab only", () => {
  it("reads the tab the popup was opened on: the active tab of the popup's window", async () => {
    const chrome = fakeChrome();
    vi.stubGlobal("chrome", chrome.api);

    await expect(extensionPlatform.currentTabId()).resolves.toBe(31);
    expect(chrome.calls).toEqual(['query {"active":true,"currentWindow":true}']);
  });

  it("turns the panel on for that tab (its address naming the tab) and opens it there — both before any await", async () => {
    const chrome = fakeChrome();
    vi.stubGlobal("chrome", chrome.api);

    const done = extensionPlatform.openSidePanel(31);

    // Called synchronously, in this order: Chrome allows `open` only inside the click's gesture.
    expect(chrome.calls).toEqual([
      'setOptions {"tabId":31,"path":"sidepanel.html?tab=31","enabled":true}',
      'open {"tabId":31}',
    ]);
    await expect(done).resolves.toBeUndefined();
  });

  it("waits for BOTH calls before the popup may close", async () => {
    const chrome = fakeChrome();
    let opened!: () => void;
    chrome.api.sidePanel.open = () => new Promise<void>((resolve) => (opened = resolve));
    vi.stubGlobal("chrome", chrome.api);
    let closed = false;

    void extensionPlatform.openSidePanel(31).then(() => (closed = true));
    await settle();
    expect(closed).toBe(false);

    opened();
    await settle();
    expect(closed).toBe(true);
  });

  it("does nothing with no tab known, or outside the extension", async () => {
    const chrome = fakeChrome();
    vi.stubGlobal("chrome", chrome.api);

    await extensionPlatform.openSidePanel(undefined);
    expect(chrome.calls).toEqual([]);

    vi.unstubAllGlobals();
    await expect(extensionPlatform.openSidePanel(31)).resolves.toBeUndefined();
    await expect(extensionPlatform.currentTabId()).resolves.toBeUndefined();
  });
});

describe("the window-wide panel is off", () => {
  it("turnOffWindowPanel turns off the panel of no tab — the manifest's default_path is never shown by itself", async () => {
    const chrome = fakeChrome();
    vi.stubGlobal("chrome", chrome.api);

    await extensionPlatform.turnOffWindowPanel();
    expect(chrome.calls).toEqual(['setOptions {"enabled":false}']);
  });
});

describe("the panel follows its OWN tab", () => {
  it("reads its tab now, then each page that tab loads — a readable address, or none for a site it may not read", async () => {
    const chrome = fakeChrome({ 31: "https://seller.shopee.co.id/portal/sale/order" });
    vi.stubGlobal("chrome", chrome.api);
    const seen: (PanelTab | undefined)[] = [];

    const stop = extensionPlatform.watchPanelTab((tab) => seen.push(tab), 31);
    await settle();
    expect(chrome.calls).toEqual(["get 31"]);
    expect(seen).toEqual([{ id: 31, url: "https://seller.shopee.co.id/portal/sale/order" }]);

    // The list → an order in the same tab (an address change).
    chrome.onUpdated.emit(31, { url: "https://seller.shopee.co.id/portal/sale/order/123" }, { id: 31, url: "https://seller.shopee.co.id/portal/sale/order/123" });
    // Elsewhere: a site the extension may not read — Chrome tells the load, no address.
    chrome.onUpdated.emit(31, { status: "loading" }, { id: 31 });
    // A title or a finished load at the same address tells nothing new.
    chrome.onUpdated.emit(31, { title: "Elsewhere" }, { id: 31 });
    chrome.onUpdated.emit(31, { status: "complete" }, { id: 31 });

    expect(seen).toEqual([
      { id: 31, url: "https://seller.shopee.co.id/portal/sale/order" },
      { id: 31, url: "https://seller.shopee.co.id/portal/sale/order/123" },
      { id: 31, url: undefined },
    ]);

    stop();
    expect(chrome.onUpdated.listeners.size).toBe(0);
  });

  it("another tab's moves change nothing — that tab shows no panel", async () => {
    const chrome = fakeChrome({ 31: "https://seller.shopee.co.id/portal/sale/order" });
    vi.stubGlobal("chrome", chrome.api);
    const seen: (PanelTab | undefined)[] = [];

    const stop = extensionPlatform.watchPanelTab((tab) => seen.push(tab), 31);
    await settle();
    chrome.onUpdated.emit(44, { url: "https://seller.shopee.co.id/portal/finance/income" }, { id: 44, url: "https://seller.shopee.co.id/portal/finance/income" });
    chrome.onUpdated.emit(44, { status: "loading" }, { id: 44 });

    expect(seen).toEqual([{ id: 31, url: "https://seller.shopee.co.id/portal/sale/order" }]);
    stop();
  });

  it("takes its tab from its own address (`?tab=<id>`) — and a move told before the first read is not overwritten by it", async () => {
    const chrome = fakeChrome({ 31: "https://seller.shopee.co.id/" });
    let answer!: (tab: FakeTab) => void;
    chrome.api.tabs.get = (tabId: number) => {
      chrome.calls.push(`get ${tabId}`);

      return new Promise<FakeTab>((resolve) => (answer = resolve));
    };
    vi.stubGlobal("chrome", chrome.api);
    vi.stubGlobal("location", { search: "?tab=31" });
    const seen: (PanelTab | undefined)[] = [];

    const stop = extensionPlatform.watchPanelTab((tab) => seen.push(tab));
    expect(chrome.calls).toEqual(["get 31"]);
    chrome.onUpdated.emit(31, { url: "https://seller.shopee.co.id/portal/sale/order" }, { id: 31, url: "https://seller.shopee.co.id/portal/sale/order" });
    answer({ id: 31, windowId: 2, active: true, url: "https://seller.shopee.co.id/" });
    await settle();

    expect(seen).toEqual([{ id: 31, url: "https://seller.shopee.co.id/portal/sale/order" }]);
    stop();
  });

  it("a tab gone before the first read: no address", async () => {
    const chrome = fakeChrome({});
    vi.stubGlobal("chrome", chrome.api);
    const seen: (PanelTab | undefined)[] = [];

    const stop = extensionPlatform.watchPanelTab((tab) => seen.push(tab), 31);
    await settle();

    expect(seen).toEqual([{ id: 31, url: undefined }]);
    stop();
  });

  it("an address naming no tab, or no extension: no tab, nothing watched", async () => {
    const chrome = fakeChrome({ 31: "https://seller.shopee.co.id/" });
    vi.stubGlobal("chrome", chrome.api);
    vi.stubGlobal("location", { search: "" });
    const seen: (PanelTab | undefined)[] = [];

    extensionPlatform.watchPanelTab((tab) => seen.push(tab))();
    expect(seen).toEqual([undefined]);
    expect(chrome.calls).toEqual([]);
    expect(chrome.onUpdated.listeners.size).toBe(0);

    vi.unstubAllGlobals();
    const urls: (string | undefined)[] = [];
    extensionPlatform.watchPanelTabUrl((url) => urls.push(url))();
    expect(urls).toEqual([undefined]);
  });

  it("stops telling once unsubscribed — a first read landing after the stop is dropped", async () => {
    const chrome = fakeChrome({ 31: "https://seller.shopee.co.id/" });
    vi.stubGlobal("chrome", chrome.api);
    const seen: (PanelTab | undefined)[] = [];

    extensionPlatform.watchPanelTab((tab) => seen.push(tab), 31)();
    await settle();

    expect(seen).toEqual([]);
  });
});
