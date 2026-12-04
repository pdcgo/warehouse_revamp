import type { ShopeeAccount } from "./shopAccount";
import type { ShopeeOrderPageWait } from "./pageReader";

// THE SHOP ACCOUNT'S READER — the function ShopUsername runs INSIDE a Seller Centre tab (services/shopeeOrder.ts,
// through `chrome.scripting.executeScript`). Chrome SERIALISES it into the page: it may use nothing from outside its own
// body — no imports, no closures, no helper of this file or of pageReader.ts; every helper is declared inside it — and
// what it returns crosses back by structured clone (plain values only).
//
// So its sign-in check and its `api()` are the ORDER reader's (pageReader.ts `readShopeeOrderPage`) written out again
// — the same login test, the same `shop_info` session check, the same `SPC_CDS` / `SPC_CDS_VER=2` query. A change to
// one is a change to all three readers: accountReader.test.ts runs this one and the order reader on the same signed-out
// pages, as listReader.test.ts does for the list reader.
//
// The ACCOUNT is Seller Centre's own account reads (*ShopeeOrderService.ShopUsername*,
// docs/technical/frontend/san_warehouse_extension_decision.md — the ones San Remote's `status` uses):
// `GET /api/selleraccount/shop_info/` — the sign-in check itself, and the shop's id and name — then
// `GET /api/selleraccount/user_info/` — the username. It hands back only the fields the mapping reads, RAW
// (shopee/shopAccount.ts checks and maps them outside the page); nothing else of the account (no phone, no portrait).

/**
 * The reader's answer: signed in, with the two account reads as far as the mapping reads them (`user_info` with its
 * code and message — a code other than 0 is the mapping's to judge); or not signed in to Seller Centre, and why.
 */
export type ShopeeAccountPageAnswer = ({ signedIn: true } & ShopeeAccount) | { signedIn: false; reason: string };

/**
 * Reads the shop's account in the Seller Centre tab it runs in — any Seller Centre page. Not signed in — the page is
 * Seller Centre's login (`/account/signin|login`, or the accounts.shopee host), or `shop_info` does not answer `code: 0`
 * (the order reader's check) — answers `signedIn: false` with the reason. Signed in, it asks `user_info` and hands back
 * its code, its message and its `user_name`, with `shop_info`'s `shop_id` and `name` — raw; an answer that is not JSON
 * reads as code -1 with its status and start as the message.
 */
export async function readShopeeAccountPage(run: ShopeeOrderPageWait): Promise<ShopeeAccountPageAnswer> {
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

  // One call of Seller Centre's own JSON API, from the page (its cookies), as San Remote's `api()`: an answer that is
  // not JSON (an HTML error page, a gateway) reads as `{ code: -1, message }`.
  const api = async (path: string): Promise<{ code?: number; message?: string; data?: unknown }> => {
    const query = new URLSearchParams({ SPC_CDS: cds(), SPC_CDS_VER: "2" });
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

  const user = await api("/api/selleraccount/user_info/");

  // A key one level down when its parent is an object, else `undefined` — Seller Centre's answer is not trusted to have
  // the shape.
  const at = (value: unknown, key: string): unknown =>
    value !== null && typeof value === "object" ? (value as Record<string, unknown>)[key] : undefined;

  return {
    signedIn: true,
    user_info: { code: user.code ?? -1, message: user.message ?? "", data: { user_name: at(user.data, "user_name") } },
    shop_info: { data: { shop_id: at(shop.data, "shop_id"), name: at(shop.data, "name") } },
  };
}
