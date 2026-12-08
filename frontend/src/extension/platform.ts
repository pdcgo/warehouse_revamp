// WHERE THE EXTENSION MEETS CHROME — every `chrome.*` call of San Warehouse Extension goes through here.
//
// Each function first checks the API is really there: a Storybook story, a vitest run or a page opened as a plain
// tab has no extension context, and there each one answers "nothing" instead of throwing. `extensionPlatform` is an
// exported OBJECT (not loose functions) so a story can spy on the Open action and see it called with the window.
//
// ⚠ IMPORTS NOTHING: the SERVICE WORKER imports this file too (`extensionTabs`), and a service worker has no `window` —
// src/api/apiBase.ts reads `window.localStorage` when the module loads, so anything reaching it (servers.ts — where
// `draftUrl` lives for that reason) would stop the worker before it serves a call.

/** What every draft this extension pushes carries as its `source` — the web app's draft card names it
 *  ("Send By External Extension — san-warehouse-extension", ProductListExternal). */
export const EXTENSION_SOURCE = "san-warehouse-extension";

/** The `chrome` global when this page runs INSIDE the extension, else undefined. */
function extensionApi(): typeof chrome | undefined {
  const g = globalThis as { chrome?: typeof chrome };

  return g.chrome?.sidePanel !== undefined && g.chrome.runtime?.id !== undefined ? g.chrome : undefined;
}

/** The active tab of the side panel's window: its id, and its address when the extension may read it. */
export interface ActiveTab {
  id: number | undefined;
  url: string | undefined;
}

export const extensionPlatform = {
  /** Whether this page runs inside the extension (a popup or the side panel), not in a story or a plain tab. */
  inExtension(): boolean {
    return extensionApi() !== undefined;
  },

  /** The browser window this popup belongs to — read when the popup opens, so the Open click needs no `await`. */
  async currentWindowId(): Promise<number | undefined> {
    const api = extensionApi();

    if (!api) {
      return undefined;
    }

    const win = await api.windows.getCurrent();

    return win.id;
  },

  /**
   * Opens the side panel in that window. ⚠ CALL IT STRAIGHT FROM THE CLICK HANDLER: Chrome allows `sidePanel.open`
   * only on a user gesture, and an `await` before it ends the gesture. The promise is returned so the popup closes
   * itself AFTER Chrome took the call.
   */
  openSidePanel(windowId: number | undefined): Promise<void> {
    const api = extensionApi();

    if (!api || windowId === undefined) {
      return Promise.resolve();
    }

    return api.sidePanel.open({ windowId });
  },

  /** Closes the popup (a popup is a window of its own). */
  closeWindow(): void {
    if (extensionApi()) {
      window.close();
    }
  },

  /**
   * Asks Chrome for access to one site — `pattern` is `<scheme>://<host>/*`, inside the manifest's
   * `optional_host_permissions` — so the panel reaches a server saved in Settings without CORS, as it reaches the
   * build's. Answers whether Chrome granted it (at once, with no prompt, when it already had). ⚠ CALL IT STRAIGHT FROM
   * THE CLICK HANDLER: Chrome shows its prompt only on a user gesture, and an `await` before it ends the gesture.
   * Outside the extension there is no Chrome to ask: granted.
   */
  requestHostAccess(pattern: string): Promise<boolean> {
    const api = extensionApi();

    if (!api) {
      return Promise.resolve(true);
    }

    return api.permissions.request({ origins: [pattern] });
  },

  /** Reloads this extension page — the panel after a new API address: its transport was made with the old one. */
  reloadPage(): void {
    if (extensionApi()) {
      window.location.reload();
    }
  },

  /**
   * Follows the address of the active tab in THIS window — the side panel's window — and calls `onUrl` with it now
   * and on every switch or navigation. `undefined` when the tab is on a site the extension may not read (only the
   * hosts in the manifest's host_permissions show their address). Returns the unsubscribe.
   */
  watchActiveTabUrl(onUrl: (url: string | undefined) => void): () => void {
    return extensionPlatform.watchActiveTab((tab) => onUrl(tab?.url));
  },

  /**
   * `watchActiveTabUrl` with the tab's id beside its address — `undefined` when the window has no tab (or outside the
   * extension). The Penyelesaian tab follows a wallet page by its id (walletFilter/follow.tsx). Returns the unsubscribe.
   */
  watchActiveTab(onTab: (tab: ActiveTab | undefined) => void): () => void {
    const api = extensionApi();

    if (!api) {
      onTab(undefined);

      return () => {};
    }

    let windowId: number | undefined;

    const read = () => {
      void api.tabs.query({ active: true, currentWindow: true }).then((tabs) => {
        const tab = tabs[0];
        windowId = tab?.windowId;
        onTab(tab === undefined ? undefined : { id: tab.id, url: tab.url });
      });
    };

    const onActivated = (info: { windowId: number }) => {
      if (windowId === undefined || info.windowId === windowId) {
        read();
      }
    };
    const onUpdated = (tabId: number, change: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (tab.active && (windowId === undefined || tab.windowId === windowId) && change.url !== undefined) {
        onTab({ id: tabId, url: change.url });
      }
    };

    read();
    api.tabs.onActivated.addListener(onActivated);
    api.tabs.onUpdated.addListener(onUpdated);

    return () => {
      api.tabs.onActivated.removeListener(onActivated);
      api.tabs.onUpdated.removeListener(onUpdated);
    };
  },

  /**
   * Sends `message` to the content scripts in tab `tabId`'s top frame (chrome.tabs.sendMessage — needs no permission)
   * and answers their reply; `undefined` when none answers — no content script there (another page, a tab loaded before
   * the extension was) — or outside the extension.
   */
  async askTab(tabId: number, message: unknown): Promise<unknown> {
    const api = extensionApi();

    if (!api) {
      return undefined;
    }

    return api.tabs.sendMessage(tabId, message, { frameId: 0 }).catch(() => undefined);
  },

  /**
   * Calls `listener` with each message this extension's content scripts send (chrome.runtime.sendMessage) and the id of
   * the tab that sent it (`sender.tab.id`). Returns the unsubscribe. Outside the extension: never called.
   */
  onTabMessage(listener: (message: unknown, senderTabId: number | undefined) => void): () => void {
    const api = extensionApi();

    if (!api) {
      return () => {};
    }

    const onMessage = (message: unknown, sender: chrome.runtime.MessageSender) => {
      if (sender.id === api.runtime.id) {
        listener(message, sender.tab?.id);
      }

      return false;
    };

    api.runtime.onMessage.addListener(onMessage);

    return () => api.runtime.onMessage.removeListener(onMessage);
  },
};

/**
 * WHAT THE EXTENSION'S PAGES KEEP IN THIS BROWSER — `chrome.storage.local` (the manifest's `storage` permission), text
 * by key: the side panel's shop memory (pages/sidepanel/shopMemory.ts — which of our shops a Seller Centre shop is).
 * `extensionLocalStore` is Chrome's — an exported OBJECT, so a story spies on its methods — and a unit test hands the
 * code a fake (localStoreFake.ts, beside this file). Outside the extension (a story, a test, a plain tab) nothing is
 * kept: a read answers undefined, a write does nothing. A value that is not text reads as undefined.
 */
export interface LocalStore {
  get(key: string): Promise<string | undefined>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Chrome's `LocalStore` — for the extension's pages. */
export const extensionLocalStore: LocalStore = {
  async get(key) {
    const api = extensionApi();

    if (!api) {
      return undefined;
    }

    const items = await api.storage.local.get(key);
    const value = items[key];

    return typeof value === "string" ? value : undefined;
  },

  async set(key, value) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    await api.storage.local.set({ [key]: value });
  },

  async remove(key) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    await api.storage.local.remove(key);
  },
};

/**
 * The Chrome calls of the wallet page's ISOLATED-world bridge (walletFilter/bridge.ts — Penyelesaian follows the page's
 * filter, penyelesaian-lists-shopees-income): a CONTENT SCRIPT, where only `chrome.runtime` is there. `walletPageRuntime`
 * is Chrome's; a unit test hands the bridge a fake.
 */
export interface WalletPageRuntime {
  /** Tells the extension's pages (the side panel) — none listening, or a closed panel, is not an error. */
  send(message: unknown): void;
  /** Calls `answer` with each message the extension sends this tab (chrome.tabs.sendMessage); what it returns — when
   *  not undefined — is the reply. Returns the stop. */
  onTabMessage(answer: (message: unknown) => unknown): () => void;
}

/** The `chrome` global in one of this extension's CONTENT SCRIPTS (or its pages), else undefined — a page script, a test. */
function contentScriptApi(): typeof chrome | undefined {
  const g = globalThis as { chrome?: typeof chrome };

  return g.chrome?.runtime?.id !== undefined ? g.chrome : undefined;
}

/** Chrome's `WalletPageRuntime` — for the wallet page's bridge. Outside the extension it does nothing. */
export const walletPageRuntime: WalletPageRuntime = {
  send(message) {
    const api = contentScriptApi();

    if (!api) {
      return;
    }

    try {
      // No panel open → "Receiving end does not exist": nothing to tell, nothing to show on the page's console.
      void api.runtime.sendMessage(message).catch(() => undefined);
    } catch {
      // The extension was reloaded: this page's old script is cut off from it until the page loads again.
    }
  },

  onTabMessage(answer) {
    const api = contentScriptApi();

    if (!api) {
      return () => {};
    }

    const onMessage = (message: unknown, _sender: chrome.runtime.MessageSender, sendResponse: (response?: unknown) => void) => {
      const reply = answer(message);

      if (reply !== undefined) {
        sendResponse(reply);
      }

      return false;
    };

    api.runtime.onMessage.addListener(onMessage);

    return () => api.runtime.onMessage.removeListener(onMessage);
  },
};

/**
 * A tab the SERVICE WORKER opens in the background to read a page, then closes — the seam `ShopeeOrderService.OrderInfo`
 * reads through (services/shopeeOrder.ts; owner: *"open new tab and get the data and close it"*). `extensionTabs` is
 * Chrome's; a story hands the routes a fake one, a unit test fakes the `chrome` global under `extensionTabs`.
 */
export interface BackgroundTabs {
  /** Opens `url` in a NEW tab of the last-focused browser window, NOT active — the person's focus stays where it is (Chrome
   *  still shows the tab in the strip while it is open: a hidden tab does not exist). Answers its id. */
  open(url: string): Promise<number>;
  /** The tab ALREADY showing `url` — the same address, its `#hash` aside — an active one (a window's visible tab) first,
   *  else the first found; `undefined` when none does. A `url` ending in `/*` is a whole SITE, as a manifest match
   *  pattern writes it: any tab whose address starts with the part before the `*` (`https://seller.shopee.co.id/*` — any
   *  Seller Centre page). Only the hosts in the manifest's host_permissions show their address, so only such a tab is
   *  ever found (ExtractOrderList reads the list where the person has it open; ShopUsername any Seller Centre page). */
  find(url: string): Promise<number | undefined>;
  /** Waits until the tab has finished loading (`status: "complete"`) and answers the address it landed on — `undefined`
   *  for a site the extension may not read (a login page on another host). Rejects with `signal`'s reason if it
   *  aborts first. The listener is removed either way. */
  loaded(tabId: number, signal: AbortSignal): Promise<string | undefined>;
  /** Runs `reader(arg)` in the tab's page (`chrome.scripting.executeScript` — the function is SERIALISED: it may use
   *  nothing from outside its own body, and `arg` crosses as a plain value) and answers what it returned (awaited). */
  run<A, T>(tabId: number, reader: (arg: A) => T | Promise<T>, arg: A): Promise<T | undefined>;
  /** Closes the tab — quietly when it is already gone (the person closed it). */
  close(tabId: number): Promise<void>;
}

/** Chrome's `BackgroundTabs` — for the service worker. Outside the extension there is no Chrome: opening refuses. */
export const extensionTabs: BackgroundTabs = {
  async open(url) {
    const api = extensionApi();

    if (!api) {
      throw new Error("no Chrome here to open a tab in (a story, a test or a plain page)");
    }

    // A NORMAL window (never a popup or the devtools); none focused yet → Chrome's current window.
    const win = await api.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => undefined);
    const tab = await api.tabs.create({ url, active: false, windowId: win?.id });

    if (tab.id === undefined) {
      throw new Error("Chrome opened a tab with no id");
    }

    return tab.id;
  },

  async find(url) {
    const api = extensionApi();

    if (!api) {
      return undefined;
    }

    const address = (href: string) => href.split("#")[0];
    // `https://<host>/*`: any page of that site — else that one address.
    const site = url.endsWith("/*") ? url.slice(0, -1) : undefined;
    const want = address(url);
    const shows = (href: string) => (site !== undefined ? href.startsWith(site) : address(href) === want);
    const showing = (await api.tabs.query({})).filter((tab) => tab.id !== undefined && tab.url !== undefined && shows(tab.url));

    return (showing.find((tab) => tab.active) ?? showing[0])?.id;
  },

  loaded(tabId, signal) {
    const api = extensionApi();

    if (!api) {
      return Promise.reject(new Error("no Chrome here to watch a tab in"));
    }

    return new Promise((resolve, reject) => {
      if (signal.aborted) {
        reject(signal.reason);

        return;
      }

      const stop = () => {
        api.tabs.onUpdated.removeListener(onUpdated);
        signal.removeEventListener("abort", onAbort);
      };
      const onUpdated = (id: number, change: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
        if (id === tabId && change.status === "complete") {
          stop();
          resolve(tab.url);
        }
      };
      const onAbort = () => {
        stop();
        reject(signal.reason);
      };

      api.tabs.onUpdated.addListener(onUpdated);
      signal.addEventListener("abort", onAbort);
    });
  },

  async run<A, T>(tabId: number, reader: (arg: A) => T | Promise<T>, arg: A) {
    const api = extensionApi();

    if (!api) {
      throw new Error("no Chrome here to run a reader in");
    }

    const [first] = await api.scripting.executeScript({ target: { tabId }, func: reader, args: [arg] });

    return first?.result as T | undefined;
  },

  async close(tabId) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    await api.tabs.remove(tabId).catch(() => undefined);
  },
};

/**
 * The Chrome calls of the DEV copy's San Remote link (sanRemote/hubLink.ts, the-dev-copy-carries-san-remote) — ours;
 * San Remote's own modules, used from the submodule as they are, call `chrome.*` themselves. `hubChrome` is Chrome's; a
 * unit test hands the link a fake.
 */
export interface HubChrome {
  /** This build's manifest version — what the hub lists as the browser's extension version. */
  version(): string;
  /** Calls `wake` every `periodMinutes`, even after Chrome stopped the idle worker (an alarm wakes it). ⚠ Call it at
   *  the worker's TOP LEVEL: only a listener added on the script's first run hears the alarm that woke it. */
  every(alarm: string, periodMinutes: number, wake: () => void): void;
  /** Calls `changed` when one of `keys` changes in chrome.storage.local (San Remote's settings). */
  onLocalChange(keys: readonly string[], changed: () => void): void;
}

/** Chrome's `HubChrome` — for the dev copy's service worker. Outside the extension it does nothing. */
export const hubChrome: HubChrome = {
  version() {
    return extensionApi()?.runtime.getManifest().version ?? "";
  },

  every(alarm, periodMinutes, wake) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    api.alarms.onAlarm.addListener((fired) => {
      if (fired.name === alarm) wake();
    });
    void api.alarms.create(alarm, { periodInMinutes: periodMinutes });
  },

  onLocalChange(keys, changed) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    api.storage.onChanged.addListener((changes, area) => {
      if (area === "local" && keys.some((key) => key in changes)) changed();
    });
  },
};
