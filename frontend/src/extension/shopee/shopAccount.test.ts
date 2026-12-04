import { describe, expect, it } from "vitest";

import { shopUsernameOf } from "./shopAccount";
import type { ShopeeAccount } from "./shopAccount";

// Seller Centre's two account reads → ShopUsername's answer. Made-up values only — this repo is public.

/** The account reads as the reader hands them back — a made-up shop, `user_info` answered. */
const account = (user: Partial<ShopeeAccount["user_info"]> = {}, shop: Partial<ShopeeAccount["shop_info"]["data"]> = {}): ShopeeAccount => ({
  user_info: { code: 0, message: "", data: { user_name: "toko.contoh" }, ...user },
  shop_info: { data: { shop_id: 880000001, name: "Toko Contoh", ...shop } },
});

describe("shopUsernameOf — the shop's username, id and name from Seller Centre's account reads", () => {
  it("answers user_info's user_name as the username, shop_info's shop_id and name as the shop", () => {
    expect(shopUsernameOf(account())).toEqual({ signedIn: true, username: "toko.contoh", shopId: 880000001n, shopName: "Toko Contoh" });
  });

  it("trims the username and the shop's name", () => {
    expect(shopUsernameOf(account({ data: { user_name: "  toko.contoh \n" } }, { name: " Toko Contoh  " }))).toEqual({
      signedIn: true,
      username: "toko.contoh",
      shopId: 880000001n,
      shopName: "Toko Contoh",
    });
  });

  it("keeps a * in the username and the name as text — the account is the shop's own, nothing masked", () => {
    const read = shopUsernameOf(account({ data: { user_name: "toko*contoh" } }, { name: "Toko *Promo*" }));

    expect(read).toMatchObject({ username: "toko*contoh", shopName: "Toko *Promo*" });
  });

  for (const [what, userName] of [
    ["missing", undefined],
    ["empty", ""],
    ["blank", "   "],
    ["not text", 12345],
    ["null", null],
  ] as const) {
    it(`a username ${what} → not signed in: the call fails failed_precondition`, () => {
      expect(shopUsernameOf(account({ data: { user_name: userName } }))).toEqual({ signedIn: false, reason: "Seller Centre names no user" });
    });
  }

  it("user_info answering a code other than 0 → not signed in, with Shopee's code and message — even with a user_name", () => {
    expect(shopUsernameOf(account({ code: 2, message: "not login" }))).toEqual({ signedIn: false, reason: "the account does not read (2 not login)" });
    expect(shopUsernameOf(account({ code: -1, message: "HTTP 502: <html>Bad Gateway</html>", data: { user_name: undefined } }))).toEqual({
      signedIn: false,
      reason: "the account does not read (-1 HTTP 502: <html>Bad Gateway</html>)",
    });
    expect(shopUsernameOf(account({ code: "0", message: undefined }))).toEqual({ signedIn: false, reason: "the account does not read (0 )" });
  });

  it("leaves the shop's id unset unless it is a whole number above 0", () => {
    for (const shopId of [undefined, null, "880000001", 0, -5, 1.5, Number.MAX_SAFE_INTEGER + 2, Number.NaN]) {
      const read = shopUsernameOf(account({}, { shop_id: shopId }));

      expect(read).toEqual({ signedIn: true, username: "toko.contoh", shopId: undefined, shopName: "Toko Contoh" });
    }

    expect(shopUsernameOf(account({}, { shop_id: 1 }))).toMatchObject({ shopId: 1n });
  });

  it("leaves the shop's name unset when blank or not text — the username still answers", () => {
    for (const name of [undefined, null, "", "  ", 42]) {
      expect(shopUsernameOf(account({}, { name }))).toEqual({ signedIn: true, username: "toko.contoh", shopId: 880000001n, shopName: undefined });
    }
  });

  it("answers the username alone when shop_info gave neither", () => {
    expect(shopUsernameOf(account({}, { shop_id: undefined, name: undefined }))).toEqual({
      signedIn: true,
      username: "toko.contoh",
      shopId: undefined,
      shopName: undefined,
    });
  });
});
