import { afterEach, describe, expect, it, vi } from "vitest";

import { readShopeeOrderPage } from "./pageReader";
import type { ShopeeOrderPageAnswer, ShopeeOrderPageRun } from "./pageReader";

// The order page's reader runs inside a Seller Centre tab; here it runs in Node over a fake page — `document.cookie`,
// `location` and `fetch` stubbed. Made-up values only — this repo is public.

const ORDER_PAGE = { href: "https://seller.shopee.co.id/portal/sale/order/123456789", host: "seller.shopee.co.id", pathname: "/portal/sale/order/123456789" };
const QUICK: ShopeeOrderPageRun = { orderId: "123456789", waitMs: 200, everyMs: 5 };

const SHOP_INFO = "/api/selleraccount/shop_info/";
const GET_ONE_ORDER = "/api/v3/order/get_one_order";
const GET_PACKAGE = "/api/v3/order/get_package";
const INCOME = "/api/v4/accounting/pc/seller_income/income_detail/get_order_income_components";

/** Seller Centre's `get_order_income_components` answer for a made-up order (shapes from the #494 probe) — more keys
 *  than the reader hands back, as the real one: each top line with its `sub_breakdown`, amounts in 1/100 000 rupiah. */
const INCOME_ANSWER = {
  code: 0,
  message: "success",
  user_message: "",
  data: {
    order_info: { order_id: 123456789, order_sn: "251204ABCDEFGH", status: 2 },
    seller_income_breakdown: {
      breakdown: [
        {
          field_id: 1,
          field_name: "MERCHANDISE_SUBTOTAL",
          display_name: "Subtotal Pesanan",
          amount: 10_000_000_000,
          hide_amount: false,
          sub_breakdown: [{ field_id: 2, field_name: "PRODUCT_PRICE", display_name: "Harga Produk", amount: 10_000_000_000 }],
        },
        {
          field_id: 4100,
          field_name: "PLATFORM_FEES",
          display_name: "Biaya Platform",
          amount: -800_000_000,
          hide_amount: false,
          sub_breakdown: [
            { field_id: 151, field_name: "COMMISSION_FEE", display_name: "Biaya Administrasi", amount: -600_000_000 },
            { field_id: 176, field_name: "SELLER_ORDER_PROCESSING_FEE", display_name: "Biaya Proses Pesanan", amount: -200_000_000 },
          ],
        },
        { field_id: 250, field_name: "ESCROW_AMOUNT", display_name: "Estimasi Total Penghasilan", amount: 9_200_000_000, hide_amount: false },
      ],
    },
    error_codes: [0],
  },
};

/** Seller Centre's `get_one_order` data for a made-up order — more keys than the reader hands back, as the real one. */
const ORDER_DATA = {
  shop_id: 1,
  order_id: 123456789,
  order_sn: "251204ABCDEFGH",
  total_price: "125000",
  shipping_fee: "10000",
  price_before_discount: "130000",
  create_time: 1796000000,
  ship_by_date: 1796172800,
  arrange_pickup_by_date: 1796172800,
  fulfillment_carrier_name: "J&T Express",
  checkout_carrier_name: "Hemat Kargo",
  actual_carrier: "Kurir Lain",
  masking_carrier_name: "Kurir Samaran",
  buyer_user: { user_id: 9, user_name: "pembeli.contoh", portrait: "x" },
  buyer_address_name: "B*********o",
  buyer_address_phone: "******00",
  shipping_address: "*****ng Contoh Raya No. 12, RT.03/RW.05, Pondok Contoh, KOTA CONTOH, KEBAYORAN BARU, DKI JAKARTA, ID, 12140",
  seller_address: { name: "Toko Contoh", phone: "x" },
  remark: "",
  note: "",
  status_info_v2: { status: "Belum Bayar" },
  order_items: [
    {
      amount: 2,
      order_price: "45000",
      item_id: 5,
      bundle_deal_id: 0,
      item_list: [],
      product: { name: "Kaos Polos Katun", images: ["a"] },
      item_model: { name: "Hitam, L", sku: "KPK-HL" },
    },
  ],
};

/** Seller Centre's `get_package` data for the same order, shipped (made up) — more keys than the reader hands back, as
 *  the real one: one package, the courier's resi AND Shopee's own number, its history newest first. */
const PACKAGE_DATA = {
  order_info: {
    order_id: 123456789,
    split_up: 0,
    package_list: [
      {
        package_number: "OFG000000000001",
        parcel_no: 1,
        channel_id: 80001,
        status: 2,
        consignment_no: "SWXC0000000000001",
        third_party_tn: "SWX00000000001T",
        first_mile_tn: "",
        plp_number: "",
        checkout_carrier_name: "Hemat Kargo",
        fulfillment_carrier_name: "J&T Express",
        shipping_status: 2,
        package_logistics_status: 2,
        tracking_info: [
          { id: 2, ctime: 1796300000, description: "Paket tiba di gudang sortir Kota Contoh.", flag: 0, logid: 0 },
          { id: 1, ctime: 1796200000, description: "Paket telah diserahkan ke kurir.", flag: 0, logid: 0 },
        ],
        items: [{ item_id: 5, model_id: 6, amount: 2 }],
      },
    ],
  },
  order_action: { can_cancel: false },
};

/** What the reader hands back of PACKAGE_DATA — only the fields the tracking mapping reads, raw. */
const PACKAGES = [
  {
    third_party_tn: "SWX00000000001T",
    consignment_no: "SWXC0000000000001",
    tracking_info: [
      { ctime: 1796300000, description: "Paket tiba di gudang sortir Kota Contoh." },
      { ctime: 1796200000, description: "Paket telah diserahkan ke kurir." },
    ],
  },
];

/** One stubbed API path's answer: a body and a status — or the call itself failing (`throws`, a network error). */
type Stubbed = { status?: number; body: string; throws?: boolean };

/** A fake page: its cookie, its address, and Seller Centre's answer per API path. */
function page(cookie: string, location: Partial<Location>, answers: Record<string, Stubbed> = {}) {
  const doc = { cookie };
  const byPath: Record<string, Stubbed> = {
    [SHOP_INFO]: { body: '{"code":0,"data":{}}' },
    [GET_ONE_ORDER]: { body: JSON.stringify({ code: 0, message: "success", user_message: "", data: ORDER_DATA }) },
    [GET_PACKAGE]: { body: JSON.stringify({ code: 0, message: "success", user_message: "", data: PACKAGE_DATA }) },
    ...answers,
  };
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const answer = byPath[url.split("?")[0]!] ?? { status: 404, body: "<html>no such stub</html>" };

    if (answer.throws) {
      throw new TypeError("Failed to fetch");
    }

    return { status: answer.status ?? 200, text: async () => answer.body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("location", location);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("readShopeeOrderPage — Seller Centre read from inside the page, as San Remote reads it", () => {
  it("checks the session, then asks get_one_order and get_package for the order's id — the page's cookies, SPC_CDS in the query", async () => {
    const { fetch } = page("language=id; SPC_CDS=abc-123; SPC_EC=x", ORDER_PAGE);

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer.signedIn && answer.found).toBe(true);
    expect(fetch.mock.calls.map((call) => call[0])).toEqual([
      "/api/selleraccount/shop_info/?SPC_CDS=abc-123&SPC_CDS_VER=2",
      "/api/v3/order/get_one_order?SPC_CDS=abc-123&SPC_CDS_VER=2&order_id=123456789",
      "/api/v3/order/get_package?SPC_CDS=abc-123&SPC_CDS_VER=2&order_id=123456789",
      // The income breakdown, beside get_package (#496).
      `${INCOME}?SPC_CDS=abc-123&SPC_CDS_VER=2`,
    ]);
    expect(fetch.mock.calls[2]).toEqual([expect.any(String), { credentials: "include", headers: { accept: "application/json" } }]);
  });

  // The order's INCOME BREAKDOWN (an-order-carries-its-marketplace-deductions; the guard is incomeBreakdown.ts's).
  it("asks get_order_income_components — POST, the id as a JSON NUMBER, component 2 — and hands back its code, error codes and top lines raw", async () => {
    const { fetch } = page("SPC_CDS=abc-123", ORDER_PAGE, { [INCOME]: { body: JSON.stringify(INCOME_ANSWER) } });

    const answer = await readShopeeOrderPage(QUICK);

    expect(fetch.mock.calls[3]).toEqual([
      `${INCOME}?SPC_CDS=abc-123&SPC_CDS_VER=2`,
      {
        method: "POST",
        credentials: "include",
        headers: { accept: "application/json", "content-type": "application/json" },
        body: '{"order_id":123456789,"components":[2]}',
      },
    ]);
    // The top lines only — their sub-lines and Shopee's other keys left behind — and the order and packages as ever.
    expect(answer).toMatchObject({ signedIn: true, found: true, packages: PACKAGES });
    expect(answer.signedIn && answer.found && answer.income).toEqual({
      code: 0,
      error_codes: [0],
      breakdown: [
        { field_name: "MERCHANDISE_SUBTOTAL", display_name: "Subtotal Pesanan", amount: 10_000_000_000, hide_amount: false },
        { field_name: "PLATFORM_FEES", display_name: "Biaya Platform", amount: -800_000_000, hide_amount: false },
        { field_name: "ESCROW_AMOUNT", display_name: "Estimasi Total Penghasilan", amount: 9_200_000_000, hide_amount: false },
      ],
    });
  });

  it("writes the id into the body as digits — a leading zero dropped, so it stays a JSON number", async () => {
    const { fetch } = page("SPC_CDS=abc-123", ORDER_PAGE, { [INCOME]: { body: JSON.stringify(INCOME_ANSWER) } });

    await readShopeeOrderPage({ ...QUICK, orderId: "00123456789" });

    expect((fetch.mock.calls[3]?.[1] as RequestInit | undefined)?.body).toBe('{"order_id":123456789,"components":[2]}');
  });

  it("hands back a refusing answer raw (the guard reads its code) — and NO income when the call throws or is not JSON", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [INCOME]: { body: '{"code":10001,"message":"no permission","data":null}' } });
    const refused = await readShopeeOrderPage(QUICK);

    expect(refused.signedIn && refused.found && refused.income).toEqual({ code: 10001, error_codes: undefined, breakdown: undefined });

    for (const failure of [{ status: 500, body: "<html>Internal Server Error</html>" }, { body: "", throws: true }]) {
      page("SPC_CDS=abc-123", ORDER_PAGE, { [INCOME]: failure });
      const answer = await readShopeeOrderPage(QUICK);

      expect(answer.signedIn && answer.found).toBe(true);
      expect("income" in answer).toBe(false);
      expect(answer.signedIn && answer.found && answer.packages).toEqual(PACKAGES);
    }
  });

  it("hands back only the fields the mapping reads, raw — masks and all (the mapping drops them, outside the page)", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE);

    expect(await readShopeeOrderPage(QUICK)).toEqual({
      signedIn: true,
      found: true,
      order: {
        order_sn: "251204ABCDEFGH",
        total_price: "125000",
        create_time: 1796000000,
        ship_by_date: 1796172800,
        fulfillment_carrier_name: "J&T Express",
        checkout_carrier_name: "Hemat Kargo",
        actual_carrier: "Kurir Lain",
        buyer_user: { user_name: "pembeli.contoh" },
        buyer_address_name: "B*********o",
        buyer_address_phone: "******00",
        shipping_address: ORDER_DATA.shipping_address,
        order_items: [{ amount: 2, order_price: "45000", product: { name: "Kaos Polos Katun" }, item_model: { name: "Hitam, L" } }],
        status_info_v2: { status: "Belum Bayar" },
      },
      packages: PACKAGES,
    } satisfies ShopeeOrderPageAnswer);
  });

  it("hands back what is there when Seller Centre's data lacks keys or is not an object", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { body: '{"code":0,"data":{"order_sn":"251204ABCDEFGH","order_items":[null,{"product":"x"}]}}' } });
    const answer = await readShopeeOrderPage(QUICK);

    expect(answer.signedIn && answer.found && answer.order.order_sn).toBe("251204ABCDEFGH");
    expect(answer.signedIn && answer.found && answer.order.buyer_user).toEqual({ user_name: undefined });
    expect(answer.signedIn && answer.found && answer.order.order_items).toEqual([
      { amount: undefined, order_price: undefined, product: { name: undefined }, item_model: { name: undefined } },
      { amount: undefined, order_price: undefined, product: { name: undefined }, item_model: { name: undefined } },
    ]);

    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { body: '{"code":0,"data":null}' } });
    const empty = await readShopeeOrderPage(QUICK);

    expect(empty.signedIn && empty.found && empty.order.order_items).toEqual([]);
    expect(empty.signedIn && empty.found && empty.order.order_sn).toBeUndefined();
    expect(empty.signedIn && empty.found && empty.order.status_info_v2).toEqual({ status: undefined });
  });

  it("hands back Shopee's status words raw — `status_info_v2.status` — and no status when that key is not an object", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, {
      [GET_ONE_ORDER]: { body: '{"code":0,"data":{"order_sn":"251204ABCDEFGH","status":4,"status_info_v2":{"status":" Sudah Kirim ","status_description":"x"}}}' },
    });
    const shipped = await readShopeeOrderPage(QUICK);

    expect(shipped.signedIn && shipped.found && shipped.order.status_info_v2).toEqual({ status: " Sudah Kirim " });

    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { body: '{"code":0,"data":{"order_sn":"251204ABCDEFGH","status_info_v2":"Sudah Kirim"}}' } });
    const odd = await readShopeeOrderPage(QUICK);

    expect(odd.signedIn && odd.found && odd.order.status_info_v2).toEqual({ status: undefined });
  });

  it("answers found: false with Seller Centre's code and message when get_one_order does not answer code 0", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { body: '{"code":1000404,"message":"order not found","data":null}' } });

    expect(await readShopeeOrderPage(QUICK)).toEqual({ signedIn: true, found: false, code: 1000404, message: "order not found" });
  });

  it("answers found: false when get_one_order's answer is not JSON — its status and start as the message", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { status: 502, body: "<html>Bad Gateway</html>" } });

    expect(await readShopeeOrderPage(QUICK)).toEqual({ signedIn: true, found: false, code: -1, message: "HTTP 502: <html>Bad Gateway</html>" });
  });

  it("is not signed in on Seller Centre's login page, without calling anything", async () => {
    const { fetch } = page("", { href: "https://seller.shopee.co.id/account/signin?next=x", host: "seller.shopee.co.id", pathname: "/account/signin" });

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer).toEqual({ signedIn: false, reason: "the tab is at https://seller.shopee.co.id/account/signin?next=x" });
    expect(fetch).not.toHaveBeenCalled();
  });

  it("is not signed in on Shopee's accounts host", async () => {
    page("", { href: "https://accounts.shopee.co.id/seller/login", host: "accounts.shopee.co.id", pathname: "/seller/login" });

    expect((await readShopeeOrderPage(QUICK)).signedIn).toBe(false);
  });

  it("is not signed in when the shop's account read does not answer code 0 — San Remote's session check — and asks no order", async () => {
    const { fetch } = page("SPC_CDS=abc-123", ORDER_PAGE, { [SHOP_INFO]: { body: '{"code":2,"message":"not login"}' } });

    expect(await readShopeeOrderPage(QUICK)).toEqual({ signedIn: false, reason: "the shop does not read (2 not login)" });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it("reads a shop answer that is not JSON as code -1 with its status and start", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [SHOP_INFO]: { status: 502, body: "<html>Bad Gateway</html>" } });

    expect(await readShopeeOrderPage(QUICK)).toEqual({
      signedIn: false,
      reason: "the shop does not read (-1 HTTP 502: <html>Bad Gateway</html>)",
    } satisfies ShopeeOrderPageAnswer);
  });

  it("waits for SPC_CDS with timers (a background tab gets no animation frames), then sends it", async () => {
    // The wait runs on a fake clock stepped by hand: on real time, a loaded machine that stalls the event loop past
    // QUICK.waitMs ends the reader's wait before the page's cookie timer runs, and the read goes out without SPC_CDS.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "Date"] });
    const { doc, fetch } = page("", ORDER_PAGE);
    vi.stubGlobal("requestAnimationFrame", () => {
      throw new Error("a background tab gets no animation frames");
    });
    setTimeout(() => (doc.cookie = "SPC_CDS=late-1"), 20);

    const reading = readShopeeOrderPage(QUICK);

    await vi.advanceTimersByTimeAsync(15);
    expect(fetch).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(5 + QUICK.everyMs);
    await reading;

    expect(fetch).toHaveBeenCalledWith("/api/selleraccount/shop_info/?SPC_CDS=late-1&SPC_CDS_VER=2", expect.anything());
  });

  it("stops waiting after `waitMs` and asks anyway — Seller Centre's answer decides", async () => {
    const { fetch } = page("", ORDER_PAGE, { [SHOP_INFO]: { body: '{"code":2,"message":"not login"}' } });
    const started = Date.now();

    expect((await readShopeeOrderPage({ ...QUICK, waitMs: 40 })).signedIn).toBe(false);
    expect(Date.now() - started).toBeGreaterThanOrEqual(35);
    expect(fetch).toHaveBeenCalledWith("/api/selleraccount/shop_info/?SPC_CDS=&SPC_CDS_VER=2", expect.anything());
  });

  it("still runs SERIALISED ALONE, as chrome.scripting.executeScript sends it — no import, no closure", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE);
    const alone = new Function(`return (${readShopeeOrderPage.toString()});`)() as typeof readShopeeOrderPage;

    const answer = await alone(QUICK);

    expect(answer.signedIn && answer.found && answer.order.order_sn).toBe("251204ABCDEFGH");
    expect(answer.signedIn && answer.found && answer.packages).toEqual(PACKAGES);
  });
});

describe("readShopeeOrderPage — the parcel's tracking (get_package): its failure never fails the order", () => {
  const noPackages = { signedIn: true, found: true, packages: [] };

  it("hands back no packages, the order found, when get_package answers a code other than 0 — packages in its data or not", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, {
      [GET_PACKAGE]: { body: JSON.stringify({ code: 120000001, message: "package not ready", data: PACKAGE_DATA }) },
    });

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer).toMatchObject(noPackages);
    expect(answer.signedIn && answer.found && answer.order.order_sn).toBe("251204ABCDEFGH");
  });

  it("hands back no packages, the order found, when get_package's answer is not JSON (an HTTP error)", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_PACKAGE]: { status: 500, body: "<html>Internal Server Error</html>" } });

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer).toMatchObject(noPackages);
    expect(answer.signedIn && answer.found && answer.order.order_sn).toBe("251204ABCDEFGH");
  });

  it("hands back no packages, the order found, when the get_package call itself fails (a network error)", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_PACKAGE]: { body: "", throws: true } });

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer).toMatchObject(noPackages);
    expect(answer.signedIn && answer.found && answer.order.order_sn).toBe("251204ABCDEFGH");
  });

  it("hands back what is there when the package data lacks keys or is not an object", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, {
      [GET_PACKAGE]: { body: '{"code":0,"data":{"order_info":{"package_list":[null,{"third_party_tn":"SWX1","tracking_info":"x"},{"tracking_info":[null,{"ctime":5}]}]}}}' },
    });

    const answer = await readShopeeOrderPage(QUICK);

    expect(answer.signedIn && answer.found && answer.packages).toEqual([
      { third_party_tn: undefined, consignment_no: undefined, tracking_info: [] },
      { third_party_tn: "SWX1", consignment_no: undefined, tracking_info: [] },
      {
        third_party_tn: undefined,
        consignment_no: undefined,
        tracking_info: [
          { ctime: undefined, description: undefined },
          { ctime: 5, description: undefined },
        ],
      },
    ]);

    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_PACKAGE]: { body: '{"code":0,"data":null}' } });

    expect(await readShopeeOrderPage(QUICK)).toMatchObject(noPackages);
  });

  it("asks no get_package when get_one_order refuses the order", async () => {
    const { fetch } = page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_ONE_ORDER]: { body: '{"code":1000404,"message":"order not found","data":null}' } });

    expect((await readShopeeOrderPage(QUICK)).signedIn).toBe(true);
    expect(fetch.mock.calls.map((call) => String(call[0]).split("?")[0])).toEqual([SHOP_INFO, GET_ONE_ORDER]);
  });

  it("still runs SERIALISED ALONE with a failing get_package — the try/catch inside its own body", async () => {
    page("SPC_CDS=abc-123", ORDER_PAGE, { [GET_PACKAGE]: { body: "", throws: true } });
    const alone = new Function(`return (${readShopeeOrderPage.toString()});`)() as typeof readShopeeOrderPage;

    expect(await alone(QUICK)).toMatchObject(noPackages);
  });
});
