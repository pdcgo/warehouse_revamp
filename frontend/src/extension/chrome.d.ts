// THE CHROME EXTENSION APIS SAN WAREHOUSE EXTENSION USES — and only those.
//
// No `@types/chrome` package: node_modules is shared with the web app, its builders and the tester, and the extension
// calls a handful of functions. Each one is declared here as Chrome documents it; a new call adds its line here. The
// web app never calls `chrome.*` (it never imports src/extension/), and every call in the extension goes through
// `platform.ts`, which first checks the API is really there — a story or a plain tab has no extension context.
declare namespace chrome {
  namespace events {
    interface Event<T extends (...args: never[]) => unknown> {
      addListener(callback: T): void;
      removeListener(callback: T): void;
    }
  }

  namespace runtime {
    const id: string | undefined;
    const onInstalled: chrome.events.Event<(details: { reason: string }) => void>;
    /** The browser started with this extension's profile — the service worker turns the window-wide panel off again. */
    const onStartup: chrome.events.Event<() => void>;

    // The ports @wargasipil/connectrpc-service-worker carries the extension's own Connect calls over (the side panel →
    // the service worker). Only the package calls these — never the extension's code — but the package reads the global
    // `chrome.runtime` through its own types, which these must match (else tsc refuses its source: TS2352).
    interface MessageSender {
      id?: string;
      url?: string;
      origin?: string;
      frameId?: number;
      documentId?: string;
      tab?: chrome.tabs.Tab;
    }
    interface Port {
      readonly name: string;
      readonly sender?: MessageSender;
      postMessage(message: unknown): void;
      disconnect(): void;
      readonly onMessage: chrome.events.Event<(message: unknown, port: Port) => void>;
      readonly onDisconnect: chrome.events.Event<(port: Port) => void>;
    }
    /** Set while an `onDisconnect` listener runs, when the port broke. */
    const lastError: { message?: string } | undefined;
    function connect(extensionId?: string | { name?: string }, connectInfo?: { name?: string }): Port;
    const onConnect: chrome.events.Event<(port: Port) => void>;
    /** `version` — the dev copy's San Remote link tells the hub which build attached. */
    function getManifest(): { version: string; message_serialization?: string };

    // One-off messages — the wallet page's bridge (a content script) tells the side panel each new filter of the page,
    // and answers the panel's ask (walletFilter/, through platform.ts). Rejects when nothing listens.
    function sendMessage(message: unknown): Promise<unknown>;
    /** Opens the manifest's options page (`options_ui`, `open_in_tab`: in a tab) — one already open comes to the front,
     *  never a second. The panel's ⚙ (the-icon-opens-the-panel-and-settings-is-the-extensions-page). */
    function openOptionsPage(): Promise<void>;
    /** One open page of this extension (Chrome 116+) — a side panel's `documentUrl` is the path its tab's options gave
     *  it (`sidepanel.html?tab=<id>`), while its `tabId` reads -1. */
    interface ExtensionContext {
      contextType: "TAB" | "POPUP" | "BACKGROUND" | "OFFSCREEN_DOCUMENT" | "SIDE_PANEL" | "DEVELOPER_TOOLS";
      contextId: string;
      documentUrl?: string;
      tabId: number;
      windowId: number;
    }
    /** The extension's pages open NOW — the toolbar icon asks which side panels are (platform.ts `toggleSidePanel`). */
    function getContexts(filter: { contextTypes?: ExtensionContext["contextType"][] }): Promise<ExtensionContext[]>;
    /** A message from this extension's content scripts (`sender.tab` set) or pages; `sendResponse` replies to a
     *  `tabs.sendMessage` / `runtime.sendMessage`. */
    const onMessage: chrome.events.Event<
      (message: unknown, sender: MessageSender, sendResponse: (response?: unknown) => void) => boolean | undefined
    >;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/sidePanel
  namespace sidePanel {
    /** Opens the panel — ONLY in answer to a user gesture (a click), never after an `await`. With `tabId`, the panel
     *  that tab's options name (setOptions). */
    function open(options: { windowId?: number; tabId?: number }): Promise<void>;
    function setPanelBehavior(behavior: { openPanelOnActionClick?: boolean }): Promise<void>;
    /** With `tabId`: that tab's own panel (its page, on or off) — kept while the tab lives, whatever it loads. Without:
     *  the window-wide panel, which every tab with no options of its own shows. */
    function setOptions(options: { tabId?: number; path?: string; enabled?: boolean }): Promise<void>;
    /** Closes the panel — with `tabId`, that tab's own (Chrome 141+). Needs no user gesture. */
    function close(options: { windowId?: number; tabId?: number }): Promise<void>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/action — the toolbar icon. The manifest names no
  // `default_popup`, so a click on it is `onClicked` in the service worker, with the tab it was clicked on.
  namespace action {
    const onClicked: chrome.events.Event<(tab: chrome.tabs.Tab) => void>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/permissions — needs no permission of its own; asks only
  // for what the manifest lists as optional (`optional_host_permissions`), and only on a user gesture.
  namespace permissions {
    function request(permissions: { origins?: string[]; permissions?: string[] }): Promise<boolean>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/windows — needs no permission.
  namespace windows {
    interface Window {
      id?: number;
    }
    /** The window the person used last — the service worker opens its background tab there. */
    function getLastFocused(queryOptions?: { windowTypes?: ("normal" | "popup" | "panel" | "app" | "devtools")[] }): Promise<Window>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/tabs — `query`, `create`, `remove` and the events need no
  // permission; a tab's `url` is filled only for a site the extension holds a host permission for (seller.shopee.co.id),
  // which is why the manifest asks for that host and not for `tabs`.
  namespace tabs {
    interface Tab {
      id?: number;
      windowId: number;
      active: boolean;
      url?: string;
      /** "loading" or "complete". */
      status?: string;
    }
    interface TabChangeInfo {
      url?: string;
      status?: string;
    }
    function query(queryInfo: { active?: boolean; currentWindow?: boolean; lastFocusedWindow?: boolean; windowId?: number }): Promise<Tab[]>;
    /** One tab — the side panel reads its own tab's address (platform.ts `watchPanelTab`). Rejects when it is gone. */
    function get(tabId: number): Promise<Tab>;
    /** Opens a tab — `active: false` leaves the person's focus where it is. */
    function create(createProperties: { url?: string; active?: boolean; windowId?: number }): Promise<Tab>;
    function remove(tabId: number): Promise<void>;
    /** Sends a message to the tab's content scripts (`frameId` 0: the top frame only) and answers their reply; rejects
     *  when none listens. Needs no permission. */
    function sendMessage(tabId: number, message: unknown, options?: { frameId?: number }): Promise<unknown>;
    const onUpdated: chrome.events.Event<(tabId: number, changeInfo: TabChangeInfo, tab: Tab) => void>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/scripting — the `scripting` permission (no install
  // warning) plus a host permission for the page (seller.shopee.co.id): the service worker runs the order page's reader.
  namespace scripting {
    interface InjectionResult<T> {
      frameId: number;
      result?: T;
    }
    /** Runs `func(...args)` in the tab's page — SERIALISED, so it may use nothing from outside its own body; a promise it
     *  returns is awaited. */
    function executeScript<A extends unknown[], T>(injection: {
      target: { tabId: number };
      func: (...args: A) => T;
      args?: A;
    }): Promise<InjectionResult<Awaited<T>>[]>;
  }
}

// THE DEV COPY'S SAN REMOTE CODE (the-dev-copy-carries-san-remote) — what San Remote's own background modules call,
// used from the submodule as they are (backend/pkgs/san_remote/extension/src: commands.ts runs the hub's tab and
// JavaScript commands, settings.ts / status.ts / log.ts keep its settings, link and log in chrome.storage), plus our
// link's alarm (sanRemote/hubLink.ts through platform.ts `hubChrome`). Only the dev copy's service worker reaches these;
// its manifest adds `userScripts`, `alarms` and every site's access for them (buildManifest.ts `devManifest`).
declare namespace chrome {
  namespace tabs {
    interface Tab {
      index?: number;
      title?: string;
      /** The address a tab is still loading. */
      pendingUrl?: string;
    }
    function update(tabId: number, updateProperties: { url?: string; active?: boolean }): Promise<Tab | undefined>;
    /** The visible part of the window's active tab, as a data: URL. */
    function captureVisibleTab(windowId: number, options: { format?: "jpeg" | "png"; quality?: number }): Promise<string>;
    const onRemoved: chrome.events.Event<(tabId: number, removeInfo: { windowId: number; isWindowClosing: boolean }) => void>;
  }

  namespace windows {
    type WindowState = "normal" | "minimized" | "maximized" | "fullscreen" | "locked-fullscreen";
    interface Window {
      left?: number;
      top?: number;
      width?: number;
      height?: number;
      focused?: boolean;
      state?: WindowState;
      tabs?: chrome.tabs.Tab[];
    }
    function get(windowId: number): Promise<Window>;
    function create(createData?: {
      url?: string | string[];
      focused?: boolean;
      left?: number;
      top?: number;
      width?: number;
      height?: number;
    }): Promise<Window | undefined>;
    function update(windowId: number, updateInfo: { focused?: boolean; state?: WindowState }): Promise<Window>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/storage — the `storage` permission.
  namespace storage {
    interface StorageArea {
      get(keys?: string | string[] | null): Promise<{ [key: string]: unknown }>;
      set(items: object): Promise<void>;
      /** The side panel's shop memory forgets a shop (platform.ts `extensionLocalStore`). */
      remove(keys: string | string[]): Promise<void>;
    }
    interface StorageChange {
      oldValue?: unknown;
      newValue?: unknown;
    }
    const local: StorageArea;
    /** Kept while the browser runs, across a stopped and restarted worker. */
    const session: StorageArea;
    const onChanged: chrome.events.Event<(changes: { [key: string]: StorageChange }, areaName: string) => void>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/alarms — the `alarms` permission (no install warning).
  namespace alarms {
    interface Alarm {
      name: string;
      scheduledTime: number;
      periodInMinutes?: number;
    }
    function create(name: string, alarmInfo: { when?: number; delayInMinutes?: number; periodInMinutes?: number }): Promise<void>;
    /** Wakes a stopped worker: a listener added on its first run hears it. */
    const onAlarm: chrome.events.Event<(alarm: Alarm) => void>;
  }

  // https://developer.chrome.com/docs/extensions/reference/api/userScripts — the `userScripts` permission; every call
  // THROWS until the person turns on "Allow User Scripts" on the extension's card (San Remote's userScriptsAllowed).
  namespace userScripts {
    type ExecutionWorld = "MAIN" | "USER_SCRIPT";
    interface InjectionResult<T> {
      documentId?: string;
      frameId: number;
      result?: T;
      error?: string;
    }
    function execute<T = unknown>(injection: {
      target: { tabId: number; frameIds?: number[]; allFrames?: boolean };
      js: { code?: string; file?: string }[];
      world?: ExecutionWorld;
      worldId?: string;
      injectImmediately?: boolean;
    }): Promise<InjectionResult<T>[]>;
    function configureWorld(properties: { worldId?: string; csp?: string; messaging?: boolean }): Promise<void>;
    function getScripts(filter?: { ids?: string[] }): Promise<unknown[]>;
  }
}
