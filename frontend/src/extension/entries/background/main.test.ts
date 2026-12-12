import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

// THE CS BUILD'S SERVICE WORKER, loaded as Chrome loads it (entries/background/main.ts) over a fake `chrome`: besides
// serving the extension's routes, it keeps the toolbar icon on the POPUP and the WINDOW-WIDE side panel OFF — at install
// (an update too) and at each browser start — so the panel shows only on a tab the popup's Open turned it on for
// (the-side-panel-belongs-to-the-tab-it-was-opened-on).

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
const fake = {
  runtime: {
    id: "swxmainswxmainswxmainswxmainswxm",
    onConnect: new FakeEvent<Listener>(),
    onInstalled: new FakeEvent<(details: { reason: string }) => void>(),
    onStartup: new FakeEvent<() => void>(),
  },
  sidePanel: {
    setPanelBehavior: async (behavior: object) => void calls.push(`setPanelBehavior ${JSON.stringify(behavior)}`),
    setOptions: async (options: object) => void calls.push(`setOptions ${JSON.stringify(options)}`),
    open: async (options: object) => void calls.push(`open ${JSON.stringify(options)}`),
  },
};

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
  it("serves the routes at the top level and turns nothing on or off before Chrome says why it woke", () => {
    expect(fake.runtime.onConnect.listeners.size).toBe(1);
    expect(fake.runtime.onInstalled.listeners.size).toBe(1);
    expect(fake.runtime.onStartup.listeners.size).toBe(1);
    expect(calls).toEqual([]);
  });

  it("at install (and update): the icon keeps opening the popup, and the window-wide panel is off — no tab named", () => {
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
