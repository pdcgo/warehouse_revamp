import { afterEach, describe, expect, it, vi } from "vitest";

import { extensionLocalStore } from "./platform";

// platform.ts's `extensionLocalStore` — chrome.storage.local as the side panel's shop memory reaches it
// (pages/sidepanel/shopMemory.ts): text by key, none outside the extension. A fake `chrome` global stands in for Chrome.

/** A `chrome` global as an extension page sees it, its storage.local held in `kept`. */
function chromeWithStorage(kept: Record<string, unknown>) {
  const calls: string[] = [];
  const local = {
    get: async (key: string) => {
      calls.push(`get ${key}`);

      return key in kept ? { [key]: kept[key] } : {};
    },
    set: async (items: Record<string, unknown>) => {
      calls.push(`set ${JSON.stringify(items)}`);
      Object.assign(kept, items);
    },
    remove: async (key: string) => {
      calls.push(`remove ${key}`);
      delete kept[key];
    },
  };

  return { api: { sidePanel: {}, runtime: { id: "swx-test" }, storage: { local } }, calls };
}

describe("extensionLocalStore — chrome.storage.local through the platform seam", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("reads, keeps and forgets text by key in chrome.storage.local", async () => {
    const kept: Record<string, unknown> = { "swx.shopMemory.shop:900001": "26" };
    const chrome = chromeWithStorage(kept);
    vi.stubGlobal("chrome", chrome.api);

    await expect(extensionLocalStore.get("swx.shopMemory.shop:900001")).resolves.toBe("26");
    await extensionLocalStore.set("swx.shopMemory.user:toko.contoh", "21");
    await extensionLocalStore.remove("swx.shopMemory.shop:900001");

    expect(kept).toEqual({ "swx.shopMemory.user:toko.contoh": "21" });
    expect(chrome.calls).toEqual([
      "get swx.shopMemory.shop:900001",
      'set {"swx.shopMemory.user:toko.contoh":"21"}',
      "remove swx.shopMemory.shop:900001",
    ]);
  });

  it("reads a key never kept, or a value that is not text, as undefined", async () => {
    vi.stubGlobal("chrome", chromeWithStorage({ odd: 26 }).api);

    await expect(extensionLocalStore.get("missing")).resolves.toBeUndefined();
    await expect(extensionLocalStore.get("odd")).resolves.toBeUndefined();
  });

  it("keeps nothing outside the extension — a story, a test, a plain tab", async () => {
    vi.stubGlobal("chrome", undefined);

    await expect(extensionLocalStore.get("swx.shopMemory.shop:900001")).resolves.toBeUndefined();
    await expect(extensionLocalStore.set("swx.shopMemory.shop:900001", "26")).resolves.toBeUndefined();
    await expect(extensionLocalStore.remove("swx.shopMemory.shop:900001")).resolves.toBeUndefined();
  });
});
