import type { GetOneOrder } from "./getOneOrder";
import type { GetPackage } from "./getPackage";

// THE ORDER PAGE'S READER — the function OrderInfo runs INSIDE the Seller Centre tab it opened
// (services/shopeeOrder.ts, through `chrome.scripting.executeScript`). Chrome SERIALISES it into the page: it may use
// nothing from outside its own body — no imports, no closures, no helper of this file; every helper is declared inside
// it — and what it returns crosses back by structured clone (plain values only).
//
// It reads Seller Centre the way the owner's San Remote does (*The tab is read the way San Remote reads Seller Centre*,
// docs/technical/frontend/san_warehouse_extension_decision.md): through Seller Centre's OWN JSON endpoints, called from
// the page with the page's cookies and the `SPC_CDS` cookie's value in the query (`SPC_CDS_VER=2`) — not by scraping
// the screen. A background tab gets no animation frames, so every wait polls with `setTimeout`, never
// `requestAnimationFrame`.
//
// The ORDER is Seller Centre's own read of it — the one its order page makes (*OrderInfo reads the order from Seller
// Centre's get_one_order*): `GET /api/v3/order/get_one_order?order_id=<the URL's digits>`. The reader hands back only
// the fields the mapping reads, RAW (shopee/getOneOrder.ts checks and maps them outside the page — masks included).
//
// The parcel's TRACKING is Seller Centre's own read of the order's packages — the one behind the order page's
// "Informasi Jasa Kirim" (*OrderInfo carries the parcel's tracking*): `GET /api/v3/order/get_package?order_id=<the
// same digits>`, asked once the order has answered; each package's resi and tracking history are handed back raw
// (shopee/getPackage.ts maps them). ⚠ my spec — the order matters more than its resi: a `get_package` that fails (a
// code other than 0, an answer that is not JSON, the call itself throwing) leaves the packages out, and the order is
// answered all the same.

/**
 * The reader's answer: signed in, with Seller Centre's order (`found`) and its packages (`packages` — empty when
 * `get_package` failed or listed none), or with Seller Centre refusing the order — its `code` and `message` (OrderInfo
 * answers `not_found`); or not signed in to Seller Centre, and why.
 */
export type ShopeeOrderPageAnswer =
  | { signedIn: true; found: true; order: GetOneOrder; packages?: GetPackage[] }
  | { signedIn: true; found: false; code: number; message: string }
  | { signedIn: false; reason: string };

/** How long the reader waits for the page to be ready (`SPC_CDS` set, or the login shown), and how often it looks. */
export interface ShopeeOrderPageWait {
  waitMs: number;
  everyMs: number;
}

/** What the reader is run with: the order's id (the URL's digits) and how it waits. */
export interface ShopeeOrderPageRun extends ShopeeOrderPageWait {
  orderId: string;
}

/**
 * Reads the Seller Centre order page it runs in. Not signed in — the page is Seller Centre's login
 * (`/account/signin|login`, or the accounts.shopee host), or the shop's own account read (`/api/selleraccount/shop_info/`,
 * the read San Remote checks a session with) does not answer `code: 0` — answers `signedIn: false` with the reason.
 * Signed in, it asks `get_one_order` for `run.orderId`: `code: 0` → `found` with the order's raw fields; any other code,
 * or an answer that is not JSON → `found: false` with Seller Centre's code and message. Found, it then asks
 * `get_package` for the same id: `code: 0` → each package's raw resi and tracking history in `packages`; any failure →
 * no packages, the order found all the same.
 */
export async function readShopeeOrderPage(run: ShopeeOrderPageRun): Promise<ShopeeOrderPageAnswer> {
  const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

  // Polls `test` every `run.everyMs` until it holds or `run.waitMs` has passed — timers only (see above).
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

  // One call of Seller Centre's own JSON API, from the page (its cookies), as San Remote's `api()`: an answer that is
  // not JSON (an HTML error page, a gateway) reads as `{ code: -1, message }`.
  const api = async (path: string, params: Record<string, string> = {}): Promise<{ code?: number; message?: string; data?: unknown }> => {
    const query = new URLSearchParams({ SPC_CDS: cds(), SPC_CDS_VER: "2", ...params });
    const res = await fetch(`${path}?${query}`, { credentials: "include", headers: { accept: "application/json" } });
    const body = await res.text();

    try {
      return JSON.parse(body) as { code?: number; message?: string; data?: unknown };
    } catch {
      return { code: -1, message: `HTTP ${res.status}: ${body.slice(0, 200)}` };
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

  const got = await api("/api/v3/order/get_one_order", { order_id: run.orderId });

  if (got.code !== 0) {
    return { signedIn: true, found: false, code: got.code ?? -1, message: got.message ?? "" };
  }

  // The fields the mapping reads, as plain values (the answer crosses back by structured clone): a key one level down
  // when its parent is an object, else `undefined` — Seller Centre's answer is not trusted to have the shape.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;
  const data = got.data;
  const items = at(data, "order_items");

  // The parcel's tracking: `get_package` for the same id. Its failure never fails the order (⚠ my spec) — a code other
  // than 0, an answer that is not JSON or the call throwing → no packages.
  let packages: GetPackage[] = [];

  try {
    const pack = await api("/api/v3/order/get_package", { order_id: run.orderId });
    const list = pack.code === 0 ? at(at(pack.data, "order_info"), "package_list") : undefined;

    if (Array.isArray(list)) {
      packages = list.map((parcel: unknown) => {
        const lines = at(parcel, "tracking_info");

        return {
          third_party_tn: at(parcel, "third_party_tn"),
          consignment_no: at(parcel, "consignment_no"),
          tracking_info: Array.isArray(lines)
            ? lines.map((line: unknown) => ({ ctime: at(line, "ctime"), description: at(line, "description") }))
            : [],
        };
      });
    }
  } catch {
    packages = [];
  }

  return {
    signedIn: true,
    found: true,
    order: {
      order_sn: at(data, "order_sn"),
      total_price: at(data, "total_price"),
      create_time: at(data, "create_time"),
      ship_by_date: at(data, "ship_by_date"),
      fulfillment_carrier_name: at(data, "fulfillment_carrier_name"),
      checkout_carrier_name: at(data, "checkout_carrier_name"),
      actual_carrier: at(data, "actual_carrier"),
      buyer_user: { user_name: at(at(data, "buyer_user"), "user_name") },
      buyer_address_name: at(data, "buyer_address_name"),
      buyer_address_phone: at(data, "buyer_address_phone"),
      shipping_address: at(data, "shipping_address"),
      order_items: Array.isArray(items)
        ? items.map((item: unknown) => ({
            amount: at(item, "amount"),
            order_price: at(item, "order_price"),
            product: { name: at(at(item, "product"), "name") },
            item_model: { name: at(at(item, "item_model"), "name") },
          }))
        : [],
      // Shopee's status WORDS ("Sudah Kirim"), the list card's `status_info.status` — the numeric `status` beside them
      // is not read.
      status_info_v2: { status: at(at(data, "status_info_v2"), "status") },
    },
    packages,
  };
}
