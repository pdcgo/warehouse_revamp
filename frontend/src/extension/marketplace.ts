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
 * TikTok Shop Seller Center's CONFIRMED host — the one the probe of the owner's signed-in Seller Center saw (its 🔄
 * *Step 0 — the probe*, 2026-12-10): TikTok Shop's Indonesian Seller Center after the Tokopedia merge. The manifest's
 * host_permissions grant it (extension/public/manifest.json — buildManifest.test.ts holds them equal), so the panel
 * sees a tab's address there and its readers run in it; the dev copy's page clients are on it too.
 */
export const TIKTOK_SELLER_HOST = "seller-id.tokopedia.com";

/**
 * TikTok Shop Seller Center's other known hosts. ⚠ UNCONFIRMED — never seen in the owner's Seller Center, so the
 * manifest grants neither: the CS build never sees a tab's address on them. The dev copy (which sees every address)
 * still takes them for TikTok's, and its readers read the confirmed host.
 */
export const TIKTOK_UNCONFIRMED_HOSTS: readonly string[] = ["seller-id.tiktok.com", "seller.tiktokshop.com"];

/** Every host the panel takes for TikTok Shop's Seller Center — the confirmed one first. ONE list, so a host the
 *  owner's Seller Center moves to is one line. */
export const TIKTOK_SELLER_HOSTS: readonly string[] = [TIKTOK_SELLER_HOST, ...TIKTOK_UNCONFIRMED_HOSTS];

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
