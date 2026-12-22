import { Code, ConnectError } from "@connectrpc/connect";
import type { ConnectRouter } from "@connectrpc/connect";
import type { MessageInitShape } from "@bufbuild/protobuf";

import { ShopeeOrderService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import type {
  ExtractOrderListResponseSchema,
  ShopUsernameResponseSchema,
  ShopeeOrderSchema,
} from "../../gen/san_warehouse_extension/shopee/v1/shopee_order_pb";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { readShopeeAccountPage } from "../shopee/accountReader";
import { readOfGetOneOrder } from "../shopee/getOneOrder";
import { trackingOfGetPackage } from "../shopee/getPackage";
import { incomeOf } from "../shopee/incomeBreakdown";
import { readShopeeOrderListPage } from "../shopee/listReader";
import { orderListOf } from "../shopee/orderList";
import { readShopeeOrderPage } from "../shopee/pageReader";
import { shopUsernameOf } from "../shopee/shopAccount";
import { isShopeeOrderListUrl, isShopeeOrderUrl, shopeeOrderIdFromUrl, shopeeOrderListTabOf } from "../shopee/types";
import type { ShopeeOrderListRead, ShopeeOrderRead } from "../shopee/types";

// THE SERVICES THE EXTENSION'S SERVICE WORKER SERVES — `routes` for `serveServiceWorker` (entries/background/main.ts),
// and the SAME routes under `createRouterTransport` in the unit tests and the stories
// (its-parts-talk-through-connectrpc-service-worker, docs/technical/frontend/san_warehouse_extension_decision.md).
//
// ShopeeOrderService.OrderInfo — a Seller Centre order page's URL in, the order out. It reads the order by OPENING THE
// URL IN A NEW TAB of the browser it runs in (the person's own, signed in to Seller Centre), running the page reader
// there (shopee/pageReader.ts — Seller Centre's own JSON endpoints, the way the owner's San Remote reads it: its
// `get_one_order`, mapped by shopee/getOneOrder.ts — then its `get_package`, the parcel's tracking, mapped by
// shopee/getPackage.ts) and CLOSING the tab (owner: "open new tab and get the data and close it"):
//   not an order page URL                        → invalid_argument, no tab opened
//   not signed in to Seller Centre               → failed_precondition "not signed in to Seller Centre (…)" — San
//     (the tab lands off /portal/sale/order/, or    Remote's ErrNotSignedIn convention
//      the reader finds the login / no session)
//   Seller Centre refuses the order (get_one_order → not_found with Seller Centre's code and message (⚠ my spec)
//     answers a code other than 0, or not JSON)
//   no answer within `orderReadLimits.timeoutMs` → deadline_exceeded
//   the caller cancels                           → canceled (the call's own deadline: its code)
//   get_package fails (a code other than 0, not  → the order all the same, with no tracking (⚠ my spec: the order
//     JSON, the call throwing)                     matters more than its resi)
//   get_order_income_components fails, or its    → the order all the same, with no `income` — the draft push then goes
//     answer does not pass the guard               without a breakdown, as before (an-order-carries-its-marketplace-
//     (shopee/incomeBreakdown.ts)                  deductions, owner A 2026-12-22)
// and on EVERY path — answer, failure, timeout, cancel — the tab is closed. One tab per call.
//
// ShopeeOrderService.ExtractOrderList — Seller Centre's order LIST page's URL in (any `?type=`), the tab's first page
// of orders out (the-panel-lists-the-shopee-order-list). It reads in a tab ALREADY SHOWING that URL (the same address,
// its hash aside; the active one first) — no tab opened, and that tab is never closed; with none, in a background tab
// opened and closed exactly as OrderInfo's (`readInNewTab`, the same limit and cancel). The list reader
// (shopee/listReader.ts) asks Seller Centre's `search_order_list_index` and `get_order_list_card_list`; the mapping is
// shopee/orderList.ts:
//   not the list page's URL (an order page too)  → invalid_argument, no tab opened or read
//   not signed in to Seller Centre               → failed_precondition, as OrderInfo
//   Seller Centre refuses a list read (a code     → unavailable naming the read — "does not list the <tab> orders" (the
//     other than 0, or not JSON)                    ids) or "does not give the cards of the <tab> orders" — with
//                                                   Seller Centre's code and message (⚠ my spec)
//   no answer within `orderReadLimits.timeoutMs` → deadline_exceeded;  the caller cancels → canceled
//
// ShopeeOrderService.ShopUsername — nothing in; the Shopee username of the shop signed in to Seller Centre out, with
// the shop's id and name (*ShopeeOrderService.ShopUsername*). It reads in a Seller Centre tab ALREADY OPEN — any
// `https://seller.shopee.co.id/*` page (`SELLER_CENTRE_TABS`), the active one first — no tab opened, and that tab is
// never closed; with none, in a background tab of `SELLER_CENTRE_HOME` opened and closed as OrderInfo's — the same
// helper as ExtractOrderList (`readWhereShownElseNewTab`). The account reader (shopee/accountReader.ts) asks Seller
// Centre's `shop_info` (its sign-in check: the shop's id and name) and `user_info` (the username); the mapping is
// shopee/shopAccount.ts:
//   not signed in to Seller Centre               → failed_precondition "not signed in to Seller Centre (…)", as
//     (the login, no session — and `user_info`     OrderInfo — with Shopee's code and message when `user_info`
//      refusing, or naming no user)                refused, "Seller Centre names no user" when it named none
//   no answer within `orderReadLimits.timeoutMs` → deadline_exceeded;  the caller cancels → canceled

/** How long one order read may take, open to close; how long the reader waits for the page and how often it looks — a
 *  mutable object so a test can shorten it (and restore it). ExtractOrderList reads under the same limits. */
export const orderReadLimits = { timeoutMs: 30_000, pageWaitMs: 10_000, pollMs: 250 };

/** How much of a tab ExtractOrderList asks Seller Centre for: the list page's own first page (40 ids), and the cards
 *  `cardBatch` ids a call, one call after another. ⚠ 5 is Seller Centre's own limit: `get_order_list_card_list` answers
 *  code 120410353 "Number of export orders is too big." for 6 ids or more (1 and 5 answered code 0, 6, 10 and 20 did not
 *  — tried in the owner's signed-in list page), so a 40-id page takes 8 calls. */
export const orderListPage = { pageSize: 40, cardBatch: 5 };

/** San Remote's ErrNotSignedIn, as this service says it. */
export const NOT_SIGNED_IN = "not signed in to Seller Centre";

/** Any Seller Centre page — where ShopUsername reads when the person has one open (`BackgroundTabs.find`'s site form). */
export const SELLER_CENTRE_TABS = "https://seller.shopee.co.id/*";

/** Where ShopUsername opens its background tab when no Seller Centre page is open: Seller Centre's home. */
export const SELLER_CENTRE_HOME = "https://seller.shopee.co.id/";

/** A Seller Centre page — where a tab opened on `SELLER_CENTRE_HOME` must land to be read (its login too: there the
 *  reader answers not signed in). */
export function isSellerCentreUrl(url: string | undefined): url is string {
  return url !== undefined && url.startsWith(SELLER_CENTRE_HOME);
}

/** The routes, reading through `tabs` — Chrome's in the service worker, a fake in a story. */
export function shopeeOrderRoutes(tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(ShopeeOrderService, {
      async orderInfo(req, ctx) {
        const orderId = shopeeOrderIdFromUrl(req.url);

        if (orderId === undefined) {
          throw new ConnectError(`not a Shopee Seller Centre order page: ${JSON.stringify(req.url)}`, Code.InvalidArgument);
        }

        const read = await readInNewTab(req.url, "the order", isShopeeOrderUrl, ctx.signal, tabs, (tabId, stop) =>
          readOrderIn(tabId, orderId, stop, tabs),
        );

        return { order: orderOf(orderId, read) };
      },

      async extractOrderList(req, ctx) {
        const list = shopeeOrderListTabOf(req.url);

        if (list === undefined) {
          throw new ConnectError(`not Shopee Seller Centre's order list page: ${JSON.stringify(req.url)}`, Code.InvalidArgument);
        }

        const readIn = async (tabId: number, stop: AbortSignal) => {
          const answer = await untilStopped(
            tabs.run(tabId, readShopeeOrderListPage, {
              listTab: list.code,
              toShip: list.tab === "toship",
              pageSize: orderListPage.pageSize,
              batch: orderListPage.cardBatch,
              waitMs: orderReadLimits.pageWaitMs,
              everyMs: orderReadLimits.pollMs,
            }),
            stop,
          );

          if (answer === undefined) {
            throw new ConnectError("the order list page's reader gave no answer", Code.Internal);
          }

          if (!answer.signedIn) {
            throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
          }

          if (!answer.listed) {
            const what = answer.call === "cards" ? `give the cards of the ${list.tab} orders` : `list the ${list.tab} orders`;

            throw new ConnectError(`Seller Centre does not ${what} (${answer.code} ${answer.message})`, Code.Unavailable);
          }

          return orderListOf(list.tab, answer.total, answer.cards);
        };

        // A tab already on that page is read where it is — never opened, never closed; else OrderInfo's own way.
        const read = await readWhereShownElseNewTab(req.url, req.url, "the order list", isShopeeOrderListUrl, ctx.signal, tabs, readIn);

        return orderListAnswerOf(read);
      },

      async shopUsername(_req, ctx) {
        // Any Seller Centre page the person has open is read where it is; else Seller Centre's home, opened and closed.
        return await readWhereShownElseNewTab(
          SELLER_CENTRE_TABS,
          SELLER_CENTRE_HOME,
          "the shop's account",
          isSellerCentreUrl,
          ctx.signal,
          tabs,
          (tabId, stop) => readAccountIn(tabId, stop, tabs),
        );
      },
    });
}

/** Runs `read` in the order page's tab: the order reader, its answer checked, mapped. */
async function readOrderIn(tabId: number, orderId: string, stop: AbortSignal, tabs: BackgroundTabs): Promise<ShopeeOrderRead> {
  const answer = await untilStopped(
    tabs.run(tabId, readShopeeOrderPage, { orderId, waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the order page's reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  if (!answer.found) {
    throw new ConnectError(`Seller Centre does not give order ${orderId} (${answer.code} ${answer.message})`, Code.NotFound);
  }

  // The order, its parcels' tracking — none when get_package failed or the order has not shipped yet — and its income
  // breakdown, only when Shopee's answer passes the guard (shopee/incomeBreakdown.ts; none → the push goes without).
  return { ...readOfGetOneOrder(answer.order), tracking: trackingOfGetPackage(answer.packages), income: incomeOf(answer.income) };
}

/** Runs the account reader in a Seller Centre tab: its answer checked, mapped (shopee/shopAccount.ts) — no session, a
 *  refused `user_info` or no username → failed_precondition, not signed in. */
async function readAccountIn(
  tabId: number,
  stop: AbortSignal,
  tabs: BackgroundTabs,
): Promise<MessageInitShape<typeof ShopUsernameResponseSchema>> {
  const answer = await untilStopped(
    tabs.run(tabId, readShopeeAccountPage, { waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the Seller Centre page's account reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  const read = shopUsernameOf(answer);

  if (!read.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${read.reason})`, Code.FailedPrecondition);
  }

  return { username: read.username, shopId: read.shopId, shopName: read.shopName };
}

/**
 * Reads where the person already has `find` open — an address, or a whole site as `https://<host>/*`
 * (`BackgroundTabs.find`, the active tab first): `read` runs in that tab under `withinLimit`, and the tab is never
 * opened or closed. With none, `readInNewTab(open, …)` — a background tab opened, read and ALWAYS closed.
 * ExtractOrderList and ShopUsername read this way, and ShopeeSettlementService's ExtractSettlementList
 * (services/shopeeSettlement.ts).
 */
export async function readWhereShownElseNewTab<T>(
  find: string,
  open: string,
  what: string,
  landedOn: (landed: string | undefined) => boolean,
  callSignal: AbortSignal,
  tabs: BackgroundTabs,
  read: (tabId: number, stop: AbortSignal) => Promise<T>,
): Promise<T> {
  const showing = await tabs.find(find);

  return showing !== undefined
    ? await withinLimit(what, callSignal, (stop) => read(showing, stop))
    : await readInNewTab(open, what, landedOn, callSignal, tabs, read);
}

/**
 * Runs `work` under one read's limits: `work`'s signal aborts after `orderReadLimits.timeoutMs` (deadline_exceeded,
 * "Seller Centre did not show <what> within … s") or when the caller cancels (its reason, else canceled).
 */
async function withinLimit<T>(what: string, callSignal: AbortSignal, work: (stop: AbortSignal) => Promise<T>): Promise<T> {
  const stop = new AbortController();
  const timer = setTimeout(
    () => stop.abort(new ConnectError(`Seller Centre did not show ${what} within ${orderReadLimits.timeoutMs / 1000} s`, Code.DeadlineExceeded)),
    orderReadLimits.timeoutMs,
  );
  const onCancel = () =>
    stop.abort(callSignal.reason instanceof ConnectError ? callSignal.reason : new ConnectError(`${what} read was cancelled`, Code.Canceled));

  if (callSignal.aborted) {
    onCancel();
  } else {
    callSignal.addEventListener("abort", onCancel);
  }

  try {
    return await work(stop.signal);
  } finally {
    clearTimeout(timer);
    callSignal.removeEventListener("abort", onCancel);
  }
}

/**
 * Opens `url` in a background tab, waits for it, and — when the address it landed on is still such a page (`landedOn`;
 * Seller Centre sends a signed-out browser to its login) — runs `read` in it; ALWAYS closes the tab. Under
 * `withinLimit`.
 */
function readInNewTab<T>(
  url: string,
  what: string,
  landedOn: (landed: string | undefined) => boolean,
  callSignal: AbortSignal,
  tabs: BackgroundTabs,
  read: (tabId: number, stop: AbortSignal) => Promise<T>,
): Promise<T> {
  return withinLimit(what, callSignal, async (stop) => {
    const opening = tabs.open(url);
    let tabId: number | undefined;

    try {
      tabId = await untilStopped(opening, stop);
      const landed = await untilStopped(tabs.loaded(tabId, stop), stop);

      // Seller Centre sends a signed-out browser to its login page: the page is not there to read.
      if (!landedOn(landed)) {
        throw new ConnectError(`${NOT_SIGNED_IN} (the tab is at ${landed ?? "a page the extension may not read"})`, Code.FailedPrecondition);
      }

      return await read(tabId, stop);
    } finally {
      if (tabId !== undefined) {
        await tabs.close(tabId);
      } else {
        // Stopped while Chrome was still opening it: close it the moment it exists.
        void opening.then(
          (id) => tabs.close(id),
          () => undefined,
        );
      }
    }
  });
}

/** `work`, or `signal`'s reason the moment it aborts — whichever comes first. */
export function untilStopped<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);

      return;
    }

    const onAbort = () => reject(signal.reason);
    signal.addEventListener("abort", onAbort);
    work.then(
      (value) => {
        signal.removeEventListener("abort", onAbort);
        resolve(value);
      },
      (err: unknown) => {
        signal.removeEventListener("abort", onAbort);
        reject(err);
      },
    );
  });
}

/** The answer's order: the URL's id, and the order as read — the dates as int64 (the tracking lines' too), a field
 *  Shopee did not show (or masked) left unset. */
export function orderOf(orderId: string, read: ShopeeOrderRead): MessageInitShape<typeof ShopeeOrderSchema> {
  return {
    orderId,
    orderSn: read.orderSn,
    buyerUsername: read.buyerUsername,
    customerName: read.customerName,
    customerPhone: read.customerPhone,
    address: read.address,
    lines: read.lines,
    platformTotal: read.platformTotal,
    orderedAt: read.orderedAt !== undefined ? BigInt(Math.trunc(read.orderedAt)) : undefined,
    shipBy: read.shipBy !== undefined ? BigInt(Math.trunc(read.shipBy)) : undefined,
    courier: read.courier,
    tracking: (read.tracking ?? []).map((parcel) => ({
      number: parcel.number,
      latest: parcel.latest,
      latestAt: parcel.latestAt !== undefined ? BigInt(Math.trunc(parcel.latestAt)) : undefined,
    })),
    status: read.status,
    income:
      read.income === undefined
        ? undefined
        : {
            subTotal: read.income.subTotal,
            deductions: read.income.deductions.map((line) => ({ name: line.name, code: line.code, amount: line.amount })),
            total: read.income.total,
          },
  };
}

/** ExtractOrderList's answer: the tab, Shopee's count, and the orders as read — what Shopee did not show left unset. */
export function orderListAnswerOf(read: ShopeeOrderListRead): MessageInitShape<typeof ExtractOrderListResponseSchema> {
  return {
    tab: read.tab,
    total: read.total,
    orders: read.orders.map((order) => ({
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
