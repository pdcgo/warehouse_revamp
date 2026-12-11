import { Code, ConnectError } from "@connectrpc/connect";
import type { ConnectRouter } from "@connectrpc/connect";

import { TiktokSettlementService } from "../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { TIKTOK_SELLER_HOST } from "../marketplace";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { tiktokDetailIdsOf, tiktokSettlementDetailsOf, tiktokSettlementPageOf, tiktokSettlementQueryOf } from "../tiktok/settlement";
import type { TiktokSettlementPage } from "../tiktok/settlement";
import { readTiktokStatementPage } from "../tiktok/settlementReader";
import type { TiktokStatementFeeLine, TiktokStatementListAsk, TiktokStatementRun } from "../tiktok/settlementReader";
import { NOT_SIGNED_IN, orderReadLimits, readWhereShownElseNewTab, untilStopped } from "./shopeeOrder";
import { TIKTOK_SELLER_TABS, isTiktokSellerUrl } from "./tiktokOrder";

// TIKTOK SHOP'S SETTLEMENT SERVICE, AS THE SERVICE WORKER SERVES IT (the-panel-also-reads-tiktok-shop, step 5 — its 🔄
// *Step 5's probe*): Seller Center's *Transaksi* page, `/finance/transactions`. Served beside ShopeeSettlementService
// (services/served.ts, the ONE list — which also gives it its dev-copy page global,
// `window.tiktokSettlementServiceClient`, with both methods).
//
// TiktokSettlementService.ExtractSettlementList — the tab (Selesai | Untuk Dibayar), the days and a cursor in; one page
// of that tab's rows out, ≤ 20 (HARD RULE 9), with TikTok's total and the next offset while there is more.
// TiktokSettlementService.ExtractSettlementDetail — 1 to 20 row ids in; each row's affiliate commission out (one Seller
// Center call per id, one after another, inside the tab). Only phase 2b's sync calls it.
// Both read as TiktokOrderService's do (`readWhereShownElseNewTab`): in ANY Seller Center tab already open on the
// confirmed host (`TIKTOK_SELLER_TABS`, the active one first) — no tab opened, and that tab is never closed; with none,
// in a background tab of `TIKTOK_TRANSACTIONS_PAGE`, opened and ALWAYS closed. The reader (tiktok/settlementReader.ts)
// checks the session with `get_all_sellers`, then asks the page's own reads; the mapping is tiktok/settlement.ts:
//   a malformed day, a first day after the last, a     → invalid_argument, no tab opened or read
//     cursor that is not an offset; no id, more than
//     20, an empty or non-digit id
//   not signed in to Seller Center                     → failed_precondition "not signed in to Seller Centre (…)", as
//                                                        TiktokOrderService
//   Seller Center refusing the read (a code other      → unavailable "Seller Center does not give <what> (<code>
//     than 0, or not JSON)                               <message>)"
//   no answer within `orderReadLimits.timeoutMs`       → deadline_exceeded;  the caller cancels → canceled

/** Where a TikTok settlement read opens its background tab when no Seller Center page is open: the Transaksi page,
 *  Selesai — the page the probe read signed in. */
export const TIKTOK_TRANSACTIONS_PAGE = `https://${TIKTOK_SELLER_HOST}/finance/transactions?tab=settled_tab&shop_region=ID`;

/** The routes, reading through `tabs` — Chrome's in the service worker, a fake in a story or a test. */
export function tiktokSettlementRoutes(tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(TiktokSettlementService, {
      async extractSettlementList(req, ctx) {
        // Refused before any tab: a malformed day, a first day after the last, a cursor that is not an offset.
        const query = tiktokSettlementQueryOf(req);

        return await readWhereShownElseNewTab(
          TIKTOK_SELLER_TABS,
          TIKTOK_TRANSACTIONS_PAGE,
          "the settlements",
          isTiktokSellerUrl,
          ctx.signal,
          tabs,
          (tabId, stop) => readListIn(tabId, query.ask, stop, tabs),
        );
      },

      async extractSettlementDetail(req, ctx) {
        // Refused before any tab: no id, more than 20, an empty or non-digit one.
        const ids = tiktokDetailIdsOf(req.ids);
        const details = await readWhereShownElseNewTab(
          TIKTOK_SELLER_TABS,
          TIKTOK_TRANSACTIONS_PAGE,
          "the settlement details",
          isTiktokSellerUrl,
          ctx.signal,
          tabs,
          (tabId, stop) => readDetailsIn(tabId, ids, stop, tabs),
        );

        return tiktokSettlementDetailsOf(ids, details);
      },
    });
}

/** Runs the reader in a Seller Center tab — its answer checked: no answer → internal; not signed in →
 *  failed_precondition; Seller Center refusing → unavailable, naming `what` it would not give, with its code and
 *  message. */
async function runIn(tabId: number, ask: TiktokStatementRun["ask"], stop: AbortSignal, tabs: BackgroundTabs, what: string) {
  const answer = await untilStopped(
    tabs.run(tabId, readTiktokStatementPage, { waitMs: orderReadLimits.pageWaitMs, everyMs: orderReadLimits.pollMs, ask }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the Seller Center page's settlement reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  if (!answer.given) {
    throw new ConnectError(`Seller Center does not give ${what} (${answer.code} ${answer.message})`, Code.Unavailable);
  }

  return answer;
}

/** A page of the list, mapped (tiktok/settlement.ts). */
async function readListIn(tabId: number, list: TiktokStatementListAsk, stop: AbortSignal, tabs: BackgroundTabs): Promise<TiktokSettlementPage> {
  const answer = await runIn(tabId, { list }, stop, tabs, "the settlements");

  if (!("records" in answer)) {
    throw new ConnectError("the Seller Center page's settlement reader answered no list", Code.Internal);
  }

  return tiktokSettlementPageOf(list.from, answer.records, answer.total, answer.hasMore);
}

/** Each id's out lines, raw, in the ids' order. */
async function readDetailsIn(
  tabId: number,
  ids: string[],
  stop: AbortSignal,
  tabs: BackgroundTabs,
): Promise<{ id: string; lines: TiktokStatementFeeLine[] }[]> {
  const answer = await runIn(tabId, { detail: { ids } }, stop, tabs, "the settlement details");

  if (!("details" in answer)) {
    throw new ConnectError("the Seller Center page's settlement reader answered no details", Code.Internal);
  }

  return answer.details;
}
