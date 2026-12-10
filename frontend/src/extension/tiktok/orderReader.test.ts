import { afterEach, describe, expect, it, vi } from "vitest";

import { ADDRESS_ITEM_KEYS, ORDER_GET, ORDER_LIST, readTiktokOrdersPage } from "./orderReader";
import type { TiktokOrdersRun } from "./orderReader";
import { readTiktokShopPage } from "./shopReader";

// The orders' reader runs inside a TikTok Shop Seller Center tab; here it runs in Node over a fake page —
// `document.cookie` and `fetch` stubbed, Seller Center answering in the probes' shape (2026-12-10) with MADE-UP orders.
// Its sign-in check is the shop reader's, written out again: both run on the same signed-out pages here.

const OPEN_ID = "7000000000000000001";
const COOKIE = `lang=id; oec_seller_id_unified_seller_env=${OPEN_ID}`;
const QUICK = { waitMs: 200, everyMs: 5 };
const ID = "500000000000000001";

/** One made-up main_order as Seller Center gives it — with more keys than the reader hands back (as the real one). */
function realMainOrder(id: string) {
  return {
    main_order_id: id,
    trade_order_id_mapper: { main_order_id: id, order_line_ids: ["600000000000000001"] },
    trade_order_module: { main_order_id: id, create_time: "1765162800", latest_rts_time: "1765335600", pay_method: "COD", platform: 1 },
    order_status_module: [{ order_line_id: "600000000000000001", main_order_status: 102, main_sub_order_status: 305, sku_display_status: 121 }],
    order_label_module: [{ order_line_id: "600000000000000001", isPreOrder: 0 }],
    sku_module: [
      {
        sku_id: "1",
        product_name: "Kaos Polos",
        sku_name: "Hitam, L",
        product_image: { uri: "x" },
        quantity: 2,
        sku_unit_price: { format_price: "Rp45.000", price_val: "45000", currency: "IDR", symbol: "Rp" },
        sku_total_price: { format_price: "Rp90.000", price_val: "90000.00", currency: "IDR", symbol: "Rp" },
      },
    ],
    price_module: { main_order_id: id, sub_total: { price_val: "90000" }, grand_total: { format_price: "Rp90.000", price_val: "90000", currency: "IDR", symbol: "Rp" } },
    buyer_info_module: {
      buyer_nickname: "p*******h",
      avatar: { uri: "x" },
      mask_infos: [{ buyer_info_key: "phone", mask_flag: true, button_status: 3 }],
      shipping_address: {
        id: "0",
        items: [
          { key: "name", value: "B*** C*****" },
          { key: "phone", value: "(+62)8*******01" },
          { key: "address", value: "J*. C*****" },
          { key: "address_detail", value: "" },
          { key: "default", value: "1" },
          { key: "phone_region_code", value: "" },
          { key: "plain_phone", value: "08*******01" },
          { key: "plain_alternate_phone", value: "" },
        ],
        region: { name: "Indonesia", geoname_id: "1643084", code: "ID" },
        districts: [
          { name: "Jawa Timur", geoname_id: "1" },
          { name: "Kab. Contoh", geoname_id: "2" },
          { name: "*****", geoname_id: "3" },
          { name: "****", geoname_id: "4" },
        ],
        longitude: "112.0",
        latitude: "-7.0",
      },
    },
    delivery_module: [
      {
        fulfill_unit_id: "7400000000000000001",
        tracking_no: "JX0000000001",
        warehouse_name: "x",
        shipment_provider_info: { id: "1", name: "J&T Express", icon_url: "x" },
        logistics_service_info: { logistics_service_name: "Reguler" },
      },
    ],
    logistics_info_module: [{ fulfill_unit_id: "7400000000000000001", logistics_detail_item: { timestamp: 1765265400000, display_msg: "Diantar" } }],
    action_module: { main_order_id: id, action_list: [900] },
  };
}

/** What the reader hands back of `realMainOrder` — the mapping's keys only. */
function picked(id: string) {
  return {
    main_order_id: id,
    trade_order_module: { create_time: "1765162800", latest_rts_time: "1765335600" },
    order_status_module: [{ main_order_status: 102 }],
    sku_module: [{ product_name: "Kaos Polos", sku_name: "Hitam, L", quantity: 2, sku_unit_price: { price_val: "45000" } }],
    price_module: { grand_total: { price_val: "90000" } },
    buyer_info_module: {
      buyer_nickname: "p*******h",
      shipping_address: {
        items: [
          { key: "name", value: "B*** C*****" },
          { key: "phone", value: "(+62)8*******01" },
          { key: "address", value: "J*. C*****" },
          { key: "address_detail", value: "" },
          { key: "plain_phone", value: "08*******01" },
        ],
        districts: [{ name: "Jawa Timur" }, { name: "Kab. Contoh" }, { name: "*****" }, { name: "****" }],
      },
    },
    delivery_module: [{ fulfill_unit_id: "7400000000000000001", tracking_no: "JX0000000001", shipment_provider_info: { name: "J&T Express" } }],
    logistics_info_module: [{ fulfill_unit_id: "7400000000000000001", logistics_detail_item: { timestamp: 1765265400000, display_msg: "Diantar" } }],
  };
}

type Answer = { status?: number; body: string };

/** A fake page: its cookie, and Seller Center's answers by path. */
function page(cookie: string, answers: Record<string, Answer>) {
  const doc = { cookie };
  const fetch = vi.fn(async (url: string, _init?: RequestInit) => {
    const answer = answers[url] ?? { status: 404, body: "<html>not found</html>" };

    return { status: answer.status ?? 200, text: async () => answer.body };
  });

  vi.stubGlobal("document", doc);
  vi.stubGlobal("fetch", fetch);

  return { doc, fetch };
}

const signedIn: Answer = { body: JSON.stringify({ code: 0, message: "success", data: { sellers_data: {} } }) };
const json = (value: unknown): Answer => ({ body: JSON.stringify(value) });
const POST = (body: unknown) => ({ method: "POST", credentials: "include", headers: { accept: "application/json", "content-type": "application/json" }, body: JSON.stringify(body) });

const listRun = (count = 20): TiktokOrdersRun => ({
  ...QUICK,
  ask: { list: { conditions: { search_tab: { value: ["102"] } }, sort: "6", count } },
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("readTiktokOrdersPage — one order, or the list, read from inside a Seller Center page as the probes read them", () => {
  it("checks the session with get_all_sellers, then POSTs order/get with the id in an ARRAY — and hands back the mapping's keys only", async () => {
    const { fetch } = page(COOKIE, {
      "/api/v1/seller/workbench/get_all_sellers": signedIn,
      [ORDER_GET]: json({ code: 0, message: "success", data: { main_order: [realMainOrder(ID)] } }),
    });

    const answer = await readTiktokOrdersPage({ ...QUICK, ask: { order: ID } });

    expect(ORDER_GET).toBe("/api/fulfillment/order/get");
    expect(fetch.mock.calls).toEqual([
      ["/api/v1/seller/workbench/get_all_sellers", POST({})],
      ["/api/fulfillment/order/get", POST({ main_order_id: [ID], extra_data_list: [] })],
    ]);
    expect(answer).toEqual({ signedIn: true, found: true, orders: [picked(ID)], total: undefined });
  });

  it("POSTs order/list with the page's conditions, sort and size — no cursor — and hands back its orders and total_count", async () => {
    const { fetch } = page(COOKIE, {
      "/api/v1/seller/workbench/get_all_sellers": signedIn,
      [ORDER_LIST]: json({ code: 0, data: { offset: 2, count: 2, total_count: 104, has_more: true, main_orders: [realMainOrder(ID), realMainOrder("500000000000000002")] } }),
    });

    const answer = await readTiktokOrdersPage(listRun());

    expect(ORDER_LIST).toBe("/api/fulfillment/order/list");
    expect(fetch.mock.calls[1]).toEqual([
      "/api/fulfillment/order/list",
      POST({ search_condition: { condition_list: { search_tab: { value: ["102"] } } }, offset: 0, count: 20, sort_info: "6", search_cursor: "", pagination_type: 0 }),
    ]);
    expect(answer).toEqual({ signedIn: true, found: true, orders: [picked(ID), picked("500000000000000002")], total: 104 });
  });

  it("hands back only the address items the mapping reads", async () => {
    expect(ADDRESS_ITEM_KEYS).toEqual(["name", "phone", "plain_phone", "address", "address_detail"]);
    page(COOKIE, { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_GET]: json({ code: 0, data: { main_order: [realMainOrder(ID)] } }) });

    const answer = await readTiktokOrdersPage({ ...QUICK, ask: { order: ID } });

    const keys = answer.signedIn && answer.found ? answer.orders[0]!.buyer_info_module.shipping_address.items.map((item) => item.key) : [];
    expect(keys).toEqual(["name", "phone", "address", "address_detail", "plain_phone"]);
  });

  it("passes odd shapes through for the mapping to judge — no list where one is expected reads as none", async () => {
    page(COOKIE, {
      "/api/v1/seller/workbench/get_all_sellers": signedIn,
      [ORDER_LIST]: json({ code: 0, data: { total_count: "x", main_orders: [{ main_order_id: 5, sku_module: "no", delivery_module: null }, null] } }),
    });

    const answer = await readTiktokOrdersPage(listRun());

    expect(answer.signedIn && answer.found && answer.total).toBe("x");
    expect(answer.signedIn && answer.found && answer.orders[0]).toMatchObject({ main_order_id: 5, sku_module: [], delivery_module: [] });
    expect(answer.signedIn && answer.found && answer.orders[1]).toMatchObject({ main_order_id: undefined, order_status_module: [] });
  });

  it("answers no orders when Seller Center's answer holds none — found all the same", async () => {
    page(COOKIE, { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_LIST]: json({ code: 0, data: { offset: 0, count: 0, total_count: 0 } }) });

    expect(await readTiktokOrdersPage(listRun())).toEqual({ signedIn: true, found: true, orders: [], total: 0 });
  });

  it("reads a refused order/get as not found, with Seller Center's code and message — signed in", async () => {
    page(COOKIE, { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_GET]: json({ code: 98001008, message: "Not found", data: {} }) });

    expect(await readTiktokOrdersPage({ ...QUICK, ask: { order: ID } })).toEqual({ signedIn: true, found: false, code: 98001008, message: "Not found" });
  });

  it("reads a refused order/list (no sort: code 99999999) and an answer that is not JSON as not found", async () => {
    page(COOKIE, { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_LIST]: json({ code: 99999999, message: "system error" }) });
    expect(await readTiktokOrdersPage(listRun())).toEqual({ signedIn: true, found: false, code: 99999999, message: "system error" });

    page(COOKIE, { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_LIST]: { status: 502, body: "<html>bad gateway</html>" } });
    expect(await readTiktokOrdersPage(listRun())).toEqual({ signedIn: true, found: false, code: -1, message: "HTTP 502: <html>bad gateway</html>" });
  });

  it("is not signed in when get_all_sellers refuses — and reads no order — on the same pages as the shop reader", async () => {
    const pages: [string, Answer][] = [
      [COOKIE, json({ code: 10000, message: "login expired", data: null })],
      ["", { status: 302, body: "<html>login</html>" }],
    ];

    for (const [cookie, sellers] of pages) {
      const { fetch } = page(cookie, { "/api/v1/seller/workbench/get_all_sellers": sellers });

      const orders = await readTiktokOrdersPage({ ...QUICK, ask: { order: ID } });
      const shop = await readTiktokShopPage(QUICK);

      expect(orders.signedIn).toBe(false);
      expect(shop.signedIn).toBe(false);
      expect(!orders.signedIn && orders.reason).toBe(!shop.signedIn && shop.reason);
      expect(fetch.mock.calls.map((call) => call[0])).not.toContain(ORDER_GET);
    }
  });

  it("waits for the open-shop cookie, then asks — a page still signing in sets it late", async () => {
    const { doc, fetch } = page("lang=id", { "/api/v1/seller/workbench/get_all_sellers": signedIn, [ORDER_GET]: json({ code: 0, data: { main_order: [] } }) });
    setTimeout(() => {
      doc.cookie = COOKIE;
    }, 20);

    const answer = await readTiktokOrdersPage({ waitMs: 2000, everyMs: 5, ask: { order: ID } });

    expect(answer).toEqual({ signedIn: true, found: true, orders: [], total: undefined });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it("never asks for the buyer's contact — buyer_contact_info is Kirim's, at its press", async () => {
    const { fetch } = page(COOKIE, {
      "/api/v1/seller/workbench/get_all_sellers": signedIn,
      [ORDER_GET]: json({ code: 0, data: { main_order: [realMainOrder(ID)] } }),
      [ORDER_LIST]: json({ code: 0, data: { total_count: 1, main_orders: [realMainOrder(ID)] } }),
    });

    await readTiktokOrdersPage({ ...QUICK, ask: { order: ID } });
    await readTiktokOrdersPage(listRun());

    expect(fetch.mock.calls.map((call) => call[0]).filter((url) => url.includes("buyer_contact_info"))).toEqual([]);
  });
});
