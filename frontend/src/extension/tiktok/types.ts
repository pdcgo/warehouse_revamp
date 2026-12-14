import { TIKTOK_SELLER_HOST } from "../marketplace";
import type { OrderListState, ShopeeOrderRead, ShopeeOrderSummaryRead } from "../shopee/types";

// TIKTOK SHOP SELLER CENTER'S ORDER ADDRESSES, AND WHAT THE SIDE PANEL SHOWS FOR THEM (the-panel-also-reads-tiktok-shop,
// step 2 — docs/technical/frontend/san_warehouse_extension_decision.md). Read in the owner's signed-in Seller Center
// (2026-12-10, its 🔄 *Step 0* and step 2's probe — shapes and fixed labels only):
//   an order page   `https://seller-id.tokopedia.com/order/detail?order_no=<18 digits>&shop_region=ID` — `order_no` IS
//                   the order number, TikTok's `main_order_id` (the draft's `external_id`)
//   the list page   `https://seller-id.tokopedia.com/order?…` — its `tab=` picks the list tab, and the page sends
//                   `POST /api/fulfillment/order/list` with `search_condition.condition_list` built from it:
//                     tab            search_tab   selected_sort (the page's default)   label
//                     all            (none)       6                                     Semua
//                     to_ship        101          11                                    Perlu dikirim
//                     shipped        102          6                                     Dikirim
//                     completed      103          6                                     Selesai
//                     pending        110          6                                     Dalam proses
//                     cancellation   104          6                                     Dibatalkan
//                     fail_delivery  105          6                                     Pengantaran gagal
//                   plus the address's own sub-filter, sent as the page sends it: `order_status[]=<digits>` (To Ship's
//                   sub-tabs) → `order_status`, `abnormal_pkg_tag[]=<WORD>` (Failed Delivery's ALL_FAIL_DELIVERY) →
//                   `abnormal_pkg_tag`; and `selected_sort=<digits>` → `sort_info` (the call refuses none at all).
// Only the CONFIRMED host (marketplace.ts `TIKTOK_SELLER_HOST`) — the one the manifest grants, where the readers run.
// The panel's view of an order is Shopee's (shopee/types.ts `ShopeeOrderRead` / `ShopeeOrderSummaryRead` — one panel,
// each marketplace mapped into it).

/** An address of the confirmed Seller Center host, parsed — `undefined` for another host, scheme or a malformed one. */
function sellerCenterUrlOf(url: string | undefined): URL | undefined {
  if (url === undefined) {
    return undefined;
  }

  let parsed: URL;

  try {
    parsed = new URL(url);
  } catch {
    return undefined;
  }

  return parsed.protocol === "https:" && parsed.hostname.toLowerCase() === TIKTOK_SELLER_HOST ? parsed : undefined;
}

/**
 * The order number in a Seller Center order page's address — `/order/detail` (a trailing `/` allowed) with
 * `order_no=<digits>`, any other query beside it — as the digits, exact (never parsed as a number); `undefined` for any
 * other address.
 */
export function tiktokOrderIdFromUrl(url: string | undefined): string | undefined {
  const parsed = sellerCenterUrlOf(url);

  if (parsed === undefined || !/^\/order\/detail\/?$/.test(parsed.pathname)) {
    return undefined;
  }

  const orderNo = parsed.searchParams.get("order_no") ?? "";

  return /^[0-9]+$/.test(orderNo) ? orderNo : undefined;
}

/** Whether an address is a Seller Center order page (`tiktokOrderIdFromUrl` finds its number). */
export function isTiktokOrderUrl(url: string | undefined): url is string {
  return tiktokOrderIdFromUrl(url) !== undefined;
}

/** The address of an order's page in Seller Center — what OrderInfo takes for a row of the list. */
export function tiktokOrderUrl(orderId: string): string {
  return `https://${TIKTOK_SELLER_HOST}/order/detail?order_no=${orderId}&shop_region=ID`;
}

// ── Seller Center's order LIST page ──────────────────────────────────────────────────────────────────────────────

/** A tab of Seller Center's order list, by the page's own `tab=` word. */
export type TiktokOrderListTab = "all" | "to_ship" | "shipped" | "completed" | "pending" | "cancellation" | "fail_delivery";

/** Each tab's `search_tab` (none for all) and the `sort_info` the page sends when its address names none. */
export const TIKTOK_ORDER_LIST_TABS: Readonly<Record<TiktokOrderListTab, { searchTab?: string; sort: string }>> = {
  all: { sort: "6" },
  to_ship: { searchTab: "101", sort: "11" },
  shipped: { searchTab: "102", sort: "6" },
  completed: { searchTab: "103", sort: "6" },
  pending: { searchTab: "110", sort: "6" },
  cancellation: { searchTab: "104", sort: "6" },
  fail_delivery: { searchTab: "105", sort: "6" },
};

/** `order/list`'s `condition_list`: each condition a list of values, as text — the shape the page sends. */
export type TiktokListConditions = Record<string, { value: string[] }>;

/** What the list page's address asks Seller Center's `order/list` for: its tab, the conditions and the sort. */
export interface TiktokOrderListAsk {
  tab: TiktokOrderListTab;
  conditions: TiktokListConditions;
  sort: string;
}

/** The address's values for a `<key>[]` parameter that match `shape` — the rest left out. */
function valuesOf(params: URLSearchParams, key: string, shape: RegExp): string[] {
  return params.getAll(`${key}[]`).filter((value) => shape.test(value));
}

/**
 * What Seller Center's order LIST page at `url` shows — `/order` (a trailing `/` allowed), any query: its `tab=` (none,
 * or one the list does not have → all), the sub-filter its `order_status[]` (digits) and `abnormal_pkg_tag[]`
 * (CAPITALS and `_`) carry, and its `selected_sort` (digits; none → the tab's default) — the conditions the page itself
 * sends for it (the table above); `undefined` for any other address (an order page included).
 */
export function tiktokOrderListOf(url: string | undefined): TiktokOrderListAsk | undefined {
  const parsed = sellerCenterUrlOf(url);

  if (parsed === undefined || !/^\/order\/?$/.test(parsed.pathname)) {
    return undefined;
  }

  const params = parsed.searchParams;
  const word = params.get("tab") ?? "";
  const tab: TiktokOrderListTab = Object.hasOwn(TIKTOK_ORDER_LIST_TABS, word) ? (word as TiktokOrderListTab) : "all";
  const own = TIKTOK_ORDER_LIST_TABS[tab];
  const conditions: TiktokListConditions = {};

  if (own.searchTab !== undefined) {
    conditions.search_tab = { value: [own.searchTab] };
  }

  const statuses = valuesOf(params, "order_status", /^[0-9]{1,6}$/);
  const tags = valuesOf(params, "abnormal_pkg_tag", /^[A-Z][A-Z_]{0,63}$/);

  if (statuses.length > 0) {
    conditions.order_status = { value: statuses };
  }

  if (tags.length > 0) {
    conditions.abnormal_pkg_tag = { value: tags };
  }

  const sort = params.get("selected_sort") ?? "";

  return { tab, conditions, sort: /^[0-9]{1,3}$/.test(sort) ? sort : own.sort };
}

/** Whether an address is Seller Center's order LIST page (`tiktokOrderListOf` reads it). */
export function isTiktokOrderListUrl(url: string | undefined): url is string {
  return tiktokOrderListOf(url) !== undefined;
}

/** A tab of the list as the panel draws it: which, TikTok's count for it, and its first page of orders. */
export interface TiktokOrderListRead {
  tab: TiktokOrderListTab;
  total: number;
  orders: ShopeeOrderSummaryRead[];
}

/** What the side panel's Pesanan tab is looking at on a TikTok Shop tab. */
export type TiktokPanelPage =
  /** Not an order page or the order list (another Seller Center page). */
  | { kind: "other" }
  /** An order page whose OrderInfo is still reading. */
  | { kind: "order-loading"; url: string; orderId: string }
  /** An order page whose OrderInfo failed (logged) — or answered no order. */
  | { kind: "unread"; url: string; orderId: string }
  /** A TikTok order, read — drawn as the panel draws any order. */
  | { kind: "order"; read: ShopeeOrderRead }
  /** Seller Center's order LIST page: ExtractOrderList's read of it, as Shopee's (shopee/types.ts `PanelPage`). */
  | { kind: "order-list"; url: string; tab: TiktokOrderListTab; list: OrderListState<TiktokOrderListRead>; refreshing: boolean };
