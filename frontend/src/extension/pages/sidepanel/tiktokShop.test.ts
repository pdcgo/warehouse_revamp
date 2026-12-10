import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { ShopIdentityResponseSchema } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { rereadsTiktokShop, tiktokPanelShopOf } from "./tiktokShop";

// THE TIKTOK SHOP THE HEADER NAMES (the-panel-also-reads-tiktok-shop, step 1 — #307): what the header shows of
// ShopIdentity's read, and which moves of the active tab read it again. Made-up shops only.

const OPEN_ID = "7000000000000000001";
const answer = (shopId: string, shopName: string, shopCode: string) => create(ShopIdentityResponseSchema, { shopId, shopName, shopCode });

describe("tiktokPanelShopOf — what the header shows of the read", () => {
  it("names the shop by its name, trimmed — its code kept for the hover", () => {
    expect(tiktokPanelShopOf({ status: "success", data: answer(` ${OPEN_ID} `, " Toko Contoh ", " IDLCABC1DEF23 ") })).toEqual({
      shopId: OPEN_ID,
      title: "Toko Contoh",
      shopCode: "IDLCABC1DEF23",
    });
  });

  it("names the shop by its code when TikTok gave no name — and keeps no separate hover", () => {
    expect(tiktokPanelShopOf({ status: "success", data: answer(OPEN_ID, "  ", "IDLCABC1DEF23") })).toEqual({ shopId: OPEN_ID, title: "IDLCABC1DEF23" });
  });

  it("names it without a code when TikTok gave none", () => {
    expect(tiktokPanelShopOf({ status: "success", data: answer(OPEN_ID, "Toko Contoh", "") })).toEqual({ shopId: OPEN_ID, title: "Toko Contoh" });
  });

  it("is nothing while unknown — pending, failed, no id, or nothing to name it by", () => {
    expect(tiktokPanelShopOf({ status: "pending" })).toBeUndefined();
    expect(tiktokPanelShopOf({ status: "error" })).toBeUndefined();
    // A failed re-read drops the shop it kept: the session it named may be gone.
    expect(tiktokPanelShopOf({ status: "error", data: answer(OPEN_ID, "Toko Contoh", "") })).toBeUndefined();
    expect(tiktokPanelShopOf({ status: "success" })).toBeUndefined();
    expect(tiktokPanelShopOf({ status: "success", data: answer("  ", "Toko Contoh", "IDLCABC1DEF23") })).toBeUndefined();
    expect(tiktokPanelShopOf({ status: "success", data: answer(OPEN_ID, " ", " ") })).toBeUndefined();
  });
});

describe("rereadsTiktokShop — which moves of the active tab read the shop again", () => {
  const LIST = "https://seller-id.tokopedia.com/order?tab=all";
  const ORDER = "https://seller-id.tokopedia.com/order/detail?order_no=1&shop_region=ID";

  it("reads again when the tab becomes a TikTok Shop Seller Center page — a switch to one, or a move within it", () => {
    expect(rereadsTiktokShop("https://seller.shopee.co.id/portal/sale/order", LIST)).toBe(true);
    expect(rereadsTiktokShop(undefined, LIST)).toBe(true);
    expect(rereadsTiktokShop(LIST, ORDER)).toBe(true);
    expect(rereadsTiktokShop("https://example.com/", "https://seller-id.tiktok.com/")).toBe(true);
  });

  it("reads nothing for the same address, a Shopee page, or any other site", () => {
    expect(rereadsTiktokShop(LIST, LIST)).toBe(false);
    expect(rereadsTiktokShop(LIST, "https://seller.shopee.co.id/portal/sale/order")).toBe(false);
    expect(rereadsTiktokShop(LIST, "https://example.com/")).toBe(false);
    expect(rereadsTiktokShop(LIST, undefined)).toBe(false);
  });
});
