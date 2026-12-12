import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// THE CS BUILD'S SERVICE WORKER, loaded as Chrome loads it (entries/background/main.ts) over a fake `chrome`: besides
// serving the extension's routes, it answers the TOOLBAR ICON — no popup (the-icon-opens-the-panel-and-settings-is-the-
// extensions-page): a click opens the side panel on the tab it was clicked on, or closes it when open there — and keeps
// the WINDOW-WIDE side panel OFF, at install (an update too) and at each browser start, so the panel shows only on a tab
// the icon turned it on for (the-side-panel-belongs-to-the-tab-it-was-opened-on).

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

const calls: string[] = [];
/** The side panels open now, as Chrome lists them — each one's address names its tab. */
let openPanels: string[] = [];
const fake = {
  runtime: {
    id: "swxmainswxmainswxmainswxmainswxm",
    onConnect: new FakeEvent<Listener>(),
    onInstalled: new FakeEvent<(details: { reason: string }) => void>(),
    onStartup: new FakeEvent<() => void>(),
    getContexts: async (filter: object) => {
      calls.push(`getContexts ${JSON.stringify(filter)}`);

      return openPanels.map((path) => ({ contextType: "SIDE_PANEL", documentUrl: `chrome-extension://swx/${path}`, tabId: -1 }));
    },
  },
  action: {
    onClicked: new FakeEvent<(tab: { id?: number }) => void>(),
  },
  sidePanel: {
    setPanelBehavior: async (behavior: object) => void calls.push(`setPanelBehavior ${JSON.stringify(behavior)}`),
    setOptions: async (options: object) => void calls.push(`setOptions ${JSON.stringify(options)}`),
    open: async (options: object) => void calls.push(`open ${JSON.stringify(options)}`),
    close: async (options: object) => void calls.push(`close ${JSON.stringify(options)}`),
  },
};

/** Lets every pending promise settle. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

// 60 s, not vitest's 10 s hook limit: the first import loads the worker's whole route graph, which a loaded PC has taken
// past 10 s cold (~2 s warm).
beforeAll(async () => {
  vi.stubGlobal("chrome", fake);
  await import("./main");
}, 60_000);

afterAll(() => {
  vi.unstubAllGlobals();
});

describe("the CS build's service worker", () => {
  it("serves the routes and hears the icon at the top level, and turns nothing on or off before Chrome says why it woke", () => {
    expect(fake.runtime.onConnect.listeners.size).toBe(1);
    expect(fake.action.onClicked.listeners.size).toBe(1);
    expect(fake.runtime.onInstalled.listeners.size).toBe(1);
    expect(fake.runtime.onStartup.listeners.size).toBe(1);
    expect(calls).toEqual([]);
  });

  it("at install (and update): the icon does not open a panel by itself, and the window-wide panel is off — no tab named", () => {
    calls.length = 0;

    for (const reason of ["install", "update"]) {
      fake.runtime.onInstalled.emit({ reason });
    }

    expect(calls).toEqual([
      'setPanelBehavior {"openPanelOnActionClick":false}',
      'setOptions {"enabled":false}',
      'setPanelBehavior {"openPanelOnActionClick":false}',
      'setOptions {"enabled":false}',
    ]);
  });

  it("at each browser start: the window-wide panel off again; never opens a panel by itself", () => {
    calls.length = 0;

    fake.runtime.onStartup.emit();

    expect(calls).toEqual(['setOptions {"enabled":false}']);
  });
});

describe("the toolbar icon", () => {
  it("clicked on a tab with no panel: asks Chrome which panels are open, then turns the panel on for THAT tab and opens it — all in the click's own tick", async () => {
    calls.length = 0;
    openPanels = ["sidepanel.html?tab=8"];

    fake.action.onClicked.emit({ id: 31 });

    // Synchronously, before any await: Chrome allows `open` only inside the click's gesture.
    expect(calls).toEqual([
      'getContexts {"contextTypes":["SIDE_PANEL"]}',
      'setOptions {"tabId":31,"path":"sidepanel.html?tab=31","enabled":true}',
      'open {"tabId":31}',
    ]);

    // Tab 8's open panel is another tab's: nothing is closed.
    await settle();
    expect(calls).toHaveLength(3);
  });

  it("clicked again on a tab whose panel is open: closes it there — and only there", async () => {
    calls.length = 0;
    openPanels = ["sidepanel.html?tab=8", "sidepanel.html?tab=31"];

    fake.action.onClicked.emit({ id: 31 });
    await settle();

    expect(calls).toEqual([
      'getContexts {"contextTypes":["SIDE_PANEL"]}',
      'setOptions {"tabId":31,"path":"sidepanel.html?tab=31","enabled":true}',
      'open {"tabId":31}',
      'close {"tabId":31}',
    ]);
  });

  it("a click on a tab Chrome gives no id does nothing", async () => {
    calls.length = 0;

    fake.action.onClicked.emit({});
    await settle();

    expect(calls).toEqual([]);
  });
});
