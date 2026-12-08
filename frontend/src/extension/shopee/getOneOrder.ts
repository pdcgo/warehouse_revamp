import type { ShopeeOrderAddress, ShopeeOrderLine, ShopeeOrderRead } from "./types";

// SELLER CENTRE'S ORDER → THE PANEL'S `ShopeeOrderRead`. The page reader (pageReader.ts) asks Seller Centre's own
// `GET /api/v3/order/get_one_order?order_id=<the URL's digits>` — the read Seller Centre's order page makes — and hands
// back the part of its `data` this file reads, raw; this file turns it into the order (*OrderInfo reads the order from
// Seller Centre's get_one_order*, docs/technical/frontend/san_warehouse_extension_decision.md). Pure, so it is
// unit-tested here and never runs inside the page.
//
// ⚠ my spec — the mapping:
//   order_sn → order number · buyer_user.user_name → buyer · buyer_address_name / buyer_address_phone → recipient /
//   phone · shipping_address → the address parts (addressOf) · order_items[] → lines (product.name, item_model.name as
//   the variation, amount, order_price) · total_price → platform total · create_time / ship_by_date → ordered at /
//   ship by (unix seconds; 0 = not set) · the courier: fulfillment_carrier_name, else checkout_carrier_name, else
//   actual_carrier · status_info_v2.status → Shopee's status words (trimmed, blank → absent; a `*` stays text).
// ⚠ my spec — MASKED = NOT SHOWN: Shopee hides the recipient, the phone and the street with `*` on some orders (an
// unpaid one did). Any text carrying `*` counts as not shown — absent, so the panel says so and a draft never stores
// asterisks; in the address only the masked PART goes (the region parts and the postcode stay).
// Bundles: a line whose `item_list` is not empty (a bundle deal's parts) is kept as its parent line, as it is — no
// sample of one has been seen yet.

/**
 * The part of `get_one_order`'s `data` the reader hands back — every value `unknown`, because it comes from a page:
 * each is checked here before it is used. The comments say what Shopee sends.
 */
export interface GetOneOrder {
  /** Shopee's order number, a string ("No. Pesanan"). */
  order_sn?: unknown;
  /** What the buyer paid — a STRING of whole rupiah ("125000"). */
  total_price?: unknown;
  /** When the order was placed, unix seconds. */
  create_time?: unknown;
  /** Shopee's ship-by deadline, unix seconds — 0 on an unpaid order. */
  ship_by_date?: unknown;
  /** The courier the order ships with — "" on an unpaid order. */
  fulfillment_carrier_name?: unknown;
  /** The courier the buyer picked at checkout. */
  checkout_carrier_name?: unknown;
  actual_carrier?: unknown;
  /** The buyer's Shopee account — `user_name`, never masked. */
  buyer_user?: { user_name?: unknown };
  /** The recipient's name and phone — masked with `*` on some orders. */
  buyer_address_name?: unknown;
  buyer_address_phone?: unknown;
  /** ONE comma-separated string: the typed street parts, then the region dataset's UPPERCASE kabupaten, kecamatan and
   *  provinsi (no desa), "ID", the postcode. */
  shipping_address?: unknown;
  order_items?: GetOneOrderItem[];
  /** Shopee's own words for the order's status — `status` ("Sudah Kirim" on a shipped order), the words the list's
   *  card carries in `status_info.status`. Beside it Shopee also sends a numeric `status`, which nothing reads. */
  status_info_v2?: { status?: unknown };
}

/** One of `get_one_order`'s `order_items[]`, as far as the mapping reads it. */
export interface GetOneOrderItem {
  /** How many, a number. */
  amount?: unknown;
  /** The line's unit price — a STRING of whole rupiah. */
  order_price?: unknown;
  product?: { name?: unknown };
  /** The variation — `name` is "" when the product has none. */
  item_model?: { name?: unknown };
}

/** A text as Shopee sent it: trimmed; `undefined` for a non-string or a blank. For the fields Shopee never masks — the
 *  order number, the buyer's username, a listing's title and variation, the courier — where a `*` is real text
 *  ("Kaos *Promo*" is a title some shops use). */
export function textOf(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const text = value.trim();

  return text === "" ? undefined : text;
}

/** A buyer's own detail Shopee SHOWED — the recipient, the phone, an address part, the ones Shopee masks on some orders:
 *  trimmed; `undefined` for a non-string, a blank, or a value carrying `*` (masked = not shown). */
export function shown(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const text = value.trim();

  return text === "" || text.includes("*") ? undefined : text;
}

/** Whole rupiah — Shopee sends money as a string of digits ("125000"); a number is taken too. Anything else (a blank,
 *  a mask, letters) → `undefined`, never a 0 the buyer did not pay. */
export function rupiah(value: unknown): number | undefined {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : undefined;
  }

  const text = shown(value);

  return text !== undefined && /^\d+(\.\d+)?$/.test(text) ? Number(text) : undefined;
}

/** A unix-seconds date — 0 is Shopee's "not set" (an unpaid order's ship-by) and reads as `undefined`. */
export function unixSeconds(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : undefined;
}

/** A line's quantity — a whole number the proto's uint32 holds, else `undefined`. */
export function quantity(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 0xffffffff ? value : undefined;
}

/** The courier as Shopee names it: the one the order ships with, else the buyer's checkout pick, else the actual
 *  carrier — the first that is shown. */
export function courierOf(order: GetOneOrder): string | undefined {
  return textOf(order.fulfillment_carrier_name) ?? textOf(order.checkout_carrier_name) ?? textOf(order.actual_carrier);
}

/** A part of Shopee's address that comes from its region dataset: UPPERCASE — a capital letter and no small one. */
const isRegionPart = (part: string) => /\p{Lu}/u.test(part) && !/\p{Ll}/u.test(part) && !part.includes("*");

/**
 * The address parts in Shopee's ONE `shipping_address` string — split on commas and trimmed; a trailing 5-digit part
 * is the postcode; a trailing "ID" (after the postcode is taken) is the country and dropped; then, from the END, the
 * run of UPPERCASE parts, at most three. Shopee writes them KABUPATEN, KECAMATAN, PROVINSI and holds no desa (*Shopee's
 * address string runs kabupaten → kecamatan → provinsi, and holds no desa*, san_warehouse_extension_decision.md), so
 * the last is the provinsi, the one before it the kecamatan, the one before that the kabupaten — and the read STOPS:
 * no desa is ever read, and an UPPERCASE street part before the kabupaten ("BLOK C") stays in the street line. Every
 * part before the run, joined with ", ", is the street line. A MASKED part (`*`) drops alone — the region parts and
 * the postcode stay — and a street made only of masked parts is absent.
 */
export function addressOf(value: unknown): ShopeeOrderAddress | undefined {
  if (typeof value !== "string") {
    return undefined;
  }

  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const address: ShopeeOrderAddress = {};

  if (parts.length > 0 && /^\d{5}$/.test(parts[parts.length - 1]!)) {
    address.kodePos = parts.pop();
  }

  if (parts[parts.length - 1] === "ID") {
    parts.pop();
  }

  // The region run, read from the end: provinsi, kecamatan, kabupaten — then stop (no desa). A run shorter than three
  // is read in the same order and leaves the higher level unread (two parts → provinsi and kecamatan, no kabupaten)
  // rather than guessing which level Shopee left out.
  const region: string[] = [];

  while (region.length < 3 && parts.length > 0 && isRegionPart(parts[parts.length - 1]!)) {
    region.push(parts.pop()!);
  }

  const [provinsi, kecamatan, kabupaten] = region;
  const line = parts.filter((part) => !part.includes("*")).join(", ");
  const named = { line: line === "" ? undefined : line, kecamatan, kabupaten, provinsi };

  for (const [key, part] of Object.entries(named)) {
    if (part !== undefined) {
      address[key as keyof typeof named] = part;
    }
  }

  return Object.keys(address).length > 0 ? address : undefined;
}

function lineOf(item: GetOneOrderItem | null | undefined): ShopeeOrderLine {
  return {
    name: textOf(item?.product?.name),
    variation: textOf(item?.item_model?.name),
    quantity: quantity(item?.amount),
    unitPrice: rupiah(item?.order_price),
  };
}

/** `get_one_order`'s order as the panel's `ShopeeOrderRead` — what Shopee did not show (or masked) left `undefined`;
 *  no order number → "" (the panel then shows the page as not read). */
export function readOfGetOneOrder(order: GetOneOrder): ShopeeOrderRead {
  return {
    orderSn: textOf(order.order_sn) ?? "",
    buyerUsername: textOf(order.buyer_user?.user_name),
    customerName: shown(order.buyer_address_name),
    customerPhone: shown(order.buyer_address_phone),
    address: addressOf(order.shipping_address),
    lines: Array.isArray(order.order_items) ? order.order_items.map(lineOf) : [],
    platformTotal: rupiah(order.total_price),
    orderedAt: unixSeconds(order.create_time),
    shipBy: unixSeconds(order.ship_by_date),
    courier: courierOf(order),
    status: textOf(order.status_info_v2?.status),
  };
}
