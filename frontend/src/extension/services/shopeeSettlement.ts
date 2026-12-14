import type { ConnectRouter } from "@connectrpc/connect";
import { Code, ConnectError } from "@connectrpc/connect";

import { ShopeeSettlementService } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import { extensionTabs } from "../platform";
import type { BackgroundTabs } from "../platform";
import { settlementPageOf, settlementQueryOf } from "../shopee/settlement";
import type { SettlementPage, SettlementQuery } from "../shopee/settlement";
import { WALLET_TRANSACTION_TYPES, readShopeeWalletPage } from "../shopee/settlementReader";
import { WALLET_TITLE_KEYS } from "../shopee/walletLabels";
import {
  NOT_SIGNED_IN,
  SELLER_CENTRE_HOME,
  SELLER_CENTRE_TABS,
  isSellerCentreUrl,
  orderReadLimits,
  readWhereShownElseNewTab,
  untilStopped,
} from "./shopeeOrder";

// ShopeeSettlementService.ExtractSettlementList — one page of Seller Centre's wallet transactions, *Saldo Saya*
// (penyelesaian-lists-shopees-income, docs/technical/frontend/san_warehouse_extension_decision.md; owner: "the
// settlement for extension is form this page https://seller.shopee.co.id/portal/finance/wallet/shopeepay"). It reads
// where ShopUsername reads (services/shopeeOrder.ts `readWhereShownElseNewTab`): in a Seller Centre tab ALREADY OPEN —
// any `https://seller.shopee.co.id/*` page, the active one first — no tab opened, and that tab is never closed; with
// none, in a background tab of `SELLER_CENTRE_HOME` opened and ALWAYS closed — the call needs only the page's cookie. The
// wallet reader (shopee/settlementReader.ts) asks Seller Centre's `get_wallet_transactions`; the mapping is
// shopee/settlement.ts:
//   a day that is not a real YYYY-MM-DD, or a     → invalid_argument, no tab opened or read
//     first day after the last
//   not signed in to Seller Centre                → failed_precondition "not signed in to Seller Centre (…)", as
//                                                   OrderInfo
//   Seller Centre refuses the read (an `error`    → failed_precondition "Seller Centre does not give the wallet
//     other than 0, or not JSON)                    transactions (<error> <error_msg>)"
//   no answer within `orderReadLimits.timeoutMs`  → deadline_exceeded;  the caller cancels → canceled
// The days: the request's, else this month (the page's own default), WIB bounds; every type of the page's "all types";
// 20 a page, Shopee's cursor passed on at the body's top level (`settlementPage.limit`); a direction filtered after. The
// wallet page's own filter, when the request carries it (`begin_time`, `end_time`, `transaction_types` — the side panel
// following that page), is sent as it is. Shopee's own title of a transaction (`txn_title`, a catalogue key) is looked
// up by the reader in the tab's loaded catalogue files unless walletLabels.ts names that key (`WALLET_TITLE_KEYS`); a
// failure there never fails the read.

/** How much of the wallet one call asks Seller Centre for: the wallet page's own 20 a page. */
export const settlementPage = { limit: 20 };

/** The routes, reading through `tabs` — Chrome's in the service worker, a fake in a story. */
export function shopeeSettlementRoutes(tabs: BackgroundTabs = extensionTabs): (router: ConnectRouter) => ConnectRouter {
  return (router) =>
    router.service(ShopeeSettlementService, {
      async extractSettlementList(req, ctx) {
        // Refused before any tab: a malformed day, a first day after the last.
        const query = settlementQueryOf(req);

        // Any Seller Centre page the person has open is read where it is; else Seller Centre's home, opened and closed.
        return await readWhereShownElseNewTab(
          SELLER_CENTRE_TABS,
          SELLER_CENTRE_HOME,
          "the wallet transactions",
          isSellerCentreUrl,
          ctx.signal,
          tabs,
          (tabId, stop) => readWalletIn(tabId, query, stop, tabs),
        );
      },
    });
}

/** Runs the wallet reader in a Seller Centre tab: its answer checked, mapped (shopee/settlement.ts). */
async function readWalletIn(tabId: number, query: SettlementQuery, stop: AbortSignal, tabs: BackgroundTabs): Promise<SettlementPage> {
  const answer = await untilStopped(
    tabs.run(tabId, readShopeeWalletPage, {
      beginTime: query.beginTime,
      endTime: query.endTime,
      // The wallet page's own types when the request gives them (the panel following that page), verbatim.
      types: query.types ?? WALLET_TRANSACTION_TYPES,
      limit: settlementPage.limit,
      ...(query.cursor !== undefined ? { cursor: query.cursor } : {}),
      // Shopee's own title (`txn_title`): a key walletLabels.ts names is not looked up in the tab's catalogue files.
      knownTitleKeys: WALLET_TITLE_KEYS,
      waitMs: orderReadLimits.pageWaitMs,
      everyMs: orderReadLimits.pollMs,
    }),
    stop,
  );

  if (answer === undefined) {
    throw new ConnectError("the Seller Centre page's wallet reader gave no answer", Code.Internal);
  }

  if (!answer.signedIn) {
    throw new ConnectError(`${NOT_SIGNED_IN} (${answer.reason})`, Code.FailedPrecondition);
  }

  if (!answer.given) {
    throw new ConnectError(`Seller Centre does not give the wallet transactions (${answer.code} ${answer.message})`, Code.FailedPrecondition);
  }

  return settlementPageOf(query.flow, answer.transactions, answer.nextCursor, answer.hasMore);
}
