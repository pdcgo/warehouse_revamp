import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

import { referenceQuery } from "../../../api/queryClient";
import type { ShopIdentityResponse } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { marketplaceOfUrl } from "../../marketplace";
import { useTiktokOrderClient } from "../../services/serviceWorkerTransport";

// THE TIKTOK SHOP THE PANEL'S HEADER NAMES (the-panel-also-reads-tiktok-shop, step 1 — #307,
// docs/technical/frontend/san_warehouse_extension_decision.md) — `TiktokOrderService.ShopIdentity`, served by the
// extension's service worker: the shop TikTok Shop Seller Center has open in this browser, read in a Seller Center tab
// (services/tiktokOrder.ts). Shopee's twin is shopUsername.ts; the two are read and kept apart, so a move between a
// Shopee tab and a TikTok tab never mixes their shops.

/** The TikTok shop the header names: `title` is what it shows — the shop's name, else its code when TikTok gave no
 *  name. `shopId` — TikTok's id of the shop, exact text — is what the shop pickers remember it by (shopMemory.ts); the
 *  header does not draw it. `shopCode` is the hover's when the title is the name. */
export interface TiktokPanelShop {
  shopId: string;
  title: string;
  shopCode?: string;
}

/** The read as far as the header looks at it — TanStack's `status` and the last answer it kept. */
export interface TiktokShopRead {
  status: "pending" | "error" | "success";
  data?: ShopIdentityResponse;
}

/**
 * What the header shows of the read: the shop when the LAST read answered with an id and something to name it by —
 * its name, else its code — trimmed. While unknown — the first read still running, the last read failed (not signed in
 * to Seller Center, no open shop, the worker failing), or an answer with nothing to name — nothing, and the header
 * reads *TikTok Shop*. A re-read that is running keeps the shop already shown (rule 10: the screen never blanks while it
 * refreshes); one that FAILS drops it, as Shopee's (shopUsername.ts `panelShopOf`).
 */
export function tiktokPanelShopOf(read: TiktokShopRead): TiktokPanelShop | undefined {
  if (read.status !== "success" || read.data === undefined) {
    return undefined;
  }

  const shopId = read.data.shopId.trim();
  const shopName = read.data.shopName.trim();
  const shopCode = read.data.shopCode.trim();
  const title = shopName !== "" ? shopName : shopCode;

  if (shopId === "" || title === "") {
    return undefined;
  }

  return shopName !== "" && shopCode !== "" ? { shopId, title, shopCode } : { shopId, title };
}

/**
 * Whether the active tab moving from `before` to `now` reads the TikTok shop again: it now shows a TikTok Shop Seller
 * Center page (marketplace.ts) it did not show before — a switch to such a tab, or a navigation within it. That is where
 * a sign-in, a sign-out or a shop switch shows. Another site, a Shopee page, or the same address again, reads nothing.
 */
export function rereadsTiktokShop(before: string | undefined, now: string | undefined): boolean {
  return now !== before && marketplaceOfUrl(now) === "tiktok";
}

/** The key of the TikTok shop's read — one for the panel: Seller Center's session is the browser's. */
export const TIKTOK_SHOP_KEY = ["swx", "tiktokShopIdentity"] as const;

/**
 * THE SHOP TIKTOK SHOP SELLER CENTER HAS OPEN, for the panel's header — ONE query, read only while the active tab
 * (`activeUrl`, the address the panel follows) is a TikTok Shop Seller Center page — so a panel on a Shopee tab or any
 * other page opens no TikTok tab — and read again each time the active tab becomes one (`rereadsTiktokShop`). The last
 * answer is kept while a Shopee tab is active; a read already running answers for a move (`cancelRefetch: false`).
 *
 * As Shopee's (shopUsername.ts): `referenceQuery` (a name lookup, rule 10's buy-out); `retry: false` (not being signed
 * in is not cured by asking again); read with or without a warehouse sign-in (it is Seller Center's, nothing of ours);
 * a failure is no error on screen — the header reads *TikTok Shop* — and is logged once.
 */
export function useTiktokShop(activeUrl: string | undefined): TiktokPanelShop | undefined {
  const client = useTiktokOrderClient();
  const read = useQuery({
    queryKey: TIKTOK_SHOP_KEY,
    queryFn: ({ signal }) => client.shopIdentity({}, { signal }),
    enabled: marketplaceOfUrl(activeUrl) === "tiktok",
    retry: false,
    ...referenceQuery,
  });
  const { refetch } = read;
  const seen = useRef(activeUrl);

  useEffect(() => {
    const before = seen.current;
    seen.current = activeUrl;

    if (rereadsTiktokShop(before, activeUrl)) {
      void refetch({ cancelRefetch: false });
    }
  }, [activeUrl, refetch]);

  useEffect(() => {
    if (read.error) {
      console.warn("San Warehouse Extension: TikTok ShopIdentity failed — the header shows TikTok Shop", read.error);
    }
  }, [read.error]);

  return tiktokPanelShopOf(read);
}
