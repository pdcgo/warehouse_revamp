// THE OPEN SHOP'S READER — the function `TiktokOrderService.ShopIdentity` runs INSIDE a TikTok Shop Seller Center tab
// (services/tiktokOrder.ts, through `chrome.scripting.executeScript`, the extension's ISOLATED world). Chrome SERIALISES
// it into the page: it may use nothing from outside its own body — no imports, no closures, no helper of this file;
// every helper is declared inside it — and what it returns crosses back by structured clone (plain values only).
//
// What it reads is the probe's (the-panel-also-reads-tiktok-shop, its 🔄 *Step 0 — the probe*,
// docs/technical/frontend/san_warehouse_extension_decision.md): Seller Center's own
// `POST /api/v1/seller/workbench/get_all_sellers` with `{}` — a plain same-origin fetch with the page's cookies, no
// token or signature — answering `{code, message, data}` (`code 0` = success) with
// `data.sellers_data[<global seller id>].global_seller.seller_map[]`, one entry per shop; and the
// `oec_seller_id_unified_seller_env` cookie, the `seller_id` of the shop the page is working as (readable from the
// page — not HttpOnly — 19 digits). It hands back only what the mapping reads, RAW (tiktok/shopIdentity.ts checks and
// maps it outside the page): each shop's `seller_id`, `shop_name` and `shop_code` — nothing else (no logo, no status).

/** How long the reader waits for the page's session, and how often it looks. */
export interface TiktokPageWait {
  waitMs: number;
  everyMs: number;
}

/** One `seller_map` entry as the mapping reads it — every value `unknown`: it comes from a page. */
export interface TiktokSellerMapEntry {
  seller_id: unknown;
  shop_name: unknown;
  shop_code: unknown;
}

/**
 * The reader's answer: Seller Center named its shops — every `seller_map` entry, in its order, and the cookie's open
 * shop (`""` when the page has none); or not signed in, and why (`get_all_sellers` answered a code other than 0, or not
 * JSON).
 */
export type TiktokShopPageAnswer =
  | { signedIn: true; openSellerId: string; shops: TiktokSellerMapEntry[] }
  | { signedIn: false; reason: string };

/** Seller Center's call that names the shops. */
export const GET_ALL_SELLERS = "/api/v1/seller/workbench/get_all_sellers";

/** The cookie naming the shop the page is working as. */
export const OPEN_SELLER_COOKIE = "oec_seller_id_unified_seller_env";

/**
 * Reads the shops in the Seller Center tab it runs in — any Seller Center page. It waits (timers only: a background tab
 * gets no animation frames) up to `run.waitMs` for the page's open-shop cookie — a page still signing in sets it late —
 * then asks `get_all_sellers` whether the cookie came or not: a session that answers `code 0` is signed in. A code
 * other than 0 — or an answer that is not JSON (code -1 with its status and start as the message) — is not signed in.
 */
export async function readTiktokShopPage(run: TiktokPageWait): Promise<TiktokShopPageAnswer> {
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
  // the shape.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;

  await until(() => openSellerId() !== "");

  const answer = await api("/api/v1/seller/workbench/get_all_sellers", {});

  if (answer.code !== 0) {
    const code = typeof answer.code === "number" ? answer.code : -1;
    const message = typeof answer.message === "string" ? answer.message : "";

    return { signedIn: false, reason: `Seller Center does not name its shops (${code} ${message})` };
  }

  const shops: TiktokSellerMapEntry[] = [];
  const sellersData = at(answer.data, "sellers_data");

  if (sellersData !== null && typeof sellersData === "object") {
    for (const seller of Object.values(sellersData as Record<string, unknown>)) {
      const sellerMap = at(at(seller, "global_seller"), "seller_map");

      if (!Array.isArray(sellerMap)) {
        continue;
      }

      for (const shop of sellerMap) {
        shops.push({ seller_id: at(shop, "seller_id"), shop_name: at(shop, "shop_name"), shop_code: at(shop, "shop_code") });
      }
    }
  }

  return { signedIn: true, openSellerId: openSellerId(), shops };
}
