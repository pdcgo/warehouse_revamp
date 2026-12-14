import { Code, ConnectError } from "@connectrpc/connect";
import type { ConnectRouter } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { TiktokOrderService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import type { ShopIdentityResponseSchema } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_order_pb";
import { TIKTOK_SELLER_HOST } from "../marketplace";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { readTiktokOrdersPage } from "../tiktok/orderReader";
import type { TiktokMainOrder, TiktokOrdersRun } from "../tiktok/orderReader";
import { tiktokOrderAnswerOf, tiktokOrderListAnswerOf } from "../tiktok/orders";
import { tiktokShopOf } from "../tiktok/shopIdentity";
import { readTiktokShopPage } from "../tiktok/shopReader";
import { tiktokOrderIdFromUrl, tiktokOrderListOf } from "../tiktok/types";
import { NOT_SIGNED_IN, orderReadLimits, readWhereShownElseNewTab, untilStopped } from "./shopeeOrder";

// TIKTOK SHOP'S ORDER SERVICE, AS THE SERVICE WORKER SERVES IT (the-panel-also-reads-tiktok-shop — built in steps).
// Served beside ShopeeOrderService (services/served.ts, the ONE list — which also gives it its dev-copy page global,
// `window.tiktokOrderServiceClient`).
//
// TiktokOrderService.ShopIdentity (step 1, #307) — nothing in; the shop TikTok Shop Seller Center has open in this
// browser out: its id, name and code. It reads as Shopee's ShopUsername does (`readWhereShownElseNewTab`): in a Seller
// Center tab ALREADY OPEN on the confirmed host (`TIKTOK_SELLER_TABS`, the active one first) — no tab opened, and that
// tab is never closed; with none, in a background tab of `TIKTOK_SELLER_HOME`, opened and ALWAYS closed. The reader
// (tiktok/shopReader.ts) asks Seller Center's own `get_all_sellers`; the mapping is tiktok/shopIdentity.ts:
//   not signed in to Seller Center               → failed_precondition "not signed in to Seller Centre (…)" — San
//     (`get_all_sellers` answering a code other     Remote's ErrNotSignedIn convention, as Shopee's
//      than 0 or not JSON; a background tab
//      landing off the host)
//   Seller Center names no open shop (the        → failed_precondition "Seller Center names no open shop (…)"
//     cookie's shop is not in its list; no
//     cookie and several shops)
//   no answer within `orderReadLimits.timeoutMs` → deadline_exceeded;  the caller cancels → canceled
// Only the confirmed host is read: it is the one the manifest grants (marketplace.ts `TIKTOK_SELLER_HOST`).
//
// TiktokOrderService.OrderInfo and ExtractOrderList (step 2, #308) — an order page's address, or the order LIST page's,
// in; that order, or the list page's tab of orders, out. Seller Center's order reads need only the page's cookies (the
// probe: a plain same-origin POST), so ⚠ my spec — both read in ANY Seller Center tab already open on the confirmed
// host (the active one first, ShopIdentity's way) — no tab opened or closed; with none, in a background tab of the
// asked address, opened and ALWAYS closed. The reader (tiktok/orderReader.ts) checks the session with `get_all_sellers`,
// then asks `order/get` (the id in an array) or `order/list` (the address's conditions — tiktok/types.ts — 20 a page,
// the page's own); the mapping is tiktok/orders.ts:
//   not such an address                          → invalid_argument, no tab opened or read
//   not signed in to Seller Center               → failed_precondition, as ShopIdentity
//   Seller Center refuses the order (a code      → not_found "Seller Center does not give order <id> (<code> <message>)"
//     other than 0, or none of its answer is it)
//   Seller Center refuses the list               → unavailable "Seller Center does not list the <tab> orders (…)"
//   no answer within `orderReadLimits.timeoutMs` → deadline_exceeded;  the caller cancels → canceled
// Neither ever asks for the buyer's contact (`buyer_contact_info/get` — TikTok records it, and refused it on the owner's
// order: step 3's probe; Kirim sends the order without the hidden buyer).

/** What a TikTok call not built yet answers — the panel's own words for it, in Indonesian, as the extension's other
 *  worker errors are read by the person at the console. */
export const TIKTOK_NOT_SUPPORTED = "TikTok Shop belum didukung";

/** The error a TikTok route not built yet answers: `unimplemented`, naming the RPC. */
export function tiktokNotSupported(rpc: string): ConnectError {
  return new ConnectError(`${TIKTOK_NOT_SUPPORTED} (${rpc})`, Code.Unimplemented);
}

/** Any page of TikTok Shop's confirmed Seller Center — where ShopIdentity, OrderInfo and ExtractOrderList read when the
 *  person has one open (`BackgroundTabs.find`'s site form). */
export const TIKTOK_SELLER_TABS = `https://${TIKTOK_SELLER_HOST}/*`;

/** Where ShopIdentity opens its background tab when no Seller Center page is open: the order list — the page the probe
 *  saw signed in (its 🔄 *Step 0*). */
export const TIKTOK_SELLER_HOME = `https://${TIKTOK_SELLER_HOST}/order`;

/** How much of a tab ExtractOrderList asks Seller Center for: the list page's own first page (it asks 20). */
export const tiktokOrderListPage = { count: 20 };

/** Whether `url` is a page of the confirmed Seller Center — where a background tab must land to be read (a signed-out
 *  browser may be sent to another host's login). */
export function isTiktokSellerUrl(url: string | undefined): url is string {
  return url !== undefined && url.startsWith(`https://${TIKTOK_SELLER_HOST}/`);
}

/** The routes, reading through `tabs` — Chrome's in the service worker, a fake in a story or a test. */
export function tiktokOrderRoutes(tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(TiktokOrderService, {
      async shopIdentity(_req, ctx) {
        // Any Seller Center page the person has open is read where it is; else the order list, opened and closed.
        return await readWhereShownElseNewTab(
          TIKTOK_SELLER_TABS,
          TIKTOK_SELLER_HOME,
          "the TikTok shop",
          isTiktokSellerUrl,
          ctx.signal,
          tabs,
          (tabId, stop) => readShopIn(tabId, stop, tabs),
        );
      },

      async orderInfo(req, ctx) {
        const orderId = tiktokOrderIdFromUrl(req.url);

        if (orderId === undefined) {
          throw new ConnectError(`not a TikTok Shop Seller Center order page: ${JSON.stringify(req.url)}`, Code.InvalidArgument);
        }

        // Any Seller Center page the person has open is read where it is; else the order's page, opened and closed.
        const read = await readWhereShownElseNewTab(TIKTOK_SELLER_TABS, req.url, "the order", isTiktokSellerUrl, ctx.signal, tabs, (tabId, stop) =>
          readOrdersIn(tabId, { order: orderId }, stop, tabs, `give order ${orderId}`),
        );

        return { order: tiktokOrderAnswerOf(orderId, read.orders) };
      },

      async extractOrderList(req, ctx) {
        const ask = tiktokOrderListOf(req.url);

        if (ask === undefined) {
          throw new ConnectError(`not TikTok Shop Seller Center's order list page: ${JSON.stringify(req.url)}`, Code.InvalidArgument);
        }

        const list = { conditions: ask.conditions, sort: ask.sort, count: tiktokOrderListPage.count };
        const read = await readWhereShownElseNewTab(TIKTOK_SELLER_TABS, req.url, "the order list", isTiktokSellerUrl, ctx.signal, tabs, (tabId, stop) =>
          readOrdersIn(tabId, { list }, stop, tabs, `list the ${ask.tab} orders`),
        );

        return tiktokOrderListAnswerOf(ask.tab, read.total, read.orders);
      },
    });
}

/** Runs the shop reader in a Seller Center tab: its answer checked, mapped (tiktok/shopIdentity.ts). */
async function readShopIn(
  tabId: number,
  stop: AbortSignal,
  tabs: BackgroundTabs,
): Promise<MessageInitShape<typeof ShopIdentityResponseSchema>> {
  const answer = await untilStopped(
    tabs.run(tabId, readTiktokShopPage, { waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the Seller Center page's shop reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  const read = tiktokShopOf(answer);

  if (!read.known) {
    throw new ConnectError(`Seller Center names no open shop (${read.reason})`, Code.FailedPrecondition);
  }

  return { shopId: read.shop.shopId, shopName: read.shop.shopName, shopCode: read.shop.shopCode };
}

/**
 * Runs the orders' reader in a Seller Center tab — one order or the list (`ask`) — its answer checked: no answer →
 * internal; not signed in → failed_precondition; Seller Center refusing the read → not_found for an order, unavailable
 * for the list, naming `what` it would not do, with its code and message. Answers the orders, raw, and the list's count.
 */
async function readOrdersIn(
  tabId: number,
  ask: TiktokOrdersRun["ask"],
  stop: AbortSignal,
  tabs: BackgroundTabs,
  what: string,
): Promise<{ orders: TiktokMainOrder[]; total: unknown }> {
  const answer = await untilStopped(
    tabs.run(tabId, readTiktokOrdersPage, { waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs, ask }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the Seller Center page's order reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  if (!answer.found) {
    throw new ConnectError(`Seller Center does not ${what} (${answer.code} ${answer.message})`, "order" in ask ? Code.NotFound : Code.Unavailable);
  }

  return { orders: answer.orders, total: answer.total };
}
