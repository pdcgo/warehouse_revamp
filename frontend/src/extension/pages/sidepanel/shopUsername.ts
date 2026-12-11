import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";

import { referenceQuery } from "../../../api/queryClient";
import type { ShopUsernameResponse } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { marketplaceOfUrl } from "../../marketplace";
import { useShopeeOrderClient } from "../../services/serviceWorkerTransport";
import { isSellerCentreUrl } from "../../services/shopeeOrder";

// THE SHOP THE PANEL'S HEADER NAMES (*The side panel's title is the shop's Shopee username*,
// docs/technical/frontend/san_warehouse_extension_decision.md) — `ShopeeOrderService.ShopUsername`, served by the
// extension's service worker: the Shopee username of the shop signed in to Seller Centre in this browser, read in any
// Seller Centre tab already open, else in a background tab of Seller Centre's home, opened and closed (the route's
// way, services/shopeeOrder.ts). The header shows the username, the shop's name on hover; while it is not known —
// the first read running, not signed in to Seller Centre, the worker failing — the extension's name, as before.

/** The shop the header names: its Shopee username, and the shop's name when Shopee gave one. `shopId` — Shopee's id of
 *  the shop, when it gave one — is what the shop pickers remember it by (shopMemory.ts); the header does not draw it. */
export interface PanelShop {
  username: string;
  shopName?: string;
  shopId?: bigint;
}

/** The read as far as the header looks at it — TanStack's `status` and the last answer it kept. */
export interface ShopRead {
  status: "pending" | "error" | "success";
  data?: ShopUsernameResponse;
}

/**
 * What the header shows of the read: the shop when the LAST read answered with a username — trimmed, the shop's name
 * only when it is not blank, Shopee's shop id only when it gave one above 0. While unknown — the first read still
 * running, or the last read failed (not signed in to Seller Centre, the worker failing) — nothing, and the header reads
 * the extension's name. A re-read that is running keeps the shop already shown (rule 10: the screen never blanks while
 * it refreshes); one that FAILS drops it, since the session it named may be gone (signed out, another shop).
 */
export function panelShopOf(read: ShopRead): PanelShop | undefined {
  if (read.status !== "success" || read.data === undefined) {
    return undefined;
  }

  const username = read.data.username.trim();

  if (username === "") {
    return undefined;
  }

  const shopName = read.data.shopName?.trim() ?? "";
  const shopId = read.data.shopId;
  const shop: PanelShop = shopName !== "" ? { username, shopName } : { username };

  return shopId !== undefined && shopId > 0n ? { ...shop, shopId } : shop;
}

/**
 * Whether the active tab moving from `before` to `now` reads the shop again: it now shows a Seller Centre page
 * (`https://seller.shopee.co.id/…`) it did not show before — a switch to a Seller Centre tab, or a navigation to a
 * Seller Centre page, its own pages included. That is where a sign-in, a sign-out or a shop switch shows. Another
 * site, or the same address again, reads nothing.
 */
export function rereadsShop(before: string | undefined, now: string | undefined): boolean {
  return now !== before && isSellerCentreUrl(now);
}

/** The key of the shop's read — one for the panel: Seller Centre's session is the browser's, whichever tab reads it. */
export const SHOP_USERNAME_KEY = ["swx", "shopUsername"] as const;

/**
 * THE SHOP SIGNED IN TO SELLER CENTRE, for the panel's header — ONE query, read when the panel opens and kept while
 * it stays open, and read again when its tab (`activeUrl`, the address the panel follows — the live entry's
 * `watchPanelTabUrl`, its own tab's) becomes a Seller Centre page (`rereadsShop`). A read already running answers for
 * that move (`cancelRefetch: false`): it was asked a moment ago, of the same session.
 *
 * `referenceQuery`: a name lookup, read to LABEL the header (rule 10's buy-out, by name) — nothing else re-reads it.
 * `retry: false`, as the panel's other reads through the worker: with no Seller Centre tab open each try opens one,
 * and not being signed in is not cured by asking again. It reads with or without a warehouse sign-in: it is Seller
 * Centre's, nothing of ours, and the header is on every state, the login too. A failure is no error on screen — the
 * header reads the extension's name — and is logged once.
 *
 * Never while the active tab is TikTok Shop's (marketplace.ts — the-panel-also-reads-tiktok-shop): the header names the
 * TikTok shop there (tiktokShop.ts, TikTok's own read), so a panel opened on a TikTok tab opens no Shopee tab. The last
 * answer is kept, and a Shopee Seller Centre tab reads again as before (`rereadsShop`).
 */
export function useShopUsername(activeUrl: string | undefined): PanelShop | undefined {
  const client = useShopeeOrderClient();
  const read = useQuery({
    queryKey: SHOP_USERNAME_KEY,
    queryFn: ({ signal }) => client.shopUsername({}, { signal }),
    enabled: marketplaceOfUrl(activeUrl) !== "tiktok",
    retry: false,
    ...referenceQuery,
  });
  const { refetch } = read;
  const seen = useRef(activeUrl);

  useEffect(() => {
    const before = seen.current;
    seen.current = activeUrl;

    if (rereadsShop(before, activeUrl)) {
      void refetch({ cancelRefetch: false });
    }
  }, [activeUrl, refetch]);

  useEffect(() => {
    if (read.error) {
      console.warn("San Warehouse Extension: ShopUsername failed — the header shows the extension's name", read.error);
    }
  }, [read.error]);

  return panelShopOf(read);
}
