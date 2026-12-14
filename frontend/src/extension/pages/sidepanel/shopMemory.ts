import { createContext, createElement, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import { extensionLocalStore } from "../../platform";
import type { LocalStore } from "../../platform";
import type { PanelShop } from "./shopUsername";
import type { TiktokPanelShop } from "./tiktokShop";

// THE PANEL REMEMBERS WHICH OF OUR SHOPS A SELLER CENTRE SHOP IS (the-panel-has-two-tabs-pesanan-and-penyelesaian,
// *The panel remembers which of our shops a Seller Centre shop is*, owner A) — the ONE module both shop pickers use:
// Pesanan's Kirim (components/SendCard.tsx) and Penyelesaian's Sinkron ke toko (components/WalletSync.tsx).
//   the detected shop  what the header's read answered — `ShopUsername` on a Shopee tab (shopUsername.ts), TikTok's
//                      `ShopIdentity` on a TikTok Shop tab (tiktokShop.ts) — handed down by SidePanel
//                      (`DetectedShopProvider`), each marketplace's around its own panels; keyed per marketplace:
//                      Shopee's by its shop id, by its username when Shopee gave none (#298's keys, unchanged);
//                      TikTok's `tiktok.shop:<id>` (the-panel-also-reads-tiktok-shop, #307)
//   the memory         detected shop → our shop id, in chrome.storage.local (platform.ts `extensionLocalStore`): per
//                      browser, nothing on the server — our shops record no platform identity
//                      (the-picked-shop-is-trusted-no-platform-ref stands)
//   saved              when a PERSON picks a shop while a shop is detected; their clear forgets it. Never the one-shop
//                      start by itself, nor the remembered start — a start is not a pick
//   the start          the person's pick in this panel → the remembered shop, only when it is in THAT picker's own list
//                      (another team's or a closed shop is ignored) → the team's ONE writable Shopee shop (#282) → empty
//   when it applies    when the picker mounts, and again when the detected shop becomes ANOTHER shop (the pick made for
//                      the old one goes) or the team changes. ⚠ my reading: a pick in one picker does not move the other
//                      while it is mounted (its ticks stay on the shop it shows) — the other starts there the next
//                      time it mounts or the detected shop changes; a pick made before any shop was detected is kept
//                      when one is (a pick in this panel wins) and is not saved for it
//   the hint           under a remembered start: "Diingat untuk {username}" (`swx:panel.shopRemembered`) — the detected
//                      shop's name: Shopee's username, a TikTok shop's title

/** The detected shop as the memory keys it — `shop:<Shopee's shop id>`, else `user:<username, lowercase>`; none while
 *  no shop is detected. Shopee's keys carry no marketplace word: they are the keys #298 wrote, kept as they were. */
export function detectedShopKeyOf(shop: PanelShop | undefined): string | undefined {
  if (shop === undefined) {
    return undefined;
  }

  if (shop.shopId !== undefined && shop.shopId > 0n) {
    return `shop:${shop.shopId}`;
  }

  const username = shop.username.trim().toLowerCase();

  return username !== "" ? `user:${username}` : undefined;
}

/**
 * THE DETECTED SHOP, MARKETPLACE-NEUTRAL — what the memory and its hint read: `key`, the memory's key for that Seller
 * Centre shop, and `name`, the words the hint names it by. Each marketplace has its own keys
 * (the-panel-also-reads-tiktok-shop, step 1 — #307), so a Shopee shop and a TikTok shop never share a memory, even
 * with the same digits.
 */
export interface DetectedShop {
  key: string;
  name: string;
}

/** A Shopee Seller Centre shop (the header's ShopUsername) as the memory reads it — keyed as #298 keys it, named by its
 *  username. */
export function detectedShopOf(shop: PanelShop | undefined): DetectedShop | undefined {
  const key = detectedShopKeyOf(shop);

  return key !== undefined && shop !== undefined ? { key, name: shop.username } : undefined;
}

/** A TikTok Shop Seller Center shop (the header's ShopIdentity, tiktokShop.ts) as the memory reads it —
 *  `tiktok.shop:<TikTok's shop id>`, exact text; named by the header's title. */
export function detectedTiktokShopOf(shop: TiktokPanelShop | undefined): DetectedShop | undefined {
  if (shop === undefined) {
    return undefined;
  }

  const shopId = shop.shopId.trim();

  return shopId !== "" ? { key: `tiktok.shop:${shopId}`, name: shop.title } : undefined;
}

/** The chrome.storage.local key a detected shop's memory is kept under. */
export function shopMemoryStorageKey(detectedKey: string): string {
  return `swx.shopMemory.${detectedKey}`;
}

/** What the memory holds, read as our shop id — a whole number above 0; anything else is no memory. */
export function rememberedShopOf(kept: string | undefined): bigint | undefined {
  if (kept === undefined || !/^[1-9][0-9]*$/.test(kept)) {
    return undefined;
  }

  return BigInt(kept);
}

/** The shop remembered for `detectedKey`; none when nothing is, or the store fails (a picker never waits on it). */
export async function readShopMemory(store: LocalStore, detectedKey: string): Promise<bigint | undefined> {
  try {
    return rememberedShopOf(await store.get(shopMemoryStorageKey(detectedKey)));
  } catch (err) {
    console.warn("San Warehouse Extension: the shop memory could not be read — the picker starts as if none", err);

    return undefined;
  }
}

/** Remembers `shopId` for `detectedKey` — or forgets it, for `0n`. A failing store is logged, never shown. */
export async function writeShopMemory(store: LocalStore, detectedKey: string, shopId: bigint): Promise<void> {
  const key = shopMemoryStorageKey(detectedKey);

  try {
    if (shopId > 0n) {
      await store.set(key, shopId.toString());
    } else {
      await store.remove(key);
    }
  } catch (err) {
    console.warn("San Warehouse Extension: the shop memory could not be written", err);
  }
}

/** Where a picker's shown shop came from — the order of `startShopOf`. */
export type ShopStart = "pick" | "remembered" | "only" | "none";

/**
 * THE START ORDER: the person's pick in this panel (`0n` = they cleared it — empty) → the shop remembered for the
 * detected shop, only when it is in `shops`, this picker's OWN list → the list's only shop (#282: the team's one Shopee
 * shop the person may write on) → nothing (`0n`).
 */
export function startShopOf(args: {
  pick: bigint | null;
  remembered: bigint | undefined;
  shops: readonly { id: bigint }[];
}): { shopId: bigint; from: ShopStart } {
  const { pick, remembered, shops } = args;

  if (pick !== null) {
    return { shopId: pick, from: "pick" };
  }

  if (remembered !== undefined && shops.some((shop) => shop.id === remembered)) {
    return { shopId: remembered, from: "remembered" };
  }

  if (shops.length === 1) {
    return { shopId: shops[0]!.id, from: "only" };
  }

  return { shopId: 0n, from: "none" };
}

/**
 * What a picker's change writes to the memory: a shop picked while a shop is detected → `remember` it; the person's
 * clear of a shop the list holds → `forget`; anything else → nothing. ShopSelect emits a shop id only for a person's
 * pick, and `0n` for their clear — or on its own, when its list lacks the value it was given: that is no person's word,
 * so it forgets nothing (the shown shop is then not in the list).
 */
export function shopMemoryWriteOf(args: {
  picked: bigint;
  detectedKey: string | undefined;
  shown: bigint;
  shops: readonly { id: bigint }[];
}): "remember" | "forget" | "none" {
  const { picked, detectedKey, shown, shops } = args;

  if (detectedKey === undefined) {
    return "none";
  }

  if (picked > 0n) {
    return "remember";
  }

  return shown > 0n && shops.some((shop) => shop.id === shown) ? "forget" : "none";
}

const DetectedShopContext = createContext<DetectedShop | undefined>(undefined);

/** The Seller Centre shop the panel is working as, for the pickers under it — SidePanel hands down its header's shop
 *  (`detectedShopOf` for Shopee's panels, `detectedTiktokShopOf` around TikTok's): each marketplace's pickers read their
 *  own marketplace's shop. A new value only when the key or the name changes. */
export function DetectedShopProvider({ shop, children }: { shop: DetectedShop | undefined; children: ReactNode }) {
  const key = shop?.key;
  const name = shop?.name;
  const value = useMemo(() => (key === undefined ? undefined : { key, name: name ?? "" }), [key, name]);

  return createElement(DetectedShopContext.Provider, { value }, children);
}

/** The detected shop — undefined while none is (not known yet, not signed in to Seller Centre, the read failing). */
export function useDetectedShop(): DetectedShop | undefined {
  return useContext(DetectedShopContext);
}

/** A picker's shop: what it shows, where that came from, the username its hint names (a remembered start only), and
 *  the change handler for its ShopSelect. */
export interface ShopPick {
  shopId: bigint;
  from: ShopStart;
  /** The detected shop's username when the shown shop is the remembered one — the hint's words; else undefined. */
  rememberedFor: string | undefined;
  onPick: (shopId: bigint) => void;
}

/**
 * ONE PICKER'S SHOP, remembered per detected shop — `shops` is the picker's own list (the Shopee shops the person may
 * write on, as ShopSelect `writable` reads them), `scope` what starts the pick over (the team). The memory is read when
 * the picker mounts and each time the detected shop or the scope changes — a snapshot, not followed (see above).
 */
export function useShopPick(shops: readonly { id: bigint }[], scope: string): ShopPick {
  const detected = useDetectedShop();
  const detectedKey = detected?.key;

  // The person's pick (`null` = untouched), with the scope and the detected shop it was made under. Another scope, or
  // Seller Centre now signed in as ANOTHER shop, starts the order afresh; the first shop detected keeps a pick made
  // before it.
  const [held, setHeld] = useState<{ scope: string; detectedKey: string | undefined; pick: bigint | null }>({
    scope,
    detectedKey,
    pick: null,
  });
  let pick = held.pick;
  const anotherShop = detectedKey !== undefined && held.detectedKey !== undefined && detectedKey !== held.detectedKey;
  if (held.scope !== scope || anotherShop) {
    pick = null;
    setHeld({ scope, detectedKey, pick: null });
  } else if (detectedKey !== undefined && held.detectedKey === undefined) {
    setHeld({ ...held, detectedKey });
  }

  // What the memory holds for the detected shop — read again on each change of it or of the scope.
  const [memory, setMemory] = useState<{ detectedKey: string; shopId: bigint | undefined } | undefined>(undefined);
  useEffect(() => {
    if (detectedKey === undefined) {
      return;
    }

    let live = true;
    void readShopMemory(extensionLocalStore, detectedKey).then((shopId) => {
      if (live) {
        setMemory({ detectedKey, shopId });
      }
    });

    return () => {
      live = false;
    };
  }, [detectedKey, scope]);
  const remembered = memory !== undefined && memory.detectedKey === detectedKey ? memory.shopId : undefined;

  const start = startShopOf({ pick, remembered, shops });

  const onPick = (picked: bigint) => {
    const write = shopMemoryWriteOf({ picked, detectedKey, shown: start.shopId, shops });

    setHeld((was) => ({ ...was, pick: picked }));

    if (write !== "none" && detectedKey !== undefined) {
      const kept = write === "remember" ? picked : 0n;
      setMemory({ detectedKey, shopId: write === "remember" ? picked : undefined });
      void writeShopMemory(extensionLocalStore, detectedKey, kept);
    }
  };

  return {
    shopId: start.shopId,
    from: start.from,
    rememberedFor: start.from === "remembered" ? detected?.name : undefined,
    onPick,
  };
}
