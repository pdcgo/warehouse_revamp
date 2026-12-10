import { Code, ConnectError } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import type {
  ExtractOrderListResponse,
  ExtractOrderListResponseSchema,
  TiktokOrder,
  TiktokOrderSchema,
  TiktokOrderSummarySchema,
} from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { quantity, rupiah, shown, textOf } from "../shopee/getOneOrder";
import type { ShopeeOrderAddress, ShopeeOrderRead } from "../shopee/types";
import type { TiktokMainOrder } from "./orderReader";
import { TIKTOK_ORDER_LIST_TABS, isTiktokOrderUrl, tiktokOrderIdFromUrl } from "./types";
import type { TiktokOrderListRead, TiktokOrderListTab, TiktokPanelPage } from "./types";

// SELLER CENTER'S ORDERS → WHAT `TiktokOrderService.OrderInfo` AND `ExtractOrderList` ANSWER, and their answers → the
// side panel (the-panel-also-reads-tiktok-shop, step 2 — docs/technical/frontend/san_warehouse_extension_decision.md).
// The reader (orderReader.ts) hands back each `main_order`'s fields raw; this file checks and maps them. Pure, so it is
// unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping (the probes' shapes, 2026-12-10):
//   the id = the ORDER NUMBER ← `main_order_id` — text of digits, exact (a number — 18 digits do not survive a JS number
//     —, blank, missing: the order is left out) ·
//   status code ← the first `order_status_module[]`'s `main_order_status` (a whole number) · status words ← TikTok's
//     own for that code (`TIKTOK_STATUS_WORDS`: the name of the list tab the status sits in; unpaid, which has no tab,
//     as its row says it); a code not in the table → no words ·
//   lines ← `sku_module[]`: `product_name`, `sku_name` as the variation, `quantity`, `sku_unit_price.price_val` ·
//   total ← `price_module.grand_total.price_val` (whole rupiah as text, decimals allowed) ·
//   ordered at ← `trade_order_module.create_time`, ship by ← `latest_rts_time` (unix seconds as text or a number; 0 /
//     blank → not set) ·
//   courier ← the first `delivery_module[]` naming a `shipment_provider_info.name` ·
//   tracking ← each `delivery_module[]` with a `tracking_no`, in order, with the `logistics_info_module[]` of the same
//     `fulfill_unit_id`: its `display_msg` and `timestamp` (milliseconds there → seconds) ·
//   the buyer ← `buyer_nickname`; the recipient ← `shipping_address.items[]` `name`, the phone ← `plain_phone`, else
//     `phone`; the street ← `address`, then `address_detail`, joined with ", " · the region ← `districts[]` top-down:
//     provinsi, kabupaten, kecamatan, desa — no postcode (TikTok's address carries none).
// THE `*` RULE, as Shopee's (masked = not shown): the buyer's own details — the nickname, the recipient, the phone, the
//   street and each region level — carrying `*` are left unset. TikTok masks the nickname, the recipient, the phone, the
//   street, the kecamatan and the desa on EVERY order the probe read (only the provinsi and the kabupaten are plain):
//   the panel says so. Kirim does NOT unmask them: TikTok refused `buyer_contact_info/get` on the owner's order with its
//   privacy words (step 3's probe — the owner's A said Kirim then falls back to sending none), so the draft goes without
//   them and the send area says so (`tiktokBuyerHidden`). A product's title or a courier is text, `*` and all.

/** TikTok's own words for each main status (`main_order_status`): the name of Seller Center's list tab the status sits
 *  in — unpaid, which has no tab, as its row says it (all read 2026-12-10). */
export const TIKTOK_STATUS_WORDS: Readonly<Record<number, string>> = {
  100: "Belum Dibayar",
  101: "Perlu dikirim",
  102: "Dikirim",
  103: "Selesai",
  104: "Dibatalkan",
  110: "Dalam proses",
};

/** An id as Seller Center writes it: text of digits, trimmed — else none. */
function orderIdOf(value: unknown): string | undefined {
  const text = textOf(value);

  return text !== undefined && /^[0-9]+$/.test(text) ? text : undefined;
}

/** Unix seconds from TikTok's text of digits (or a number); 0, blank or anything else → `undefined`. */
export function tiktokSeconds(value: unknown): number | undefined {
  const seconds = typeof value === "number" ? value : typeof value === "string" && /^[0-9]+$/.test(value.trim()) ? Number(value.trim()) : NaN;

  return Number.isFinite(seconds) && seconds > 0 ? Math.trunc(seconds) : undefined;
}

/** Unix seconds from TikTok's milliseconds (a number, or text of digits); 0 or anything else → `undefined`. */
export function tiktokMillisToSeconds(value: unknown): number | undefined {
  const millis = tiktokSeconds(value);

  return millis === undefined ? undefined : Math.trunc(millis / 1000);
}

/** The main status's code — the first status line's whole `main_order_status`, else `undefined`. */
function statusCodeOf(order: TiktokMainOrder): number | undefined {
  const code = (Array.isArray(order.order_status_module) ? order.order_status_module : [])[0]?.main_order_status;

  return typeof code === "number" && Number.isInteger(code) ? code : undefined;
}

/** The order's lines, `sku_module[]` in order. */
function linesOf(order: TiktokMainOrder) {
  return (Array.isArray(order.sku_module) ? order.sku_module : []).map((sku) => ({
    name: textOf(sku?.product_name),
    variation: textOf(sku?.sku_name),
    quantity: quantity(sku?.quantity),
    unitPrice: rupiah(sku?.sku_unit_price?.price_val),
  }));
}

/** The packages, `delivery_module[]` in order. */
function packagesOf(order: TiktokMainOrder) {
  return Array.isArray(order.delivery_module) ? order.delivery_module : [];
}

/** The courier — the first package naming its shipment provider. */
function courierOf(order: TiktokMainOrder): string | undefined {
  for (const pkg of packagesOf(order)) {
    const name = textOf(pkg?.shipment_provider_info?.name);

    if (name !== undefined) {
      return name;
    }
  }

  return undefined;
}

/** Each package with a resi, in order, with its newest tracking line (the logistics line of the same unit). */
function trackingOf(order: TiktokMainOrder) {
  const lines = Array.isArray(order.logistics_info_module) ? order.logistics_info_module : [];

  return packagesOf(order).flatMap((pkg) => {
    const number = textOf(pkg?.tracking_no);

    if (number === undefined) {
      return [];
    }

    const unit = textOf(pkg?.fulfill_unit_id);
    const line = unit === undefined ? undefined : lines.find((candidate) => textOf(candidate?.fulfill_unit_id) === unit);
    const latestAt = tiktokMillisToSeconds(line?.logistics_detail_item?.timestamp);

    return [
      {
        number,
        latest: textOf(line?.logistics_detail_item?.display_msg),
        latestAt: latestAt !== undefined ? BigInt(latestAt) : undefined,
      },
    ];
  });
}

/** An address item's value by its key — shown only (the `*` rule). */
function itemOf(order: TiktokMainOrder, key: string): string | undefined {
  const items = order.buyer_info_module?.shipping_address?.items;
  const item = (Array.isArray(items) ? items : []).find((candidate) => candidate?.key === key);

  return shown(item?.value);
}

/** The address as names — the street's two items, the four region levels top-down; a masked part left out. */
function addressOf(order: TiktokMainOrder): ShopeeOrderAddress | undefined {
  const districts = order.buyer_info_module?.shipping_address?.districts;
  const [provinsi, kabupaten, kecamatan, desa] = (Array.isArray(districts) ? districts : []).map((district) => shown(district?.name));
  const street = [itemOf(order, "address"), itemOf(order, "address_detail")].filter((part): part is string => part !== undefined);
  const named = { line: street.length > 0 ? street.join(", ") : undefined, desa, kecamatan, kabupaten, provinsi };
  const address: ShopeeOrderAddress = {};

  for (const [key, part] of Object.entries(named)) {
    if (part !== undefined) {
      address[key as keyof typeof named] = part;
    }
  }

  return Object.keys(address).length > 0 ? address : undefined;
}

/** One `main_order` as OrderInfo's `TiktokOrder` — `undefined` when it carries no id (nothing could name it). */
export function tiktokOrderOf(order: TiktokMainOrder): MessageInitShape<typeof TiktokOrderSchema> | undefined {
  const orderId = orderIdOf(order.main_order_id);

  if (orderId === undefined) {
    return undefined;
  }

  const statusCode = statusCodeOf(order);
  const orderedAt = tiktokSeconds(order.trade_order_module?.create_time);
  const shipBy = tiktokSeconds(order.trade_order_module?.latest_rts_time);

  return {
    orderId,
    buyerNickname: shown(order.buyer_info_module?.buyer_nickname),
    customerName: itemOf(order, "name"),
    customerPhone: itemOf(order, "plain_phone") ?? itemOf(order, "phone"),
    address: addressOf(order),
    lines: linesOf(order),
    platformTotal: rupiah(order.price_module?.grand_total?.price_val),
    orderedAt: orderedAt !== undefined ? BigInt(orderedAt) : undefined,
    shipBy: shipBy !== undefined ? BigInt(shipBy) : undefined,
    courier: courierOf(order),
    tracking: trackingOf(order),
    status: statusCode !== undefined ? TIKTOK_STATUS_WORDS[statusCode] : undefined,
    statusCode,
  };
}

/** One `main_order` as the list's `TiktokOrderSummary` — `undefined` when it carries no id. */
export function tiktokSummaryOf(order: TiktokMainOrder): MessageInitShape<typeof TiktokOrderSummarySchema> | undefined {
  const orderId = orderIdOf(order.main_order_id);

  if (orderId === undefined) {
    return undefined;
  }

  const statusCode = statusCodeOf(order);

  return {
    orderId,
    buyerNickname: shown(order.buyer_info_module?.buyer_nickname),
    status: statusCode !== undefined ? TIKTOK_STATUS_WORDS[statusCode] : undefined,
    statusCode,
    total: rupiah(order.price_module?.grand_total?.price_val),
    courier: courierOf(order),
    lines: linesOf(order).map((line) => ({ name: line.name, quantity: line.quantity })),
  };
}

/** The order OrderInfo asked for — the `main_order` whose id IS `orderId` (Seller Center answers a list) — else
 *  `not_found`: TikTok gave no such order. */
export function tiktokOrderAnswerOf(orderId: string, orders: readonly TiktokMainOrder[]): MessageInitShape<typeof TiktokOrderSchema> {
  for (const order of orders) {
    const read = tiktokOrderOf(order);

    if (read?.orderId === orderId) {
      return read;
    }
  }

  throw new ConnectError(`Seller Center does not give order ${orderId} (0 no such order in its answer)`, Code.NotFound);
}

/** The tab's orders as ExtractOrderList answers them: in TikTok's order (one with no id left out), with TikTok's count
 *  — the orders read when TikTok gave no whole number. */
export function tiktokOrderListAnswerOf(
  tab: TiktokOrderListTab,
  total: unknown,
  orders: readonly TiktokMainOrder[],
): MessageInitShape<typeof ExtractOrderListResponseSchema> {
  const summaries = orders.flatMap((order) => {
    const summary = tiktokSummaryOf(order);

    return summary === undefined ? [] : [summary];
  });

  return { tab, total: quantity(total) ?? summaries.length, orders: summaries };
}

// ── The answers → the side panel ─────────────────────────────────────────────────────────────────────────────────

/** OrderInfo's order as the panel's order view (shopee/types.ts `ShopeeOrderRead` — one view for both marketplaces):
 *  the order number is TikTok's id; the buyer's nickname stands where Shopee's username does. */
export function tiktokOrderReadOf(order: TiktokOrder): ShopeeOrderRead {
  const address = order.address;

  return {
    orderSn: order.orderId,
    buyerUsername: order.buyerNickname,
    customerName: order.customerName,
    customerPhone: order.customerPhone,
    address:
      address === undefined
        ? undefined
        : {
            line: address.line,
            desa: address.desa,
            kecamatan: address.kecamatan,
            kabupaten: address.kabupaten,
            provinsi: address.provinsi,
            kodePos: address.kodePos,
          },
    lines: order.lines.map((line) => ({ name: line.name, variation: line.variation, quantity: line.quantity, unitPrice: line.unitPrice })),
    platformTotal: order.platformTotal,
    orderedAt: order.orderedAt !== undefined ? Number(order.orderedAt) : undefined,
    shipBy: order.shipBy !== undefined ? Number(order.shipBy) : undefined,
    courier: order.courier,
    tracking: order.tracking.map((parcel) => ({
      number: parcel.number,
      latest: parcel.latest,
      latestAt: parcel.latestAt !== undefined ? Number(parcel.latestAt) : undefined,
    })),
    status: order.status,
  };
}

/**
 * Whether TikTok kept part of the buyer from the panel — the recipient's name, the phone, the street, the kecamatan or
 * the desa unset (masked on every order the probes read): the send area then says, in one line, that the draft goes
 * without them (the-panel-also-reads-tiktok-shop, step 3 — #309). The nickname is not counted: a draft carries it only
 * as the buyer's username, which is never required (the-buyers-username-is-optional).
 */
export function tiktokBuyerHidden(read: ShopeeOrderRead): boolean {
  const a = read.address;

  return [read.customerName, read.customerPhone, a?.line, a?.kecamatan, a?.desa].some((part) => !part?.trim());
}

/**
 * The panel's page for an order page at `url` and OrderInfo's read of it:
 *   not an order page                              → other (no call was made)
 *   still reading                                  → order-loading
 *   an answer carrying the order                   → order, drawn as any order
 *   the call failed (logged), or no order in it    → unread
 */
export function tiktokPanelPageOf(
  url: string | undefined,
  read: { data?: { order?: TiktokOrder }; isPending: boolean; error?: unknown },
): TiktokPanelPage {
  const orderId = tiktokOrderIdFromUrl(url);

  if (orderId === undefined || !isTiktokOrderUrl(url)) {
    return { kind: "other" };
  }

  const order = read.data?.order;

  if (order !== undefined && order.orderId !== "") {
    return { kind: "order", read: tiktokOrderReadOf(order) };
  }

  if (read.isPending && !read.error) {
    return { kind: "order-loading", url, orderId };
  }

  return { kind: "unread", url, orderId };
}

/** ExtractOrderList's answer as the panel draws it — a tab word the panel does not know reads as all. */
export function tiktokOrderListReadOf(answer: ExtractOrderListResponse): TiktokOrderListRead {
  return {
    tab: Object.hasOwn(TIKTOK_ORDER_LIST_TABS, answer.tab) ? (answer.tab as TiktokOrderListTab) : "all",
    total: answer.total,
    orders: answer.orders.map((order) => ({
      orderId: order.orderId,
      orderSn: order.orderId,
      buyerUsername: order.buyerNickname,
      status: order.status,
      total: order.total,
      courier: order.courier,
      lines: order.lines.map((line) => ({ name: line.name, quantity: line.quantity })),
    })),
  };
}

/**
 * The panel's page for the order list at `url` (its tab `tab`) and the ExtractOrderList read for it, as Shopee's
 * (shopee/orderList.ts `orderListPageOf`):
 *   an answer (the last tab's, kept while another tab reads) → listed, its own tab, `refreshing` while a read runs
 *   `failed_precondition` (not signed in to Seller Center) → not-signed-in;  any other failure → failed
 *   nothing yet → loading
 */
export function tiktokOrderListPageOf(
  url: string,
  tab: TiktokOrderListTab,
  read: { data: ExtractOrderListResponse | undefined; error: unknown; isFetching: boolean; isPending: boolean },
): TiktokPanelPage {
  if (read.data !== undefined) {
    const list = tiktokOrderListReadOf(read.data);

    return { kind: "order-list", url, tab: list.tab, list: { kind: "listed", list }, refreshing: read.isFetching && !read.isPending };
  }

  if (read.error) {
    const notSignedIn = ConnectError.from(read.error).code === Code.FailedPrecondition;

    return { kind: "order-list", url, tab, list: { kind: notSignedIn ? "not-signed-in" : "failed" }, refreshing: false };
  }

  return { kind: "order-list", url, tab, list: { kind: "loading" }, refreshing: false };
}
