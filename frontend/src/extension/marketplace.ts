// WHICH MARKETPLACE'S SELLER CENTRE A TAB SHOWS — the ONE place the side panel asks it
// (the-panel-also-reads-tiktok-shop, docs/technical/frontend/san_warehouse_extension_decision.md: one panel, the
// marketplace read from the active tab, each marketplace its own reader and contract). The panel picks its view by it
// (pages/sidepanel/index.tsx): a Shopee tab exactly as before, a TikTok tab the TikTok view.
//
// ⚠ NOTHING HERE MAY IMPORT: a content script or the service worker may take it later, and Chrome loads neither with
// the app's code.

/** A marketplace whose Seller Centre the panel tells apart. */
export type Marketplace = "shopee" | "tiktok";

/** Shopee Seller Centre's host — the pages the panel has read from the start (services/shopeeOrder.ts
 *  `SELLER_CENTRE_HOME`, `https://seller.shopee.co.id/`). */
export const SHOPEE_SELLER_HOSTS: readonly string[] = ["seller.shopee.co.id"];

/**
 * TikTok Shop Seller Center's hosts. ⚠ UNCONFIRMED — the owner has no TikTok Shop account yet, so no address of his
 * signed-in Seller Center has been seen (its 🔄 *The skeleton first — no TikTok account yet*). These are the hosts
 * TikTok Shop Indonesia's Seller Center is known by; the probe (step 0) confirms or replaces them, and #307 then gives
 * the manifest the confirmed ones. ONE list, so that change is one line.
 */
export const TIKTOK_SELLER_HOSTS: readonly string[] = ["seller-id.tiktok.com", "seller.tiktokshop.com", "seller-id.tokopedia.com"];

/**
 * The marketplace whose Seller Centre `url` is on — `undefined` for any other page (another site, a malformed or
 * missing address, plain http). The HOST decides, exactly: a page of the host, never a host that only starts or ends
 * like one (`seller.shopee.co.id.example.com`).
 */
export function marketplaceOfUrl(url: string | undefined): Marketplace | undefined {
  const host = sellerHostOf(url);

  if (host === undefined) {
    return undefined;
  }

  if (SHOPEE_SELLER_HOSTS.includes(host)) {
    return "shopee";
  }

  if (TIKTOK_SELLER_HOSTS.includes(host)) {
    return "tiktok";
  }

  return undefined;
}

/** The host of an https address, lowercase — `undefined` for none, a malformed one, or another scheme. */
function sellerHostOf(url: string | undefined): string | undefined {
  if (url === undefined) {
    return undefined;
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }

  if (parsed.protocol !== "https:") {
    return undefined;
  }

  return parsed.hostname.toLowerCase();
}
