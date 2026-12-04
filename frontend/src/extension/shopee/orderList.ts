import { Code, ConnectError } from "@connectrpc/connect";

import type { ExtractOrderListResponse } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { quantity, rupiah, textOf } from "./getOneOrder";
import type { PanelPage, ShopeeOrderLine, ShopeeOrderListRead, ShopeeOrderListTab, ShopeeOrderSummaryRead } from "./types";

// SELLER CENTRE'S ORDER LIST → WHAT `ExtractOrderList` ANSWERS. The list reader (listReader.ts) asks Seller Centre's own
// `search_order_list_index` (the tab's ids and its count) and `get_order_list_card_list` (a card per id) — the reads the
// order list page makes — and hands back the part of each card this file reads, raw; this file turns them into the
// tab's orders (the-panel-lists-the-shopee-order-list, docs/technical/frontend/san_warehouse_extension_decision.md).
// Pure, so it is unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping, card by card, in Shopee's order:
//   the order page's id ← the digits of `order_ext_info.odp_url_path_query` ("/portal/sale/order/<digits>", a string —
//     exact), else `order_ext_info.order_id` (a number) — a card with neither is left out: nothing could open it ·
//   order number ← `card_header.order_sn` · buyer ← `card_header.buyer_info.username` · status ← `status_info.status`
//   (Shopee's words) · courier ← `fulfilment_info.masked_channel_name` · total ← `payment_info.total_price` ÷ 100 000
//   (the card's money is in 1/100 000 rupiah — 10 digits where get_one_order gives 5) · lines ← every
//   `item_info_group.item_info_list[].item_list[]`, its `name` and `amount`.
// ⚠ my spec — BUNDLES: a group with `item_ext_info.is_bundle` lists the bundle's items; each item is a line of its own,
//   as any other group's — the bundle itself is not a line.
// THE `*` RULE, as OrderInfo's (*The `*` rule covers only the buyer's own details*): a card carries none of the buyer's
//   own details (the recipient, the phone, the address — the package's, which the reader does not even hand back), so
//   every text here is read as Shopee sent it (`textOf`) — a `*` in a title, a username or a courier is text. Only the
//   money drops a masked value (`rupiah`).
// Shopee's count ← `search_order_list_index`'s `pagination.total`; not a whole number → the orders read.
// ExtractOrderList's answer → the panel: `orderListReadOf` and `orderListPageOf` (below).

/** One card of `get_order_list_card_list`'s `card_list[].order_card`, as far as the mapping reads it — every value
 *  `unknown`, because it comes from a page: each is checked here before it is used. */
export interface OrderListCard {
  card_header?: { order_sn?: unknown; buyer_info?: { username?: unknown } };
  item_info_group?: { item_info_list?: OrderListItemGroup[] };
  /** `total_price`: a NUMBER, in 1/100 000 rupiah. */
  payment_info?: { total_price?: unknown };
  /** `status`: Shopee's words ("Belum Bayar"). */
  status_info?: { status?: unknown };
  fulfilment_info?: { masked_channel_name?: unknown };
  /** `order_id`: a number; `odp_url_path_query`: the order page's path, "/portal/sale/order/<order_id>". */
  order_ext_info?: { order_id?: unknown; odp_url_path_query?: unknown };
}

/** One group of a card's items — a bundle's items when `item_ext_info.is_bundle`. */
export interface OrderListItemGroup {
  item_list?: { name?: unknown; amount?: unknown }[];
  item_ext_info?: { is_bundle?: unknown };
}

/** How many of Shopee's list-money units make one rupiah: a card's `total_price` is in 1/100 000 rupiah. */
export const SHOPEE_LIST_MONEY_PER_RUPIAH = 100_000;

/** The order page path's digits. */
const ORDER_PATH = /^\/portal\/sale\/order\/(\d+)(?:[/?#]|$)/;

/** The card's order page id: the digits of its order page path, else a whole `order_id` number; else `undefined`. */
function orderIdOf(card: OrderListCard): string | undefined {
  const ext = card.order_ext_info;
  const path = typeof ext?.odp_url_path_query === "string" ? ORDER_PATH.exec(ext.odp_url_path_query)?.[1] : undefined;

  if (path !== undefined) {
    return path;
  }

  return typeof ext?.order_id === "number" && Number.isSafeInteger(ext.order_id) && ext.order_id > 0 ? String(ext.order_id) : undefined;
}

/** A card's money in rupiah — `total_price` ÷ 100 000; not a number Shopee could mean → `undefined`, never a 0. */
export function listRupiah(value: unknown): number | undefined {
  const units = rupiah(value);

  return units === undefined ? undefined : units / SHOPEE_LIST_MONEY_PER_RUPIAH;
}

/** Every item of the card, each a line (a bundle's items too). */
function linesOf(card: OrderListCard): ShopeeOrderLine[] {
  const groups = card.item_info_group?.item_info_list;

  return (Array.isArray(groups) ? groups : []).flatMap((group) =>
    (Array.isArray(group?.item_list) ? group.item_list : []).map((item) => ({ name: textOf(item?.name), quantity: quantity(item?.amount) })),
  );
}

/** One card as the list's order — `undefined` when it carries no order page id. */
export function summaryOfCard(card: OrderListCard): ShopeeOrderSummaryRead | undefined {
  const orderId = orderIdOf(card);

  if (orderId === undefined) {
    return undefined;
  }

  return {
    orderId,
    orderSn: textOf(card.card_header?.order_sn) ?? "",
    buyerUsername: textOf(card.card_header?.buyer_info?.username),
    status: textOf(card.status_info?.status),
    total: listRupiah(card.payment_info?.total_price),
    courier: textOf(card.fulfilment_info?.masked_channel_name),
    lines: linesOf(card),
  };
}

/** The tab's orders as `ExtractOrderList` answers them: the cards in Shopee's order (a card with no id left out), and
 *  Shopee's count for the tab — the orders read when Shopee gave no whole number. */
export function orderListOf(tab: ShopeeOrderListTab, total: unknown, cards: readonly OrderListCard[]): ShopeeOrderListRead {
  const orders = cards.map(summaryOfCard).filter((order): order is ShopeeOrderSummaryRead => order !== undefined);

  return { tab, total: quantity(total) ?? orders.length, orders };
}

// ── ExtractOrderList's answer → the side panel ──────────────────────────────────────────────────────────────────

/** The answer as the panel's `ShopeeOrderListRead` — an unset field stays `undefined`; a tab word the panel does not
 *  know reads as all. */
export function orderListReadOf(answer: ExtractOrderListResponse): ShopeeOrderListRead {
  const tabs: readonly ShopeeOrderListTab[] = ["all", "unpaid", "toship", "shipping", "completed"];

  return {
    tab: tabs.includes(answer.tab as ShopeeOrderListTab) ? (answer.tab as ShopeeOrderListTab) : "all",
    total: answer.total,
    orders: answer.orders.map((order) => ({
      orderId: order.orderId,
      orderSn: order.orderSn,
      buyerUsername: order.buyerUsername,
      status: order.status,
      total: order.total,
      courier: order.courier,
      lines: order.lines.map((line) => ({ name: line.name, quantity: line.quantity })),
    })),
  };
}

/**
 * The panel's page for the order list at `url` (its tab `tab`) and the ExtractOrderList read for it:
 *   an answer (the last tab's, kept while a `?type=` switch reads) → listed, its own tab, `refreshing` while a read runs
 *   `failed_precondition` (not signed in to Seller Centre) → not-signed-in;  any other failure → failed
 *   nothing yet → loading
 */
export function orderListPageOf(
  url: string,
  tab: ShopeeOrderListTab,
  read: { data: ExtractOrderListResponse | undefined; error: unknown; isFetching: boolean; isPending: boolean },
): PanelPage {
  if (read.data !== undefined) {
    const list = orderListReadOf(read.data);

    return { kind: "order-list", url, tab: list.tab, list: { kind: "listed", list }, refreshing: read.isFetching && !read.isPending };
  }

  if (read.error) {
    const notSignedIn = ConnectError.from(read.error).code === Code.FailedPrecondition;

    return { kind: "order-list", url, tab, list: { kind: notSignedIn ? "not-signed-in" : "failed" }, refreshing: false };
  }

  return { kind: "order-list", url, tab, list: { kind: "loading" }, refreshing: false };
}
