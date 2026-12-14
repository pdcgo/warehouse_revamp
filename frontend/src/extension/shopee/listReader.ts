import type { OrderListCard } from "./orderList";
import type { ShopeeOrderPageWait } from "./pageReader";

// THE ORDER LIST PAGE'S READER — the function ExtractOrderList runs INSIDE a Seller Centre order list tab
// (services/shopeeOrder.ts, through `chrome.scripting.executeScript`). Chrome SERIALISES it into the page: it may use
// nothing from outside its own body — no imports, no closures, no helper of this file or of pageReader.ts; every helper
// is declared inside it — and what it returns crosses back by structured clone (plain values only).
//
// So its sign-in check and its `api()` are the ORDER reader's (pageReader.ts `readShopeeOrderPage`) written out again
// — the same login test, the same `shop_info` session check, the same `SPC_CDS` / `SPC_CDS_VER=2` query — with `api()`
// taking a JSON body, which makes the call a POST (the list's two reads are POSTs). A change to one is a change to both:
// listReader.test.ts runs both readers on the same signed-out pages.
//
// The LIST is Seller Centre's own read of it — the two the order list page makes (the-panel-lists-the-shopee-order-list,
// docs/technical/frontend/san_warehouse_extension_decision.md): `POST /api/v3/order/search_order_list_index` (the tab's
// first page of ids, and its count) and `POST /api/v3/order/get_order_list_card_list` (a card per id), the cards asked
// `batch` at a time (Seller Centre takes at most 5 a call — services/shopeeOrder.ts `orderListPage`), one call after
// another. It hands back only the card fields the mapping reads, RAW
// (shopee/orderList.ts checks and maps them outside the page — masks included); no recipient, phone or address.

/**
 * The reader's answer: signed in, with the tab's count and its cards (`listed`), or with Seller Centre refusing one of
 * the two reads — which (`call`: the tab's ids, or their cards), its `code` and `message` (ExtractOrderList answers
 * `unavailable`, naming the call); or not signed in to Seller Centre, and why.
 */
export type ShopeeOrderListPageAnswer =
  | { signedIn: true; listed: true; total: unknown; cards: OrderListCard[] }
  | { signedIn: true; listed: false; call: "index" | "cards"; code: number; message: string }
  | { signedIn: false; reason: string };

/** What the reader is run with: the tab's `order_list_tab` code, how many ids and cards it asks for, and how it waits. */
export interface ShopeeOrderListPageRun extends ShopeeOrderPageWait {
  /** Seller Centre's `order_list_tab` for the page's `?type=` (types.ts `SHOPEE_ORDER_LIST_TABS`). */
  listTab: number;
  /** The To Ship tab: the page's filter adds `order_to_ship_status: 1` there. */
  toShip: boolean;
  /** How many ids the first page asks for — the page's own 40. */
  pageSize: number;
  /** How many cards one `get_order_list_card_list` call asks for. */
  batch: number;
}

/**
 * Reads the Seller Centre order list it runs in. Not signed in — the page is Seller Centre's login, or `shop_info` does
 * not answer `code: 0` (the order reader's check) — answers `signedIn: false` with the reason. Signed in, it asks
 * `search_order_list_index` for the tab's first `run.pageSize` ids, then `get_order_list_card_list` for their cards,
 * `run.batch` ids a call, in order: every `code: 0` → `listed` with the count and the cards; any other code, or an
 * answer that is not JSON → `listed: false` naming the call, with Seller Centre's code and message.
 */
export async function readShopeeOrderListPage(run: ShopeeOrderListPageRun): Promise<ShopeeOrderListPageAnswer> {
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Polls `test` every `run.everyMs` until it holds or `run.waitMs` has passed — timers only: a background tab gets no
  // animation frames.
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

  // Seller Centre's session token for its own API calls — the `SPC_CDS` cookie, sent back in each call's query.
  const cds = () => (document.cookie.match(/(?:^|;\s*)SPC_CDS=([^;]+)/) || [])[1] || "";

  // One call of Seller Centre's own JSON API, from the page (its cookies), as San Remote's `api()`; with a `body`, a POST
  // of it as JSON. An answer that is not JSON (an HTML error page, a gateway) reads as `{ code: -1, message }`.
  const api = async (path: string, body?: unknown): Promise<{ code?: number; message?: string; data?: unknown }> => {
    const query = new URLSearchParams({ SPC_CDS: cds(), SPC_CDS_VER: "2" });
    const init: RequestInit =
      body === undefined
        ? { credentials: "include", headers: { accept: "application/json" } }
        : {
            method: "POST",
            credentials: "include",
            headers: { accept: "application/json", "content-type": "application/json" },
            body: JSON.stringify(body),
          };
    const res = await fetch(`${path}?${query}`, init);
    const text = await res.text();

    try {
      return JSON.parse(text) as { code?: number; message?: string; data?: unknown };
    } catch {
      return { code: -1, message: `HTTP ${res.status}: ${text.slice(0, 200)}` };
    }
  };

  // Seller Centre's login, as San Remote's `state().signin` recognises it.
  const signInPage = () => /^\/account\/(signin|login)/.test(location.pathname) || /accounts\.shopee/.test(location.host);

  await until(() => signInPage() || cds() !== "");

  if (signInPage()) {
    return { signedIn: false, reason: `the tab is at ${location.href}` };
  }

  const shop = await api("/api/selleraccount/shop_info/");

  if (shop.code !== 0) {
    return { signedIn: false, reason: `the shop does not read (${shop.code ?? -1} ${shop.message ?? ""})` };
  }

  // A key one level down when its parent is an object, else `undefined` — Seller Centre's answer is not trusted to have
  // the shape.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

  const filter: Record<string, number> = { fulfillment_type: 0, is_drop_off: 0, fulfillment_source: 0, action_filter: 0 };

  if (run.toShip) {
    filter.order_to_ship_status = 1;
  }

  const index = await api("/api/v3/order/search_order_list_index", {
    order_list_tab: run.listTab,
    entity_type: 1,
    pagination: { from_page_number: 1, page_number: 1, page_size: run.pageSize },
    filter,
  });

  if (index.code !== 0) {
    return { signedIn: true, listed: false, call: "index", code: index.code ?? -1, message: index.message ?? "" };
  }

  // Each id as the page sends it back for its card: the order, its shop and its region.
  const ids = list(at(index.data, "index_list")).map((item) => ({
    order_id: at(item, "order_id"),
    shop_id: at(item, "shop_id"),
    region_id: at(item, "region_id"),
  }));
  const cards: OrderListCard[] = [];

  for (let from = 0; from < ids.length; from += run.batch) {
    const got = await api("/api/v3/order/get_order_list_card_list", {
      order_list_tab: run.listTab,
      need_count_down_desc: false,
      order_param_list: ids.slice(from, from + run.batch),
    });

    if (got.code !== 0) {
      return { signedIn: true, listed: false, call: "cards", code: got.code ?? -1, message: got.message ?? "" };
    }

    for (const entry of list(at(got.data, "card_list"))) {
      const card = at(entry, "order_card");
      const header = at(card, "card_header");
      const ext = at(card, "order_ext_info");

      cards.push({
        card_header: { order_sn: at(header, "order_sn"), buyer_info: { username: at(at(header, "buyer_info"), "username") } },
        item_info_group: {
          item_info_list: list(at(at(card, "item_info_group"), "item_info_list")).map((group) => ({
            item_list: list(at(group, "item_list")).map((item) => ({ name: at(item, "name"), amount: at(item, "amount") })),
            item_ext_info: { is_bundle: at(at(group, "item_ext_info"), "is_bundle") },
          })),
        },
        payment_info: { total_price: at(at(card, "payment_info"), "total_price") },
        status_info: { status: at(at(card, "status_info"), "status") },
        fulfilment_info: { masked_channel_name: at(at(card, "fulfilment_info"), "masked_channel_name") },
        order_ext_info: { order_id: at(ext, "order_id"), odp_url_path_query: at(ext, "odp_url_path_query") },
      });
    }
  }

  return { signedIn: true, listed: true, total: at(at(index.data, "pagination"), "total"), cards };
}
