// WHERE THE EXTENSION MEETS CHROME — every `chrome.*` call of San Warehouse Extension goes through here.
//
// Each function first checks the API is really there: a Storybook story, a vitest run or a page opened as a plain
// tab has no extension context, and there each one answers "nothing" instead of throwing. `extensionPlatform` is an
// exported OBJECT (not loose functions) so a story can spy on a call — the panel's ⚙ opening the settings page, a
// reload — and see it made.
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

/** The side panel's tab — the one the toolbar icon was clicked on: its id, and its address when the extension may read
 *  it (only the hosts in the manifest's host_permissions show theirs). */
export interface PanelTab {
  id: number | undefined;
  url: string | undefined;
}

// THE PANEL BELONGS TO ITS TAB (the-side-panel-belongs-to-the-tab-it-was-opened-on, owner B, 2026-12-11): the toolbar
// icon (the-icon-opens-the-panel-and-settings-is-the-extensions-page, owner C, 2026-12-12 — no popup) turns the panel on
// for the tab it was clicked on ONLY (`sidePanel.setOptions({tabId, path, enabled: true})`), the window-wide panel stays
// off (the service worker, entries/background/main.ts), so another tab shows none and coming back shows it again. The
// panel learns WHICH tab is its own from its address: the tab rides in the path's query, `sidepanel.html?tab=<id>`.

/** The side panel's page — the manifest's side_panel.default_path. */
export const SIDE_PANEL_PAGE = "sidepanel.html";

/** The side panel's address for tab `tabId`: its page, the tab in the query. */
export function panelPathFor(tabId: number): string {
  return `${SIDE_PANEL_PAGE}?tab=${tabId}`;
}

/** The tab a side panel belongs to, read from its address's query (`?tab=<id>`, panelPathFor) — `undefined` when it
 *  names none, or not as a whole non-negative number (a panel Chrome opened without our path). */
export function panelTabOf(search: string): number | undefined {
  const raw = new URLSearchParams(search).get("tab");

  return raw !== null && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

/** This page's own tab when it is the side panel (its address names one), else `undefined`. */
function ownPanelTab(): number | undefined {
  const where = (globalThis as { location?: { search?: string } }).location;

  return panelTabOf(where?.search ?? "");
}

/** The tabs whose side panel is open, from Chrome's list of the extension's open side panels
 *  (`runtime.getContexts`): each one's address names its tab (panelPathFor) — Chrome itself reads its `tabId` as -1. */
export function openPanelTabs(contexts: readonly { documentUrl?: string }[]): number[] {
  return contexts.flatMap((context) => {
    if (context.documentUrl === undefined) {
      return [];
    }

    let search: string;

    try {
      search = new URL(context.documentUrl).search;
    } catch {
      return [];
    }

    const tab = panelTabOf(search);

    return tab === undefined ? [] : [tab];
  });
}

export const extensionPlatform = {
  /** Whether this page runs inside the extension (the side panel or the settings page), not in a story or a plain tab. */
  inExtension(): boolean {
    return extensionApi() !== undefined;
  },

  /**
   * Opens the side panel on that TAB only: turns it on for the tab, its address naming the tab (`panelPathFor`), and
   * opens it — both called at once, in that order (Chrome takes them in order). ⚠ CALL IT STRAIGHT FROM THE CLICK
   * HANDLER: Chrome allows `sidePanel.open` only on a user gesture, and an `await` before it ends the gesture. The
   * promise settles once Chrome took both calls.
   */
  openSidePanel(tabId: number | undefined): Promise<void> {
    const api = extensionApi();

    if (!api || tabId === undefined) {
      return Promise.resolve();
    }

    const turnedOn = api.sidePanel.setOptions({ tabId, path: panelPathFor(tabId), enabled: true });
    const opened = api.sidePanel.open({ tabId });

    return Promise.all([turnedOn, opened]).then(() => undefined);
  },

  /**
   * THE TOOLBAR ICON, clicked on tab `tabId` (the service worker's `action.onClicked` —
   * the-icon-opens-the-panel-and-settings-is-the-extensions-page): that tab's panel opens (`openSidePanel`), or, when
   * it is open already, closes — the icon toggles the tab's panel; another tab's panel is never touched.
   *
   * Whether it is open is CHROME's own list of the extension's open side panels (`runtime.getContexts`, `openPanelTabs`),
   * asked FIRST — in the same tick as the open — so it answers for the moment before this click. Not a list the worker
   * keeps from `sidePanel.onOpened` / `onClosed`: Chrome stops an idle worker after ~30 s, such a list comes back empty,
   * and a click on an open panel would then do nothing (seen in Chromium: the worker stopped, the click left the panel
   * open). ⚠ CALL IT STRAIGHT FROM THE CLICK HANDLER: `open` needs the click's gesture, so it is called on EVERY click
   * (on an open panel it does nothing) and the close — which needs no gesture — follows once Chrome answered.
   */
  toggleSidePanel(tabId: number | undefined): Promise<void> {
    const api = extensionApi();

    if (!api || tabId === undefined) {
      return Promise.resolve();
    }

    const before = api.runtime.getContexts({ contextTypes: ["SIDE_PANEL"] });
    const opened = extensionPlatform.openSidePanel(tabId);

    return Promise.all([before, opened]).then(async ([contexts]) => {
      if (openPanelTabs(contexts).includes(tabId)) {
        await api.sidePanel.close({ tabId });
      }
    });
  },

  /**
   * Opens the extension's SETTINGS PAGE (manifest `options_ui`: options.html, in a tab) — the panel's ⚙. One already
   * open comes to the front, never a second (Chrome's `runtime.openOptionsPage`). Outside the extension: nothing.
   */
  openSettingsPage(): Promise<void> {
    const api = extensionApi();

    if (!api) {
      return Promise.resolve();
    }

    return api.runtime.openOptionsPage();
  },

  /**
   * Turns the WINDOW-WIDE panel off — the manifest's default_path is never a panel of its own: a tab shows the panel
   * only once Open turned it on there. The service worker calls it at install and at each browser start.
   */
  turnOffWindowPanel(): Promise<void> {
    const api = extensionApi();

    if (!api) {
      return Promise.resolve();
    }

    return api.sidePanel.setOptions({ enabled: false });
  },

  /**
   * Asks Chrome for access to one site — `pattern` is `<scheme>://<host>/*`, inside the manifest's
   * `optional_host_permissions` — so the panel reaches a server saved on the settings page without CORS, as it reaches
   * the build's. Answers whether Chrome granted it (at once, with no prompt, when it already had). ⚠ CALL IT STRAIGHT
   * FROM THE CLICK HANDLER: Chrome shows its prompt only on a user gesture, and an `await` before it ends the gesture.
   * Outside the extension there is no Chrome to ask: granted.
   */
  requestHostAccess(pattern: string): Promise<boolean> {
    const api = extensionApi();

    if (!api) {
      return Promise.resolve(true);
    }

    return api.permissions.request({ origins: [pattern] });
  },

  /** Reloads this extension page — its transport and its sign-in were made at load: the settings page after it saved a
   *  new API address, the side panel when the settings page signed out or saved one (sharedStore.ts). */
  reloadPage(): void {
    if (extensionApi()) {
      window.location.reload();
    }
  },

  /**
   * Follows the address of the panel's OWN tab (its address names it — `panelPathFor`) and calls `onUrl` with it now
   * and each time that tab loads another page. `undefined` while the tab is on a site the extension may not read (only
   * the hosts in the manifest's host_permissions show their address). Returns the unsubscribe.
   */
  watchPanelTabUrl(onUrl: (url: string | undefined) => void): () => void {
    return extensionPlatform.watchPanelTab((tab) => onUrl(tab?.url));
  },

  /**
   * `watchPanelTabUrl` with the tab's id beside its address — `undefined` when this page names no tab (or outside the
   * extension). Only ITS tab counts: another tab coming to the front changes nothing (that tab shows no panel), and
   * this tab moving to another page — another site too — is followed, so the panel reads the new page. The Penyelesaian
   * tab follows a wallet page by its id (walletFilter/follow.tsx). Returns the unsubscribe.
   */
  watchPanelTab(onTab: (tab: PanelTab | undefined) => void, tabId: number | undefined = ownPanelTab()): () => void {
    const api = extensionApi();

    if (!api || tabId === undefined) {
      onTab(undefined);

      return () => {};
    }

    let live = true;
    // The address last told — a change that leaves it as it was (a title, a status) tells nothing.
    let told: { url: string | undefined } | undefined;
    const tell = (url: string | undefined) => {
      if (live && (told === undefined || told.url !== url)) {
        told = { url };
        onTab({ id: tabId, url });
      }
    };

    // The tab now — unless a move already told a newer address while this was on its way.
    void api.tabs.get(tabId).then(
      (tab) => {
        if (told === undefined) tell(tab.url);
      },
      () => {
        if (told === undefined) tell(undefined);
      },
    );

    // A move of its tab: the new address (`url` — given only for a site the extension may read), or, loading a site it
    // may not read, none (`status` changes, `tab.url` left out).
    const onUpdated = (id: number, change: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (id === tabId && (change.url !== undefined || change.status !== undefined)) {
        tell(change.url ?? tab.url);
      }
    };

    api.tabs.onUpdated.addListener(onUpdated);

    return () => {
      live = false;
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
 * WHAT THE SIDE PANEL KEEPS UNTIL THE BROWSER CLOSES — `chrome.storage.session`, the same `LocalStore` shape: the buyer
 * details CS typed on an order card that has no draft yet (pages/sidepanel/buyerEntry.ts,
 * the-panel-fills-in-the-buyer-by-hand) — kept while the panel closes and opens again, gone when the browser closes.
 * Chrome's own, as `extensionLocalStore` is: an exported OBJECT a story spies on, a fake (localStoreFake.ts) in a unit
 * test; outside the extension a read answers undefined and a write does nothing. A value that is not text reads as
 * undefined.
 */
export const extensionSessionStore: LocalStore = {
  async get(key) {
    const api = extensionApi();

    if (!api) {
      return undefined;
    }

    const items = await api.storage.session.get(key);
    const value = items[key];

    return typeof value === "string" ? value : undefined;
  },

  async set(key, value) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    await api.storage.session.set({ [key]: value });
  },

  async remove(key) {
    const api = extensionApi();

    if (!api) {
      return;
    }

    await api.storage.session.remove(key);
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
