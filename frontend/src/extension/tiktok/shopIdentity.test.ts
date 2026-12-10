import { describe, expect, it } from "vitest";

import { tiktokShopOf } from "./shopIdentity";
import type { TiktokSellerMapEntry } from "./shopReader";

// SELLER CENTER'S SHOPS → THE OPEN SHOP (the-panel-also-reads-tiktok-shop, step 1): the cookie names the open shop
// among get_all_sellers' seller_map entries; ids stay exact text. Made-up shops only — this repo is public.

const OPEN_ID = "7000000000000000001";
const OTHER_ID = "7000000000000000002";

const entry = (seller_id: unknown, shop_name: unknown = "Toko Contoh", shop_code: unknown = "IDLCABC1DEF23"): TiktokSellerMapEntry => ({
  seller_id,
  shop_name,
  shop_code,
});

describe("tiktokShopOf — which shop Seller Center has open", () => {
  it("names the entry whose seller_id is the cookie's — its id exact, name and code trimmed", () => {
    expect(
      tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(OTHER_ID, "Toko Lain", "IDLCXYZ9QRS45"), entry(OPEN_ID, "  Toko Contoh ", " IDLCABC1DEF23 ")] }),
    ).toEqual({ known: true, shop: { shopId: OPEN_ID, shopName: "Toko Contoh", shopCode: "IDLCABC1DEF23" } });
  });

  it("keeps all 19 digits of an id beyond a JS number's reach — never parsed as a number", () => {
    const big = "9007199254740993123";

    expect(tiktokShopOf({ openSellerId: big, shops: [entry(big)] })).toMatchObject({ known: true, shop: { shopId: big } });
  });

  it("answers an empty name or code when TikTok gave none, blank, or not text — the shop is still named", () => {
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(OPEN_ID, "  ", null)] })).toEqual({
      known: true,
      shop: { shopId: OPEN_ID, shopName: "", shopCode: "" },
    });
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(OPEN_ID, 42, { code: 1 })] })).toEqual({
      known: true,
      shop: { shopId: OPEN_ID, shopName: "", shopCode: "" },
    });
  });

  it("takes an id only as text of digits: a number, blank, missing or other text is no shop", () => {
    for (const odd of [7000000000000001, "", "  ", undefined, null, "70000abc", { id: OPEN_ID }]) {
      expect(tiktokShopOf({ openSellerId: "", shops: [entry(odd)] })).toEqual({
        known: false,
        reason: "Seller Center does not say which of its 0 shop(s) is open",
      });
    }
    // A trimmed id still matches the cookie.
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(` ${OPEN_ID} `)] })).toMatchObject({ known: true, shop: { shopId: OPEN_ID } });
  });

  it("names no shop when the cookie's shop is not among them — the page and its list disagree", () => {
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(OTHER_ID)] })).toEqual({
      known: false,
      reason: "the open shop is not among Seller Center's 1 shop(s)",
    });
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [] })).toEqual({
      known: false,
      reason: "the open shop is not among Seller Center's 0 shop(s)",
    });
  });

  it("with no cookie, names the ONLY shop — and none of several", () => {
    expect(tiktokShopOf({ openSellerId: "", shops: [entry(OPEN_ID)] })).toMatchObject({ known: true, shop: { shopId: OPEN_ID } });
    expect(tiktokShopOf({ openSellerId: "  ", shops: [entry(OPEN_ID), entry(OTHER_ID)] })).toEqual({
      known: false,
      reason: "Seller Center does not say which of its 2 shop(s) is open",
    });
  });

  it("reads the cookie as the open shop even when a non-shop entry sits beside it", () => {
    expect(tiktokShopOf({ openSellerId: OPEN_ID, shops: [entry(undefined), entry(OPEN_ID)] })).toMatchObject({
      known: true,
      shop: { shopId: OPEN_ID },
    });
  });
});
