import { textOf, unixSeconds } from "./getOneOrder";
import type { ShopeeOrderTracking } from "./types";

// SELLER CENTRE'S PACKAGES → THE ORDER'S TRACKING. The page reader (pageReader.ts), once `get_one_order` has answered,
// also asks Seller Centre's own `GET /api/v3/order/get_package?order_id=<the URL's digits>` — the read behind the order
// page's "Informasi Jasa Kirim" — and hands back the part of its `data.order_info.package_list[]` this file reads, raw;
// this file turns it into the order's tracking (*OrderInfo carries the parcel's tracking*,
// docs/technical/frontend/san_warehouse_extension_decision.md). Pure, so it is unit-tested here and never runs inside
// the page.
//
// ⚠ my spec — the mapping, one entry per package, in Shopee's order (a `split_up` order has several):
//   the resi = `third_party_tn` — the courier's number, the one the page shows after "#" — else `consignment_no`
//     (Shopee's own number for the package, another pattern); trimmed; a package with neither is LEFT OUT (an order not
//     shipped yet has none, so its tracking is empty);
//   the newest line = the `tracking_info[]` entry with the greatest `ctime` (unix seconds — the list is not trusted to be
//     sorted): its `description`, trimmed (blank → unset), and that `ctime`.
// A `*` in a resi or a tracking line is text (as in an order number or a courier), never read as a mask.

/**
 * One of `get_package`'s `data.order_info.package_list[]`, as far as the mapping reads it — every value `unknown`,
 * because it comes from a page: each is checked here before it is used. The comments say what Shopee sends.
 */
export interface GetPackage {
  /** The courier's resi — what the order page shows after "#" ("" before the order ships). */
  third_party_tn?: unknown;
  /** Shopee's own number for the package — a different pattern from the courier's resi. */
  consignment_no?: unknown;
  /** The parcel's tracking history — each line `{ ctime, description }`. */
  tracking_info?: GetPackageTrackingLine[];
}

/** One line of a package's `tracking_info[]`, as far as the mapping reads it. */
export interface GetPackageTrackingLine {
  /** When the line was logged, unix seconds. */
  ctime?: unknown;
  /** Shopee's words for it ("Paket telah diterima …"). */
  description?: unknown;
}

/** The newest line of a package's tracking history — the greatest `ctime` (a whole unix-seconds number above 0; the
 *  first of equal ones): its description (blank → unset) and its time; none → both unset. */
function latestOf(lines: unknown): Pick<ShopeeOrderTracking, "latest" | "latestAt"> {
  if (!Array.isArray(lines)) {
    return {};
  }

  let newest: { at: number; description: unknown } | undefined;

  for (const line of lines as (GetPackageTrackingLine | null | undefined)[]) {
    const at = unixSeconds(line?.ctime);

    if (at !== undefined && (newest === undefined || at > newest.at)) {
      newest = { at, description: line?.description };
    }
  }

  if (newest === undefined) {
    return {};
  }

  const latest = textOf(newest.description);

  return latest === undefined ? { latestAt: newest.at } : { latest, latestAt: newest.at };
}

/** `get_package`'s packages as the order's tracking — one per package with a resi, in Shopee's order; nothing read
 *  (no packages, or none with a resi) → empty. */
export function trackingOfGetPackage(packages: GetPackage[] | undefined): ShopeeOrderTracking[] {
  if (!Array.isArray(packages)) {
    return [];
  }

  const tracking: ShopeeOrderTracking[] = [];

  for (const parcel of packages as (GetPackage | null | undefined)[]) {
    const number = textOf(parcel?.third_party_tn) ?? textOf(parcel?.consignment_no);

    if (number !== undefined) {
      tracking.push({ number, ...latestOf(parcel?.tracking_info) });
    }
  }

  return tracking;
}
