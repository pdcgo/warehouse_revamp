import { afterEach, describe, expect, it, vi } from "vitest";

import { fakeLocalStore } from "../../localStoreFake";
import type { LocalStore } from "../../platform";
import {
  detectedShopKeyOf,
  detectedShopOf,
  detectedTiktokShopOf,
  readShopMemory,
  rememberedShopOf,
  shopMemoryStorageKey,
  shopMemoryWriteOf,
  startShopOf,
  writeShopMemory,
} from "./shopMemory";

// THE SHOP MEMORY (*The panel remembers which of our shops a Seller Centre shop is*, owner A): the key a detected shop is
// remembered under, what the memory holds, the start order both pickers follow, and what a change writes. Made-up shops
// only (our shops 21 / 26 / 24, Seller Centre's 900001 / toko.contoh).

const MELATI_OFFICIAL = { id: 21n };
const MELATI_OUTLET = { id: 26n };
const TWO_SHOPS = [MELATI_OFFICIAL, MELATI_OUTLET];

describe("detectedShopKeyOf — which Seller Centre shop the memory is about", () => {
  it("keys on Shopee's shop id when Shopee gave one", () => {
    expect(detectedShopKeyOf({ username: "toko.contoh", shopId: 900001n })).toBe("shop:900001");
    expect(detectedShopKeyOf({ username: "toko.contoh", shopName: "Toko Contoh", shopId: 900001n })).toBe("shop:900001");
  });

  it("keys on the username, lowercase, when Shopee gave no id (or 0)", () => {
    expect(detectedShopKeyOf({ username: "toko.contoh" })).toBe("user:toko.contoh");
    expect(detectedShopKeyOf({ username: " Toko.Contoh ", shopId: 0n })).toBe("user:toko.contoh");
  });

  it("is none while no shop is detected", () => {
    expect(detectedShopKeyOf(undefined)).toBeUndefined();
    expect(detectedShopKeyOf({ username: "   " })).toBeUndefined();
  });

  it("never mixes a shop id and a username that read alike", () => {
    expect(detectedShopKeyOf({ username: "900001" })).not.toBe(detectedShopKeyOf({ username: "x", shopId: 900001n }));
  });
});

describe("the detected shop per marketplace — keyed per marketplace (the-panel-also-reads-tiktok-shop, #307)", () => {
  const TIKTOK_ID = "7000000000000000001";

  it("keeps a Shopee shop's key as #298 wrote it, named by its username", () => {
    expect(detectedShopOf({ username: "toko.contoh", shopName: "Toko Contoh", shopId: 900001n })).toEqual({ key: "shop:900001", name: "toko.contoh" });
    expect(detectedShopOf({ username: "toko.contoh" })).toEqual({ key: "user:toko.contoh", name: "toko.contoh" });
    expect(shopMemoryStorageKey(detectedShopOf({ username: "toko.contoh", shopId: 900001n })!.key)).toBe("swx.shopMemory.shop:900001");
    expect(detectedShopOf(undefined)).toBeUndefined();
    expect(detectedShopOf({ username: "  " })).toBeUndefined();
  });

  it("keys a TikTok shop on TikTok's id, exact text, under its own marketplace word — named by the header's title", () => {
    const tiktok = detectedTiktokShopOf({ shopId: TIKTOK_ID, title: "Toko Contoh", shopCode: "IDLCABC1DEF23" });

    expect(tiktok).toEqual({ key: `tiktok.shop:${TIKTOK_ID}`, name: "Toko Contoh" });
    expect(shopMemoryStorageKey(tiktok!.key)).toBe(`swx.shopMemory.tiktok.shop:${TIKTOK_ID}`);
    expect(detectedTiktokShopOf({ shopId: ` ${TIKTOK_ID} `, title: "IDLCABC1DEF23" })).toEqual({ key: `tiktok.shop:${TIKTOK_ID}`, name: "IDLCABC1DEF23" });
    expect(detectedTiktokShopOf(undefined)).toBeUndefined();
    expect(detectedTiktokShopOf({ shopId: "  ", title: "Toko Contoh" })).toBeUndefined();
  });

  it("never lets a Shopee shop and a TikTok shop share a memory — not even with the same digits", () => {
    const shopee = detectedShopOf({ username: "900001", shopId: 900001n })!.key;
    const shopeeByName = detectedShopOf({ username: "900001" })!.key;
    const tiktok = detectedTiktokShopOf({ shopId: "900001", title: "900001" })!.key;

    expect(new Set([shopee, shopeeByName, tiktok]).size).toBe(3);
  });

  it("remembers and forgets a TikTok shop's pick under its own key, beside a Shopee shop's", async () => {
    const store = fakeLocalStore();
    const tiktok = detectedTiktokShopOf({ shopId: TIKTOK_ID, title: "Toko Contoh" })!.key;
    const shopee = detectedShopOf({ username: "toko.contoh", shopId: 900001n })!.key;

    await writeShopMemory(store, tiktok, 26n);
    await writeShopMemory(store, shopee, 21n);

    expect(await readShopMemory(store, tiktok)).toBe(26n);
    expect(await readShopMemory(store, shopee)).toBe(21n);
    expect(store.values.get(`swx.shopMemory.tiktok.shop:${TIKTOK_ID}`)).toBe("26");
    expect(store.values.get("swx.shopMemory.shop:900001")).toBe("21");

    await writeShopMemory(store, tiktok, 0n);

    expect(await readShopMemory(store, tiktok)).toBeUndefined();
    expect(await readShopMemory(store, shopee)).toBe(21n);
  });
});

describe("rememberedShopOf — what the memory holds, as our shop id", () => {
  it("reads a whole number above 0", () => {
    expect(rememberedShopOf("26")).toBe(26n);
  });

  it("reads anything else as no memory", () => {
    for (const kept of [undefined, "", "0", "-3", "26.5", "abc", " 26", "026"]) {
      expect(rememberedShopOf(kept)).toBeUndefined();
    }
  });
});

describe("startShopOf — the order: the person's pick → the remembered shop → the one shop → empty", () => {
  it("starts empty when nothing is remembered and the list has several shops", () => {
    expect(startShopOf({ pick: null, remembered: undefined, shops: TWO_SHOPS })).toEqual({ shopId: 0n, from: "none" });
    expect(startShopOf({ pick: null, remembered: undefined, shops: [] })).toEqual({ shopId: 0n, from: "none" });
  });

  it("starts on the team's only shop when nothing is remembered (#282)", () => {
    expect(startShopOf({ pick: null, remembered: undefined, shops: [MELATI_OFFICIAL] })).toEqual({ shopId: 21n, from: "only" });
  });

  it("starts on the remembered shop when it is in the picker's own list — before the one-shop rule", () => {
    expect(startShopOf({ pick: null, remembered: 26n, shops: TWO_SHOPS })).toEqual({ shopId: 26n, from: "remembered" });
    expect(startShopOf({ pick: null, remembered: 21n, shops: [MELATI_OFFICIAL] })).toEqual({ shopId: 21n, from: "remembered" });
  });

  it("ignores a remembered shop the list does not hold — another team's, a closed one", () => {
    expect(startShopOf({ pick: null, remembered: 24n, shops: TWO_SHOPS })).toEqual({ shopId: 0n, from: "none" });
    expect(startShopOf({ pick: null, remembered: 24n, shops: [MELATI_OFFICIAL] })).toEqual({ shopId: 21n, from: "only" });
    // The list still loading holds nothing yet: the remembered shop waits for it, never shown unchecked.
    expect(startShopOf({ pick: null, remembered: 26n, shops: [] })).toEqual({ shopId: 0n, from: "none" });
  });

  it("lets the person's pick in this panel win over the memory — a cleared pick (0) too", () => {
    expect(startShopOf({ pick: 21n, remembered: 26n, shops: TWO_SHOPS })).toEqual({ shopId: 21n, from: "pick" });
    expect(startShopOf({ pick: 0n, remembered: 26n, shops: TWO_SHOPS })).toEqual({ shopId: 0n, from: "pick" });
    expect(startShopOf({ pick: 0n, remembered: undefined, shops: [MELATI_OFFICIAL] })).toEqual({ shopId: 0n, from: "pick" });
  });
});

describe("shopMemoryWriteOf — what a picker's change writes", () => {
  const detectedKey = "shop:900001";

  it("remembers a shop a person picks while a shop is detected", () => {
    expect(shopMemoryWriteOf({ picked: 26n, detectedKey, shown: 0n, shops: TWO_SHOPS })).toBe("remember");
    expect(shopMemoryWriteOf({ picked: 21n, detectedKey, shown: 26n, shops: TWO_SHOPS })).toBe("remember");
  });

  it("forgets when the person clears a shop the list holds", () => {
    expect(shopMemoryWriteOf({ picked: 0n, detectedKey, shown: 26n, shops: TWO_SHOPS })).toBe("forget");
  });

  it("writes nothing for ShopSelect's own clear of a shop its list lacks — no person's word", () => {
    expect(shopMemoryWriteOf({ picked: 0n, detectedKey, shown: 24n, shops: TWO_SHOPS })).toBe("none");
    expect(shopMemoryWriteOf({ picked: 0n, detectedKey, shown: 0n, shops: TWO_SHOPS })).toBe("none");
  });

  it("writes nothing while no shop is detected", () => {
    expect(shopMemoryWriteOf({ picked: 26n, detectedKey: undefined, shown: 0n, shops: TWO_SHOPS })).toBe("none");
    expect(shopMemoryWriteOf({ picked: 0n, detectedKey: undefined, shown: 26n, shops: TWO_SHOPS })).toBe("none");
  });
});

describe("readShopMemory / writeShopMemory — chrome.storage.local through platform.ts's seam", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("keeps our shop id as text under the detected shop's own key, and reads it back", async () => {
    const store = fakeLocalStore();

    await writeShopMemory(store, "shop:900001", 26n);

    expect(store.writes).toEqual([{ set: "swx.shopMemory.shop:900001", value: "26" }]);
    expect(shopMemoryStorageKey("shop:900001")).toBe("swx.shopMemory.shop:900001");
    await expect(readShopMemory(store, "shop:900001")).resolves.toBe(26n);
    // Another Seller Centre shop has its own memory.
    await expect(readShopMemory(store, "user:toko.lain")).resolves.toBeUndefined();
  });

  it("forgets on 0", async () => {
    const store = fakeLocalStore({ "swx.shopMemory.shop:900001": "26" });

    await writeShopMemory(store, "shop:900001", 0n);

    expect(store.writes).toEqual([{ remove: "swx.shopMemory.shop:900001" }]);
    await expect(readShopMemory(store, "shop:900001")).resolves.toBeUndefined();
  });

  it("reads a value that is not a shop id as none", async () => {
    const store = fakeLocalStore({ "swx.shopMemory.shop:900001": "toko" });

    await expect(readShopMemory(store, "shop:900001")).resolves.toBeUndefined();
  });

  it("never fails the picker when the store fails — none read, the write logged", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const broken: LocalStore = {
      get: () => Promise.reject(new Error("storage gone")),
      set: () => Promise.reject(new Error("storage gone")),
      remove: () => Promise.reject(new Error("storage gone")),
    };

    await expect(readShopMemory(broken, "shop:900001")).resolves.toBeUndefined();
    await expect(writeShopMemory(broken, "shop:900001", 26n)).resolves.toBeUndefined();
    await expect(writeShopMemory(broken, "shop:900001", 0n)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(3);
  });
});
