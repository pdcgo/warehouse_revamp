import type { TiktokPageWait } from "./shopReader";
import type { TiktokListConditions } from "./types";

// THE ORDERS' READER — the function `TiktokOrderService.OrderInfo` and `ExtractOrderList` run INSIDE a TikTok Shop
// Seller Center tab (services/tiktokOrder.ts, through `chrome.scripting.executeScript`, the extension's ISOLATED world).
// Chrome SERIALISES it into the page: it may use nothing from outside its own body — no imports, no closures, no helper
// of this file or of shopReader.ts; every helper is declared inside it — and what it returns crosses back by structured
// clone (plain values only). So its sign-in check and its `api()` are the shop reader's (shopReader.ts
// `readTiktokShopPage`) written out again: the same open-shop cookie wait, the same plain same-origin POST with the
// page's cookies, the same `{code, message, data}` answer — orderReader.test.ts runs both readers on the same pages.
//
// What it reads is the probes' (the-panel-also-reads-tiktok-shop, its 🔄 *Step 0* and step 2's, read in the owner's
// signed-in Seller Center — shapes only):
//   one order  `POST /api/fulfillment/order/get` `{main_order_id: [<id>], extra_data_list: []}` — the id in an ARRAY (a
//              bare string answers a system error) → `data.main_order[]`
//   the list   `POST /api/fulfillment/order/list` `{search_condition: {condition_list}, offset: 0, count, sort_info,
//              search_cursor: "", pagination_type: 0}` — as the list page sends it (no `sort_info` → refused) →
//              `data.main_orders[]` and `data.total_count`
// Each order hands back only the fields the mapping reads (tiktok/orders.ts — `TiktokMainOrder`), RAW: the mapping checks
// and maps them outside the page, masks included. Never `buyer_contact_info/get` — TikTok records that call, and refused
// it on the owner's order (step 3's probe), so no part of the extension makes it.

/** One `main_order` as the mapping reads it — every value `unknown`: it comes from a page. Only these keys are handed
 *  back; the address's `items[]` only for the keys the mapping reads. */
export interface TiktokMainOrder {
  main_order_id: unknown;
  trade_order_module: { create_time: unknown; latest_rts_time: unknown };
  order_status_module: { main_order_status: unknown }[];
  sku_module: { product_name: unknown; sku_name: unknown; quantity: unknown; sku_unit_price: { price_val: unknown } }[];
  price_module: { grand_total: { price_val: unknown } };
  buyer_info_module: {
    buyer_nickname: unknown;
    shipping_address: { items: { key: unknown; value: unknown }[]; districts: { name: unknown }[] };
  };
  delivery_module: { fulfill_unit_id: unknown; tracking_no: unknown; shipment_provider_info: { name: unknown } }[];
  logistics_info_module: { fulfill_unit_id: unknown; logistics_detail_item: { timestamp: unknown; display_msg: unknown } }[];
}

/** What the reader is run with: how it waits, and what it asks — one order by its id, or the list page's tab. */
export interface TiktokOrdersRun extends TiktokPageWait {
  ask: { order: string } | { list: { conditions: TiktokListConditions; sort: string; count: number } };
}

/**
 * The reader's answer: signed in, with the orders Seller Center gave (`found` — the order's `main_order[]`, or the
 * list's page and its `total_count`); signed in with Seller Center refusing the read, its code and message; or not
 * signed in, and why (`get_all_sellers` answering a code other than 0, or not JSON).
 */
export type TiktokOrdersPageAnswer =
  | { signedIn: true; found: true; orders: TiktokMainOrder[]; total: unknown }
  | { signedIn: true; found: false; code: number; message: string }
  | { signedIn: false; reason: string };

/** Seller Center's calls this reader makes. */
export const ORDER_GET = "/api/fulfillment/order/get";
export const ORDER_LIST = "/api/fulfillment/order/list";

/** The keys of `shipping_address.items[]` the mapping reads — the reader hands back no other. */
export const ADDRESS_ITEM_KEYS: readonly string[] = ["name", "phone", "plain_phone", "address", "address_detail"];

/**
 * Reads one order, or the order list, in the Seller Center tab it runs in — any Seller Center page: the calls need only
 * the page's cookies. It waits (timers only: a background tab gets no animation frames) up to `run.waitMs` for the
 * page's open-shop cookie, then checks the session with `get_all_sellers` — the shop reader's check: a code other than
 * 0, or an answer that is not JSON, is not signed in — and only then reads. A read answering a code other than 0 (or
 * not JSON) → `found: false` with Seller Center's code and message.
 */
export async function readTiktokOrdersPage(run: TiktokOrdersRun): Promise<TiktokOrdersPageAnswer> {
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Polls `test` every `run.everyMs` until it holds or `run.waitMs` has passed.
  const until = async (test: () => boolean): Promise<boolean> => {
    const end = Date.now() + run.waitMs;

    while (!test()) {
      if (Date.now() >= end) {
        return false;
      }

      await sleep(run.everyMs);
    }

    return true;
  };

  // The open shop's seller_id — the cookie's value, "" when the page has none.
  const openSellerId = () => (document.cookie.match(/(?:^|;\s*)oec_seller_id_unified_seller_env=([^;]*)/) || [])[1] || "";

  // One call of Seller Center's own JSON API, from the page (its cookies): a POST with a JSON body. An answer that is
  // not JSON (an HTML error page, a gateway) reads as `{ code: -1, message }`.
  const api = async (path: string, body: unknown): Promise<{ code?: unknown; message?: unknown; data?: unknown }> => {
    const res = await fetch(path, {
      method: "POST",
      credentials: "include",
      headers: { accept: "application/json", "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const text = await res.text();

    try {
      return JSON.parse(text) as { code?: unknown; message?: unknown; data?: unknown };
    } catch {
      return { code: -1, message: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
  };

  // A key one level down when its parent is an object, else `undefined` — Seller Center's answer is not trusted to have
  // the shape; a list, else none.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const codeOf = (answer: { code?: unknown }) => (typeof answer.code === "number" ? answer.code : -1);
  const messageOf = (answer: { message?: unknown }) => (typeof answer.message === "string" ? answer.message : "");

  // The keys of an address item the mapping reads (orderReader.ts `ADDRESS_ITEM_KEYS`, written out again).
  const itemKeys = ["name", "phone", "plain_phone", "address", "address_detail"];

  // One main_order, only the keys the mapping reads.
  const pick = (order: unknown) => {
    const trade = at(order, "trade_order_module");
    const buyer = at(order, "buyer_info_module");
    const address = at(buyer, "shipping_address");

    return {
      main_order_id: at(order, "main_order_id"),
      trade_order_module: { create_time: at(trade, "create_time"), latest_rts_time: at(trade, "latest_rts_time") },
      order_status_module: list(at(order, "order_status_module")).map((line) => ({ main_order_status: at(line, "main_order_status") })),
      sku_module: list(at(order, "sku_module")).map((sku) => ({
        product_name: at(sku, "product_name"),
        sku_name: at(sku, "sku_name"),
        quantity: at(sku, "quantity"),
        sku_unit_price: { price_val: at(at(sku, "sku_unit_price"), "price_val") },
      })),
      price_module: { grand_total: { price_val: at(at(at(order, "price_module"), "grand_total"), "price_val") } },
      buyer_info_module: {
        buyer_nickname: at(buyer, "buyer_nickname"),
        shipping_address: {
          items: list(at(address, "items"))
            .filter((item) => itemKeys.includes(at(item, "key") as string))
            .map((item) => ({ key: at(item, "key"), value: at(item, "value") })),
          districts: list(at(address, "districts")).map((district) => ({ name: at(district, "name") })),
        },
      },
      delivery_module: list(at(order, "delivery_module")).map((pkg) => ({
        fulfill_unit_id: at(pkg, "fulfill_unit_id"),
        tracking_no: at(pkg, "tracking_no"),
        shipment_provider_info: { name: at(at(pkg, "shipment_provider_info"), "name") },
      })),
      logistics_info_module: list(at(order, "logistics_info_module")).map((line) => ({
        fulfill_unit_id: at(line, "fulfill_unit_id"),
        logistics_detail_item: {
          timestamp: at(at(line, "logistics_detail_item"), "timestamp"),
          display_msg: at(at(line, "logistics_detail_item"), "display_msg"),
        },
      })),
    };
  };

  await until(() => openSellerId() !== "");

  const session = await api("/api/v1/seller/workbench/get_all_sellers", {});

  if (session.code !== 0) {
    return { signedIn: false, reason: `Seller Center does not name its shops (${codeOf(session)} ${messageOf(session)})` };
  }

  if ("order" in run.ask) {
    const got = await api("/api/fulfillment/order/get", { main_order_id: [run.ask.order], extra_data_list: [] });

    if (got.code !== 0) {
      return { signedIn: true, found: false, code: codeOf(got), message: messageOf(got) };
    }

    return { signedIn: true, found: true, orders: list(at(got.data, "main_order")).map(pick), total: undefined };
  }

  const listed = await api("/api/fulfillment/order/list", {
    search_condition: { condition_list: run.ask.list.conditions },
    offset: 0,
    count: run.ask.list.count,
    sort_info: run.ask.list.sort,
    search_cursor: "",
    pagination_type: 0,
  });

  if (listed.code !== 0) {
    return { signedIn: true, found: false, code: codeOf(listed), message: messageOf(listed) };
  }

  return { signedIn: true, found: true, orders: list(at(listed.data, "main_orders")).map(pick), total: at(listed.data, "total_count") };
}
