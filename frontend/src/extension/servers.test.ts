import { afterEach, describe, expect, it, vi } from "vitest";

import { BUILD_API_URL } from "../api/apiBase";
import {
  BUILD_WEB_URL,
  BUILDS,
  EXTENSION_API_KEY,
  EXTENSION_WEB_KEY,
  checkAddress,
  checkSave,
  draftUrl,
  inUse,
  orderUrl,
  readSaved,
  writeSaved,
} from "./servers";
import type { ServerStore, Servers } from "./servers";

// THE EXTENSION'S SERVERS — servers.ts's rule, and the one seam in src/api/apiBase.ts that only the extension's build
// switches on.

/** A localStorage stand-in (vitest's unit project runs in Node). */
function memoryStore(init: Record<string, string> = {}): ServerStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(init));

  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
    removeItem: (key) => void data.delete(key),
  };
}

const builds: Servers = { api: "http://localhost:8080", web: "http://localhost:5174" };
const none: Servers = { api: "", web: "" };

describe("the build's addresses", () => {
  it("are the dev API and the dev web app when the build names none", () => {
    expect(BUILD_API_URL).toBe("http://localhost:8080");
    expect(BUILD_WEB_URL).toBe("http://localhost:5174");
    expect(BUILDS).toEqual(builds);
  });
});

describe("checkAddress — http(s) with a host, the trailing / trimmed", () => {
  it("keeps an empty field empty — the build's address then", () => {
    expect(checkAddress("")).toBe("");
    expect(checkAddress("   ")).toBe("");
  });

  it("takes an http or https address with a host, trimmed of spaces and trailing slashes", () => {
    expect(checkAddress("http://localhost:8095")).toBe("http://localhost:8095");
    expect(checkAddress("  https://api.example.test/  ")).toBe("https://api.example.test");
    expect(checkAddress("http://localhost:8095///")).toBe("http://localhost:8095");
    expect(checkAddress("https://example.test/warehouse/")).toBe("https://example.test/warehouse");
    expect(checkAddress("HTTPS://API.EXAMPLE.TEST")).toBe("HTTPS://API.EXAMPLE.TEST");
  });

  it("refuses anything else", () => {
    for (const bad of ["localhost:8095", "ftp://example.test", "http://", "http:///x", "http:example.test", "https://exa mple.test", "http://:8080", "//example.test"]) {
      expect(checkAddress(bad), bad).toBeNull();
    }
  });
});

describe("inUse — the saved address, else the build's; the web app follows the API", () => {
  it("nothing saved: the build's two", () => {
    expect(inUse(none, builds)).toEqual(builds);
  });

  it("an API saved, no web: both go to the saved API", () => {
    expect(inUse({ api: "http://localhost:8095", web: "" }, builds)).toEqual({
      api: "http://localhost:8095",
      web: "http://localhost:8095",
    });
  });

  it("a web address saved wins for the web app alone", () => {
    expect(inUse({ api: "", web: "http://localhost:5175" }, builds)).toEqual({
      api: "http://localhost:8080",
      web: "http://localhost:5175",
    });
    expect(inUse({ api: "http://localhost:8095", web: "http://localhost:5175" }, builds)).toEqual({
      api: "http://localhost:8095",
      web: "http://localhost:5175",
    });
  });
});

describe("readSaved / writeSaved — the extension's localStorage", () => {
  it("reads nothing saved as empty", () => {
    expect(readSaved(memoryStore())).toEqual(none);
  });

  it("writes both, and an empty one removes its key", () => {
    const store = memoryStore();

    writeSaved(store, { api: "http://localhost:8095", web: "http://localhost:5175" });
    expect(store.data.get(EXTENSION_API_KEY)).toBe("http://localhost:8095");
    expect(store.data.get(EXTENSION_WEB_KEY)).toBe("http://localhost:5175");
    expect(readSaved(store)).toEqual({ api: "http://localhost:8095", web: "http://localhost:5175" });

    writeSaved(store, { api: "", web: "http://localhost:5175" });
    expect(store.data.has(EXTENSION_API_KEY)).toBe(false);
    expect(store.data.get(EXTENSION_WEB_KEY)).toBe("http://localhost:5175");
  });
});

describe("checkSave — what a Save does", () => {
  it("refuses a bad field, saying which", () => {
    expect(checkSave({ api: "localhost:8095", web: "" }, none, builds)).toEqual({ ok: false, apiInvalid: true, webInvalid: false });
    expect(checkSave({ api: "", web: "nope" }, none, builds)).toEqual({ ok: false, apiInvalid: false, webInvalid: true });
  });

  it("a new LOCAL API: saved, the session ends — no host to ask (the manifest grants localhost)", () => {
    const check = checkSave({ api: "http://localhost:8095/", web: "" }, none, builds);

    expect(check).toEqual({ ok: true, next: { api: "http://localhost:8095", web: "" }, changed: true, apiChanged: true, askHost: undefined });
  });

  it("a new NON-local API: Chrome is asked for its host first", () => {
    const check = checkSave({ api: "https://api.example.test:8443/x", web: "" }, none, builds);

    expect(check.ok && check.askHost).toBe("https://api.example.test:8443/*");
    expect(check.ok && check.apiChanged).toBe(true);
  });

  it("the web address alone: saved, the session stays", () => {
    const check = checkSave({ api: "", web: "http://localhost:5175" }, none, builds);

    expect(check).toEqual({ ok: true, next: { api: "", web: "http://localhost:5175" }, changed: true, apiChanged: false, askHost: undefined });
  });

  it("typing the build's own API changes nothing in use — the session stays", () => {
    const check = checkSave({ api: "http://localhost:8080", web: "" }, none, builds);

    expect(check.ok && check.changed).toBe(true);
    expect(check.ok && check.apiChanged).toBe(false);
  });

  it("the same again: nothing changed", () => {
    const saved = { api: "https://api.example.test", web: "" };
    const check = checkSave({ api: "https://api.example.test/", web: " " }, saved, builds);

    expect(check).toEqual({ ok: true, next: saved, changed: false, apiChanged: false, askHost: undefined });
  });

  it("back to the build's address: the API in use moves, nothing to ask", () => {
    const check = checkSave(none, { api: "https://api.example.test", web: "http://localhost:5175" }, builds);

    expect(check).toEqual({ ok: true, next: none, changed: true, apiChanged: true, askHost: undefined });
  });
});

// THE WEB APP'S PAGES — the draft *Open the Draft* opens, and the order or draft a side-panel mark opens
// (the-panel-marks-what-is-already-in-our-system): on the web app IN USE when the link is drawn.
describe("draftUrl / orderUrl — the web app's pages, on the web app in use", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("an order opens its detail page; the team rides only when given", () => {
    vi.stubGlobal("window", { localStorage: memoryStore({ [EXTENSION_WEB_KEY]: "https://web.example.test" }) });

    expect(orderUrl(101n)).toBe("https://web.example.test/orders/101");
    expect(orderUrl(101n, 12n)).toBe("https://web.example.test/orders/101?team=12");
  });

  it("a draft opens the order form it seeds; the team rides only when given", () => {
    vi.stubGlobal("window", { localStorage: memoryStore({ [EXTENSION_WEB_KEY]: "https://web.example.test" }) });

    expect(draftUrl(201n)).toBe("https://web.example.test/orders/new?draft=201");
    expect(draftUrl(201n, 12n)).toBe("https://web.example.test/orders/new?draft=201&team=12");
  });

  it("nothing saved: the build's web app; an API saved alone: the web app follows it", () => {
    vi.stubGlobal("window", { localStorage: memoryStore() });
    expect(orderUrl(7n)).toBe(`${BUILD_WEB_URL}/orders/7`);

    vi.stubGlobal("window", { localStorage: memoryStore({ [EXTENSION_API_KEY]: "https://api.example.test" }) });
    expect(orderUrl(7n)).toBe("https://api.example.test/orders/7");
  });
});

// THE SEAM — src/api/apiBase.ts reads the saved API only in the extension's build (VITE_SWX = "1",
// vite.extension.config.ts). Each case loads the module afresh under its own env and `window`.
describe("API_BASE_URL — the extension's saved address wins only in the extension's build", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  async function apiBaseWith(swx: boolean, saved: Record<string, string>) {
    const store = memoryStore(saved);

    vi.stubGlobal("window", { localStorage: store, location: { origin: "http://localhost:9999" } });
    if (swx) vi.stubEnv("VITE_SWX", "1");
    vi.resetModules();

    const mod = await import("../api/apiBase");

    return { apiBase: mod.API_BASE_URL, inUse: inUse(readSaved(store), { api: mod.BUILD_API_URL, web: BUILD_WEB_URL }).api };
  }

  it("the extension, an address saved: that address — the one servers.ts says is in use", async () => {
    const got = await apiBaseWith(true, { [EXTENSION_API_KEY]: "https://api.example.test" });

    expect(got.apiBase).toBe("https://api.example.test");
    expect(got.apiBase).toBe(got.inUse);
  });

  it("the extension, nothing saved: the build's address", async () => {
    const got = await apiBaseWith(true, {});

    expect(got.apiBase).toBe("http://localhost:8080");
    expect(got.apiBase).toBe(got.inUse);
  });

  it("the web app, Storybook, vitest (no VITE_SWX): the build's address, whatever the storage holds", async () => {
    const got = await apiBaseWith(false, { [EXTENSION_API_KEY]: "https://api.example.test" });

    expect(got.apiBase).toBe("http://localhost:8080");
  });
});
