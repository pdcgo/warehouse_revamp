import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { ShopUsernameResponseSchema } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { panelShopOf, rereadsShop } from "./shopUsername";

// THE HEADER'S SHOP (*The side panel's title is the shop's Shopee username*): what of ShopUsername's read the header
// shows, and which moves of the active tab read it again. Made-up shops only.

const answer = (username: string, shopName?: string) =>
  create(ShopUsernameResponseSchema, shopName === undefined ? { username, shopId: 900001n } : { username, shopId: 900001n, shopName });

const ORDER_PAGE = "https://seller.shopee.co.id/portal/sale/order/123456789";
const ORDER_LIST = "https://seller.shopee.co.id/portal/sale/order?type=toship";
const SELLER_CENTRE_HOME = "https://seller.shopee.co.id/";
const WEB_APP = "http://localhost:5174/orders";

describe("panelShopOf — what the header shows", () => {
  it("names the shop by its username, the shop's name kept for the hover, Shopee's id for the shop pickers", () => {
    expect(panelShopOf({ status: "success", data: answer("toko.contoh", "Toko Contoh Official") })).toStrictEqual({
      username: "toko.contoh",
      shopName: "Toko Contoh Official",
      shopId: 900001n,
    });
  });

  it("trims both, and leaves out a shop name Shopee did not give or gave blank", () => {
    expect(panelShopOf({ status: "success", data: answer("  toko.contoh ", "  Toko Contoh  ") })).toStrictEqual({
      username: "toko.contoh",
      shopName: "Toko Contoh",
      shopId: 900001n,
    });
    expect(panelShopOf({ status: "success", data: answer("toko.contoh") })).toStrictEqual({ username: "toko.contoh", shopId: 900001n });
    expect(panelShopOf({ status: "success", data: answer("toko.contoh", "   ") })).toStrictEqual({ username: "toko.contoh", shopId: 900001n });
  });

  it("leaves out a shop id Shopee did not give, or gave as 0 (the pickers then remember the shop by its username)", () => {
    const noId = create(ShopUsernameResponseSchema, { username: "toko.contoh", shopName: "Toko Contoh" });
    const zero = create(ShopUsernameResponseSchema, { username: "toko.contoh", shopId: 0n });

    expect(panelShopOf({ status: "success", data: noId })).toStrictEqual({ username: "toko.contoh", shopName: "Toko Contoh" });
    expect(panelShopOf({ status: "success", data: zero })).toStrictEqual({ username: "toko.contoh" });
  });

  it("is unknown while the first read runs", () => {
    expect(panelShopOf({ status: "pending" })).toBeUndefined();
  });

  it("is unknown when the read failed — not signed in to Seller Centre, the worker failing", () => {
    expect(panelShopOf({ status: "error" })).toBeUndefined();
  });

  it("drops the shop it showed when a re-read fails — the session it named may be gone", () => {
    expect(panelShopOf({ status: "error", data: answer("toko.contoh", "Toko Contoh Official") })).toBeUndefined();
  });

  it("is unknown on an answer naming no one (the route never sends one; the header still never draws a blank)", () => {
    expect(panelShopOf({ status: "success", data: answer("   ", "Toko Contoh Official") })).toBeUndefined();
    expect(panelShopOf({ status: "success" })).toBeUndefined();
  });
});

describe("rereadsShop — the active tab's moves that read the shop again", () => {
  it("reads again when the active tab becomes a Seller Centre page — from no address the panel may read, or another site", () => {
    expect(rereadsShop(undefined, ORDER_PAGE)).toBe(true);
    expect(rereadsShop(WEB_APP, SELLER_CENTRE_HOME)).toBe(true);
  });

  it("reads again on a navigation inside Seller Centre — where a sign-in or a shop switch lands", () => {
    expect(rereadsShop(ORDER_LIST, ORDER_PAGE)).toBe(true);
    expect(rereadsShop(SELLER_CENTRE_HOME, ORDER_LIST)).toBe(true);
  });

  it("does not read for another site, nor for the same address again", () => {
    expect(rereadsShop(ORDER_PAGE, WEB_APP)).toBe(false);
    expect(rereadsShop(ORDER_PAGE, undefined)).toBe(false);
    expect(rereadsShop(undefined, WEB_APP)).toBe(false);
    expect(rereadsShop(undefined, undefined)).toBe(false);
    expect(rereadsShop(ORDER_PAGE, ORDER_PAGE)).toBe(false);
  });

  it("takes only Seller Centre's own host, over https", () => {
    expect(rereadsShop(undefined, "https://shopee.co.id/")).toBe(false);
    expect(rereadsShop(undefined, "http://seller.shopee.co.id/")).toBe(false);
    expect(rereadsShop(undefined, "https://seller.shopee.co.id.example.com/")).toBe(false);
  });
});
