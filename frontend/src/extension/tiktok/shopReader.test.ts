import { afterEach, describe, expect, it, vi } from "vitest";

import { GET_ALL_SELLERS, OPEN_SELLER_COOKIE, readTiktokShopPage } from "./shopReader";
import type { TiktokPageWait } from "./shopReader";

// The open shop's reader runs inside a TikTok Shop Seller Center tab; here it runs in Node over a fake page —
// `document.cookie` and `fetch` stubbed, `get_all_sellers` answered in the probe's shape (its 🔄 *Step 0*) with MADE-UP
// shops. Made-up values only — this repo is public.

const QUICK: TiktokPageWait = { waitMs: 200, everyMs: 5 };

const OPEN_ID = "7000000000000000001";
const OTHER_ID = "7000000000000000002";

/** One made-up `seller_map` entry, with more keys than the reader hands back — as the real one (a logo, a status). */
function shopEntry(sellerId: unknown, shopName: unknown, shopCode: unknown) {
  return { seller_id: sellerId, region: "ID", is_new: false, shop_status: 2, shop_name: shopName, logo: { url: "x" }, area_code: "62", shop_code: shopCode, is_visible: true };
}

/** A made-up `get_all_sellers` answer: one global seller holding `shops`. */
function allSellers(...shops: unknown[]) {
  return {
    code: 0,
    message: "success",
    data: {
      sellers_data: {
        "8000000000000000001": {
          global_seller: { global_seller_id: "8000000000000000001", seller_map: shops, status: 1, seller_type: 1, base_region: "ID", seller_name: "made up", biz_type: 1, unified_seller_id: "1" },
          operation_mode: 1,
        },
      },
    },
  };
}

/** A fake page: its cookie, and Seller Center's answer to get_all_sellers (a body and a status). */
function page(cookie: string, answer: { status?: number; body: string } = { body: JSON.stringify(allSellers(shopEntry(OPEN_ID, "Toko Contoh", "IDLCABC1DEF23"))) }) {
  const doc = { cookie };
  const fetch = vi.fn(async (_url: string, _init?: RequestInit) => ({ status: answer.status ?? 200, text: async () => answer.body }));

  vi.stubGlobal("document", doc);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readTiktokShopPage — the open shop read from inside a Seller Center page, as the probe read it", () => {
  it("POSTs get_all_sellers with {} — the page's cookies, a JSON body, no token or query", async () => {
    const { fetch } = page(`lang=id; ${OPEN_SELLER_COOKIE}=${OPEN_ID}; other=1`);

    const answer = await readTiktokShopPage(QUICK);

    expect(answer.signedIn).toBe(true);
    expect(GET_ALL_SELLERS).toBe("/api/v1/seller/workbench/get_all_sellers");
    expect(fetch.mock.calls).toEqual([
      [
        "/api/v1/seller/workbench/get_all_sellers",
        { method: "POST", credentials: "include", headers: { accept: "application/json", "content-type": "application/json" }, body: "{}" },
      ],
    ]);
  });

  it("hands back the cookie's open shop and every seller_map entry — only seller_id, shop_name and shop_code, raw", async () => {
    page(
      `${OPEN_SELLER_COOKIE}=${OPEN_ID}`,
      { body: JSON.stringify(allSellers(shopEntry(OTHER_ID, " Toko Lain ", "IDLCXYZ9QRS45"), shopEntry(OPEN_ID, "Toko Contoh", "IDLCABC1DEF23"))) },
    );

    expect(await readTiktokShopPage(QUICK)).toEqual({
      signedIn: true,
      openSellerId: OPEN_ID,
      shops: [
        { seller_id: OTHER_ID, shop_name: " Toko Lain ", shop_code: "IDLCXYZ9QRS45" },
        { seller_id: OPEN_ID, shop_name: "Toko Contoh", shop_code: "IDLCABC1DEF23" },
      ],
    });
  });

  it("reads the shops of EVERY global seller, in order, and passes odd values through for the mapping to judge", async () => {
    const body = allSellers(shopEntry(OPEN_ID, "Toko Contoh", "IDLCABC1DEF23"));
    (body.data.sellers_data as Record<string, unknown>)["8000000000000000002"] = {
      global_seller: { seller_map: [shopEntry(70002, 5, null)] },
    };
    (body.data.sellers_data as Record<string, unknown>)["8000000000000000003"] = { global_seller: { seller_map: "not a list" } };
    (body.data.sellers_data as Record<string, unknown>)["8000000000000000004"] = null;
    page(`${OPEN_SELLER_COOKIE}=${OPEN_ID}`, { body: JSON.stringify(body) });

    const answer = await readTiktokShopPage(QUICK);

    expect(answer.signedIn && answer.shops).toEqual([
      { seller_id: OPEN_ID, shop_name: "Toko Contoh", shop_code: "IDLCABC1DEF23" },
      { seller_id: 70002, shop_name: 5, shop_code: null },
    ]);
  });

  it("answers no shops when the answer holds no sellers_data — signed in all the same", async () => {
    page(`${OPEN_SELLER_COOKIE}=${OPEN_ID}`, { body: JSON.stringify({ code: 0, message: "success", data: {} }) });

    expect(await readTiktokShopPage(QUICK)).toEqual({ signedIn: true, openSellerId: OPEN_ID, shops: [] });
  });

  it("waits for the open-shop cookie, then asks — a page still signing in sets it late", async () => {
    const { doc, fetch } = page("lang=id");
    setTimeout(() => {
      doc.cookie = `lang=id; ${OPEN_SELLER_COOKIE}=${OPEN_ID}`;
    }, 20);

    const answer = await readTiktokShopPage({ waitMs: 2000, everyMs: 5 });

    expect(answer).toMatchObject({ signedIn: true, openSellerId: OPEN_ID });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("asks all the same when no cookie came within the wait — and hands back an empty open shop", async () => {
    const { fetch } = page("lang=id");

    const answer = await readTiktokShopPage(QUICK);

    expect(answer).toMatchObject({ signedIn: true, openSellerId: "" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reads a code other than 0 as not signed in, with Seller Center's code and message", async () => {
    page(`${OPEN_SELLER_COOKIE}=${OPEN_ID}`, { body: JSON.stringify({ code: 10000, message: "login expired", data: null }) });

    expect(await readTiktokShopPage(QUICK)).toEqual({ signedIn: false, reason: "Seller Center does not name its shops (10000 login expired)" });
  });

  it("reads an answer that is not JSON as not signed in — code -1, its status and start", async () => {
    page("", { status: 302, body: "<html>login</html>" });

    expect(await readTiktokShopPage(QUICK)).toEqual({
      signedIn: false,
      reason: "Seller Center does not name its shops (-1 HTTP 302: <html>login</html>)",
    });
  });

  it("reads a code that is not a number as not signed in", async () => {
    page(`${OPEN_SELLER_COOKIE}=${OPEN_ID}`, { body: JSON.stringify({ code: "0", message: 7 }) });

    expect(await readTiktokShopPage(QUICK)).toEqual({ signedIn: false, reason: "Seller Center does not name its shops (-1 )" });
  });
});
