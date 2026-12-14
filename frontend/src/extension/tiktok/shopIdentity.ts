import { textOf } from "../shopee/getOneOrder";
import type { TiktokSellerMapEntry } from "./shopReader";

// SELLER CENTER'S SHOPS → WHAT `TiktokOrderService.ShopIdentity` ANSWERS (the-panel-also-reads-tiktok-shop, step 1 —
// docs/technical/frontend/san_warehouse_extension_decision.md). The reader (tiktok/shopReader.ts) hands back every
// `seller_map` entry of `get_all_sellers` and the open-shop cookie, raw; this file picks the open shop and checks its
// values. Pure, so it is unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping:
//   a shop's id ← `seller_id` — text of digits, trimmed; anything else (a number — 19 digits do not survive a JS number
//     —, blank, missing) and the entry is no shop ·
//   the open shop ← the entry whose id IS the cookie's `oec_seller_id_unified_seller_env` (the probe: always one of
//     them); a cookie naming none of them → no shop (failed_precondition — the page and its list disagree, so naming
//     either would guess) · no cookie at all → the ONLY shop when Seller Center names exactly one, else no shop ·
//   name ← `shop_name`, trimmed; code ← `shop_code`, trimmed — blank or not text → "" (the answer's empty).
// A `*` is text here: the shop is the seller's own, not a buyer's detail.

/** The open shop as ShopIdentity answers it. */
export interface TiktokShopIdentity {
  shopId: string;
  shopName: string;
  shopCode: string;
}

/** The open shop — or why Seller Center's answer names none (ShopIdentity then fails `failed_precondition`). */
export type TiktokShopRead = { known: true; shop: TiktokShopIdentity } | { known: false; reason: string };

/** A shop id as Seller Center writes it: text of digits, trimmed — else none. */
function sellerIdOf(value: unknown): string | undefined {
  const text = textOf(value);

  return text !== undefined && /^[0-9]+$/.test(text) ? text : undefined;
}

/** The open shop of Seller Center's answer — see the mapping above. */
export function tiktokShopOf(answer: { openSellerId: string; shops: readonly TiktokSellerMapEntry[] }): TiktokShopRead {
  const shops = answer.shops.flatMap((entry) => {
    const shopId = sellerIdOf(entry.seller_id);

    return shopId === undefined ? [] : [{ shopId, shopName: textOf(entry.shop_name) ?? "", shopCode: textOf(entry.shop_code) ?? "" }];
  });
  const open = answer.openSellerId.trim();

  if (open !== "") {
    const shop = shops.find((candidate) => candidate.shopId === open);

    return shop !== undefined
      ? { known: true, shop }
      : { known: false, reason: `the open shop is not among Seller Center's ${shops.length} shop(s)` };
  }

  if (shops.length === 1) {
    return { known: true, shop: shops[0]! };
  }

  return { known: false, reason: `Seller Center does not say which of its ${shops.length} shop(s) is open` };
}
