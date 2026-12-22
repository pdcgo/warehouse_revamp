// WHAT THE SIDE PANEL KNOWS ABOUT ONE SHOPEE ORDER — the shape OrderInfo's answer carries to it.
//
// Filled from Seller Centre's own `get_one_order`, read in a tab the service worker opens (services/shopeeOrder.ts,
// mapped by shopee/getOneOrder.ts); the stories feed it made-up values (never a real buyer: this repo is public). Every
// field but the order number is OPTIONAL, because a draft may miss things (drafts-exist-only-for-the-third-party-app): a
// field Shopee did not show — or masked with `*` — stays `undefined` and the panel says so, without blocking the send.

/** One line of the order as Shopee shows it — the product's title, its variation, how many and the unit price. */
export interface ShopeeOrderLine {
  /** The listing's title, verbatim. */
  name?: string;
  /** Shopee's variation text ("Hitam, L"). */
  variation?: string;
  quantity?: number;
  /** Rupiah, as shown. */
  unitPrice?: number;
}

/** The address as names, the way an order stores it (an-address-is-plain-names) — every part may be missing. */
export interface ShopeeOrderAddress {
  /** Street, house number, RT/RW — the part no region dataset supplies. */
  line?: string;
  desa?: string;
  kecamatan?: string;
  kabupaten?: string;
  provinsi?: string;
  kodePos?: string;
}

export interface ShopeeOrderRead {
  /** Shopee's order number ("No. Pesanan") — the draft's `external_id`, the one thing a draft must have. */
  orderSn: string;
  /** The buyer's Shopee username. */
  buyerUsername?: string;
  /** The recipient's name and phone. */
  customerName?: string;
  customerPhone?: string;
  address?: ShopeeOrderAddress;
  /** Empty when the page showed no readable line. */
  lines: ShopeeOrderLine[];
  /** What the buyer paid on Shopee, rupiah. */
  platformTotal?: number;
  /** When the order was placed, unix seconds. */
  orderedAt?: number;
  /** Shopee's ship-by deadline, unix seconds. */
  shipBy?: number;
  /** The courier as Shopee names it ("J&T Express", "SPX Standard") — the extension maps it onto our channel. */
  courier?: string;
  /** The parcel's tracking — one per package Shopee lists, in its order (a split order has several); unset or empty
   *  before the order ships (*OrderInfo carries the parcel's tracking*). Shown on the card; the first package's number
   *  is also the draft's resi (draftPush.ts `resiOf`, *The draft carries the resi after all*). */
  tracking?: ShopeeOrderTracking[];
  /** Shopee's own words for the order's status (get_one_order's `status_info_v2.status` — "Sudah Kirim"), as a list
   *  row's `ShopeeOrderSummaryRead.status`: what the order card's Jadikan Dikirim reads
   *  (the-panel-sets-dikirim-when-shopee-has-shipped). Unset when Shopee gave none. */
  status?: string;
  /** What Shopee says it will pay out for the order — its income breakdown (an-order-carries-its-marketplace-deductions),
   *  set only when the read passed the guard (shopee/incomeBreakdown.ts); the draft push sends it
   *  (draftPush.ts). Unset = no breakdown: the push leaves it out, today's behaviour. Not drawn on the panel. */
  income?: ShopeeOrderIncome;
}

/** An order's income breakdown, rupiah: `subTotal` + Σ `deductions[].amount` = `total` (the guard's check). */
export interface ShopeeOrderIncome {
  /** *Subtotal Pesanan* (MERCHANDISE_SUBTOTAL), above 0. */
  subTotal: number;
  /** Every other top line but the total, in Shopee's order, none at 0 — each its words, its code and its signed amount. */
  deductions: ShopeeOrderIncomeLine[];
  /** *(Estimasi) Total Penghasilan* (ESCROW_AMOUNT). */
  total: number;
}

/** One top line of the income breakdown — Shopee's words, Shopee's code ("" = none), the amount signed as Shopee gives it. */
export interface ShopeeOrderIncomeLine {
  name: string;
  code: string;
  amount: number;
}

/** One package's tracking: its resi as the order page shows it, and the newest tracking line. */
export interface ShopeeOrderTracking {
  /** The courier's resi — Shopee's `third_party_tn`, else its own `consignment_no`. */
  number: string;
  /** The newest tracking line, in Shopee's words. */
  latest?: string;
  /** When that line was logged, unix seconds. */
  latestAt?: number;
}

/** What the side panel is looking at — the active tab, as far as the extension can tell. */
export type PanelPage =
  /** Not a Shopee order page (or a site the extension may not read). */
  | { kind: "other" }
  /** A Shopee order page the extension has no reading of — asking, the read failed, or Shopee answered no order number.
   *  `orderId`: the page's id as the service worker's OrderInfo answered it, once it has (not drawn). */
  | { kind: "shopee-unread"; url: string; orderId?: string }
  /** A Shopee order, read. */
  | { kind: "order"; read: ShopeeOrderRead }
  /** Seller Centre's order LIST page (the-panel-lists-the-shopee-order-list): ExtractOrderList's read of it. `tab` is the
   *  tab the drawn rows are of — the answer's own while one is drawn (a `?type=` switch keeps the last tab's rows, dimmed,
   *  `refreshing`, until the new tab's answer lands), else the address's. */
  | { kind: "order-list"; url: string; tab: ShopeeOrderListTab; list: OrderListState; refreshing: boolean };

/** A Seller Centre order page: the host, the path, the id's digits, then the end, a further path, a query or a hash. */
const SHOPEE_ORDER_URL = /^https:\/\/seller\.shopee\.co\.id\/portal\/sale\/order\/(\d+)(?:[/?#]|$)/;

/**
 * The order id in a Shopee Seller Centre order page's address — `https://seller.shopee.co.id/portal/sale/order/<id>`,
 * a query string or a path after the digits allowed — as the digits, exact (never parsed as a number); `undefined` for
 * any other address. The owner's real link confirmed the shape (its-parts-talk-through-connectrpc-service-worker).
 */
export function shopeeOrderIdFromUrl(url: string | undefined): string | undefined {
  return url === undefined ? undefined : SHOPEE_ORDER_URL.exec(url)?.[1];
}

/** Whether an address is a Shopee Seller Centre order page (`shopeeOrderIdFromUrl` finds its id). */
export function isShopeeOrderUrl(url: string | undefined): url is string {
  return shopeeOrderIdFromUrl(url) !== undefined;
}

/** The panel's page for the active tab's address, before any answer. */
export function panelPageFor(url: string | undefined): PanelPage {
  const list = shopeeOrderListTabOf(url);

  if (list !== undefined) {
    return { kind: "order-list", url: url!, tab: list.tab, list: { kind: "loading" }, refreshing: false };
  }

  return isShopeeOrderUrl(url) ? { kind: "shopee-unread", url } : { kind: "other" };
}

// ── Seller Centre's order LIST page ───────────────────────────────────────────────────────────────────────────────

/** A tab of Seller Centre's order list, by the page's own `?type=` word. */
export type ShopeeOrderListTab = "all" | "unpaid" | "toship" | "shipping" | "completed";

/** Each tab's `order_list_tab` — the code the list page sends Seller Centre's `search_order_list_index` and
 *  `get_order_list_card_list` for it (read from the real page, the-panel-lists-the-shopee-order-list). */
export const SHOPEE_ORDER_LIST_TABS: Readonly<Record<ShopeeOrderListTab, number>> = {
  all: 100,
  unpaid: 200,
  toship: 300,
  shipping: 400,
  completed: 500,
};

/** The list page: the host, the path, nothing after it but an optional `/`, a query or a hash — no order's digits. */
const SHOPEE_ORDER_LIST_URL = /^https:\/\/seller\.shopee\.co\.id\/portal\/sale\/order\/?(?:[?#]|$)/;

/**
 * The tab a Seller Centre order LIST page's address shows — `https://seller.shopee.co.id/portal/sale/order`, any query:
 * its `?type=` (`unpaid`, `toship`, `shipping`, `completed`; none, `all` or anything else → `all`, code 100) — and
 * Seller Centre's `order_list_tab` code for it; `undefined` for any other address (an order page included).
 */
export function shopeeOrderListTabOf(url: string | undefined): { tab: ShopeeOrderListTab; code: number } | undefined {
  if (url === undefined || !SHOPEE_ORDER_LIST_URL.test(url)) {
    return undefined;
  }

  const type = new URL(url).searchParams.get("type") ?? "";
  const tab: ShopeeOrderListTab = Object.hasOwn(SHOPEE_ORDER_LIST_TABS, type) ? (type as ShopeeOrderListTab) : "all";

  return { tab, code: SHOPEE_ORDER_LIST_TABS[tab] };
}

/** Whether an address is Seller Centre's order LIST page (`shopeeOrderListTabOf` reads a tab from it). */
export function isShopeeOrderListUrl(url: string | undefined): url is string {
  return shopeeOrderListTabOf(url) !== undefined;
}

/** The address of an order's page in Seller Centre — what OrderInfo takes for a row of the list. */
export function shopeeOrderUrl(orderId: string): string {
  return `https://seller.shopee.co.id/portal/sale/order/${orderId}`;
}

/** One order as Seller Centre's order LIST shows it — what ExtractOrderList's `ShopeeOrderSummary` carries. */
export interface ShopeeOrderSummaryRead {
  /** The order page's id, exact (digits). */
  orderId: string;
  /** Shopee's order number — "" when the card showed none. */
  orderSn: string;
  buyerUsername?: string;
  /** Shopee's own words for the order's status ("Perlu Dikirim"). */
  status?: string;
  /** What the buyer pays, rupiah. */
  total?: number;
  /** The courier as the card names it. */
  courier?: string;
  /** The items — name and quantity only (a card shows no variation or unit price). */
  lines: ShopeeOrderLine[];
}

/** A tab of the list: which, Shopee's count for it, and its first page of orders. */
export interface ShopeeOrderListRead {
  tab: ShopeeOrderListTab;
  total: number;
  orders: ShopeeOrderSummaryRead[];
}

/** What the panel draws for the list: its read in flight, its answer, or why there is none. `L` is the answer as the
 *  panel draws it — Shopee's tab read, or a TikTok one (tiktok/types.ts): only its count and orders are drawn. */
export type OrderListState<L = ShopeeOrderListRead> =
  | { kind: "loading" }
  | { kind: "listed"; list: L }
  /** ExtractOrderList answered `failed_precondition`: this browser is not signed in to Seller Centre. */
  | { kind: "not-signed-in" }
  | { kind: "failed" };
