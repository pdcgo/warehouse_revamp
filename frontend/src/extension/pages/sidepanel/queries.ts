import { useEffect } from "react";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";

import { orderClient, orderDraftClient, rpcError, settlementImporterClient } from "../../../api/clients";
import { listQuery } from "../../../api/queryClient";
import { useAuth } from "../../../features/auth/AuthContext";
import { useInvalidateOrderDrafts } from "../../../features/orderDrafts/queries";
import type { ShopeeSettlement } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ShopeeWalletSyncResult } from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { useShopeeOrderClient, useShopeeSettlementClient } from "../../services/serviceWorkerTransport";
import type { DraftPush } from "../../shopee/draftPush";
import { panelPageOf } from "../../shopee/orderInfo";
import { orderListPageOf } from "../../shopee/orderList";
import { isShopeeOrderListUrl, isShopeeOrderUrl, shopeeOrderListTabOf } from "../../shopee/types";
import type { PanelPage } from "../../shopee/types";
import type { BuyerUpdate } from "./buyerEntry";
import { usePushTeam } from "./components/TeamField";
import { markNumbers, marksOf } from "./marks";
import { settlementAskKey, settlementRequestOf } from "./settlement";
import type { SettlementAsk } from "./settlement";
import { runSyncMoves } from "./shipMove";
import type { ShipPick } from "./shipMove";
import { syncBatchesOf, syncStateRowsOf, syncTransactionOf } from "./walletSync";

// THE PUSH — OrderDraftPush, the third-party app's intake (drafts-exist-only-for-the-third-party-app), through the
// app's own order-draft client. The web app has no push hook on purpose (features/orderDrafts/queries.ts: "NO PUSH
// FROM THE APP"): this extension IS that third-party app, so the hook lives here, beside its one screen.
//
// Create-or-update on (team, source, order number): `created` says which. The draft lists' cache is dropped on
// success, so a web-app screen mounted in this page's cache (none today) would re-read — and so are the panel's marks
// (the-panel-marks-what-is-already-in-our-system), so the order card's mark reads Draft once the push lands.
export function usePushOrderDraft() {
  const invalidate = useInvalidateOrderDrafts();
  const queryClient = useQueryClient();
  const landed = () => {
    invalidate();
    void queryClient.invalidateQueries({ queryKey: SYSTEM_MARKS_KEY });
  };

  return useMutation({
    mutationKey: ["orderDraftPush"],
    // THE BUYER FILLED IN BY HAND (the-panel-fills-in-the-buyer-by-hand): what CS typed rides in the push, then is
    // written as a PERSON'S edit on the draft the push answered (OrderDraftUpdate, the human path — each field it sets
    // is marked touched), so a later push leaves it. No typed buyer → the push alone, as before.
    mutationFn: async ({ push, buyer }: { push: DraftPush; buyer?: BuyerUpdate }) => {
      const answer = await orderDraftClient.orderDraftPush(push);
      const draftId = answer.draft?.id ?? 0n;

      if (buyer !== undefined && draftId > 0n) {
        try {
          await orderDraftClient.orderDraftUpdate({ teamId: push.teamId ?? 0n, draftId, ...buyer });
        } catch (err) {
          throw new BuyerNotSavedError(err);
        }
      }

      return answer;
    },
    onSuccess: landed,
    // The push landed even when the buyer's write after it did not: the marks read again (the card turns Draf).
    onError: (err) => {
      if (err instanceof BuyerNotSavedError) landed();
    },
  });
}

/** The draft was pushed, but the typed buyer's write after it failed — `cause` is that write's error. The typed values
 *  stay kept in the panel, so the next push (Perbarui Draf) sends and writes them again. */
export class BuyerNotSavedError extends Error {
  constructor(cause: unknown) {
    super("the draft was pushed, but the typed buyer was not written to it", { cause });
    this.name = "BuyerNotSavedError";
  }
}

/** The prefix of every marks read — what a push invalidates. */
export const SYSTEM_MARKS_KEY = ["swx", "systemMarks"] as const;

/** Reads every mark again — after the order card's Edit Resi saved (the-panel-uploads-the-label-file: "the marks re-read
 *  after"), as a push and Sinkronkan status do. */
export function useRereadMarks(): () => void {
  const queryClient = useQueryClient();

  return () => void queryClient.invalidateQueries({ queryKey: SYSTEM_MARKS_KEY });
}

/**
 * SINKRONKAN STATUS FROM THE PANEL (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One Sinkronkan status for
 * Dikirim AND Selesai*) — the web app's own move, `OrderService.OrderStatusChange`, for the orders the panel offers it
 * on (shipMove.ts `syncMovesOf`): ONE call per target — Dikirim (`ORDER_STATUS_SHIPPED`) first, then Selesai
 * (`ORDER_STATUS_COMPLETED`), the second only for orders whose first moved (shipMove.ts `runSyncMoves`) — each up to
 * 200 (the list shows at most 40), as `teamId` — the panel's team, the one its marks read for. Through the app's own
 * order client, the web-app transport Kirim's OrderDraftPush uses; no backend change.
 *
 * It resolves to the outcome per order — a refusal is an answer, never a failed call (as the web app's
 * `useOrderStatusChange`); a call that fails refuses its orders with the app's words for the failure (`rpcError`), and
 * only when NO call got an answer is the answer `failed`. Once it settles the marks are read again (`SYSTEM_MARKS_KEY`),
 * so a moved order's row and card show its new status and lose the offer; the promise waits for that read.
 */
export function useSyncStatus() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["swx", "syncStatus"],
    mutationFn: ({ teamId, picks }: { teamId: bigint; picks: ShipPick[] }) =>
      runSyncMoves(picks, async (to, orderIds) => (await orderClient.orderStatusChange({ teamId, orderIds, to })).results, rpcError),
    onSettled: () => queryClient.invalidateQueries({ queryKey: SYSTEM_MARKS_KEY }),
  });
}

/** At most this many numbers a read: OrderDraftByExternalRefs' cap (50 refs). A Shopee list page shows 40 and the card
 *  one, so the cap never bites; it keeps a longer list from turning the whole read into a validation error. */
const MARK_NUMBERS_CAP = 50;

/**
 * WHERE THE SHOPEE ORDERS ON SCREEN STAND IN OUR SYSTEM (the-panel-marks-what-is-already-in-our-system) — the order
 * list's rows, or the one order card: for each Shopee order number, the team's order carrying it (its status), else the
 * team's draft, else nothing (marks.ts `marksOf`). The panel's current team, the one Kirim sends to (`usePushTeam`).
 *
 * TWO EXISTING READS, at once, through the app's own clients (the web-app transport Kirim's OrderDraftPush uses):
 * `OrderService.OrderByExternalRefs`, team-wide already, and `OrderDraftService.OrderDraftByExternalRefs` asked with NO
 * shop (0 = every shop of the team). Keyed by the team and the SORTED numbers, so the same rows in another order are one
 * read. Only while someone is signed in and the team is one they may push in (both reads' roles are the push's); no
 * numbers, no read. The always-fresh default (rule 10): a re-mount re-reads; while it reads the screen draws no mark
 * (no `listQuery` — another tab's rows are another set of numbers). A push invalidates it (`usePushOrderDraft`).
 */
export function useSystemMarks(orderSns: readonly string[]) {
  const { identity } = useAuth();
  const teamId = usePushTeam();
  const numbers = markNumbers(orderSns).slice(0, MARK_NUMBERS_CAP);

  const marks = useQuery({
    queryKey: [...SYSTEM_MARKS_KEY, teamId.toString(), numbers],
    queryFn: async ({ signal }) => {
      const [orders, drafts] = await Promise.all([
        orderClient.orderByExternalRefs({ teamId, filter: { refs: numbers } }, { signal }),
        orderDraftClient.orderDraftByExternalRefs({ teamId, filter: { shopId: 0n, refs: numbers } }, { signal }),
      ]);

      return marksOf(numbers, orders, drafts);
    },
    enabled: identity !== null && teamId > 0n && numbers.length > 0,
  });

  useEffect(() => {
    if (marks.error) {
      console.warn("San Warehouse Extension: the marks did not read — the orders show no mark", marks.error);
    }
  }, [marks.error]);

  return marks;
}

/**
 * THE ORDER ON THE ACTIVE TAB — `ShopeeOrderService.OrderInfo`, served by the extension's SERVICE WORKER
 * (its-parts-talk-through-connectrpc-service-worker), keyed by the tab's address. Asked only for a Seller Centre order
 * page, and ⚠ my spec: only while someone is signed in — the worker reads the order by opening it in a background tab,
 * and a signed-out panel shows the login, not the order. `retry: false`, not the app's one retry: every try opens a tab,
 * and an answer like `unauthenticated` (Seller Centre's login) is not cured by asking again. A tab switch drops the
 * read: the query's signal cancels the call, and the worker closes its tab.
 */
export function useOrderInfo(url: string | undefined, enabled: boolean) {
  const client = useShopeeOrderClient();

  return useQuery({
    queryKey: ["swx", "shopeeOrderInfo", url],
    queryFn: ({ signal }) => client.orderInfo({ url }, { signal }),
    enabled: enabled && isShopeeOrderUrl(url),
    retry: false,
  });
}

/** The key of the order list's read for one list page address. */
const orderListKey = (url: string | undefined) => ["swx", "shopeeOrderList", url] as const;

/**
 * THE ORDER LIST ON THE ACTIVE TAB — `ShopeeOrderService.ExtractOrderList` (the-panel-lists-the-shopee-order-list), keyed
 * by the tab's address, so a `?type=` switch is a new read. Asked only for Seller Centre's order list page and only while
 * someone is signed in, as OrderInfo. `retry: false`, as OrderInfo: Seller Centre refusing, or a signed-out browser, is
 * not cured by asking again — the panel's Try Again asks once more. `listQuery` (rule 10): another tab's read keeps the
 * last tab's rows on screen, dimmed, until it lands.
 */
export function useOrderList(url: string | undefined, enabled: boolean) {
  const client = useShopeeOrderClient();

  return useQuery({
    queryKey: orderListKey(url),
    queryFn: ({ signal }) => client.extractOrderList({ url }, { signal }),
    enabled: enabled && isShopeeOrderListUrl(url),
    retry: false,
    ...listQuery,
  });
}

/** The panel's Try Again on a failed list: reads the list at `url` once more. */
export function useRereadOrderList(url: string): () => void {
  const queryClient = useQueryClient();

  return () => void queryClient.refetchQueries({ queryKey: orderListKey(url) });
}

/** The key of one page of the Penyelesaian tab's transactions: the ask (the direction and the days — or the wallet
 *  page's filter and which of its requests, settlement.ts `settlementAskKey`) and the page's cursor ("" = the first). */
const settlementKey = (ask: SettlementAsk, cursor: string | undefined) => ["swx", "shopeeSettlement", settlementAskKey(ask), cursor ?? ""] as const;

/**
 * THE PENYELESAIAN TAB'S TRANSACTIONS — `ShopeeSettlementService.ExtractSettlementList` (penyelesaian-lists-shopees-income:
 * Seller Centre's wallet), served by the extension's service worker: ONE QUERY PER PAGE, keyed by the direction, the days
 * and the page's cursor —
 * the first page (no cursor), then each page "Muat lagi" asked (`cursors`, each the one the page before answered).
 * Asked only while `enabled` — the tab is the one picked: it reads when opened, never on the panel's open — so picking it
 * again reads every page again (rule 10: always fresh, each page's rows kept on screen while it reads). The first page is
 * `listQuery`: another direction or period keeps the last list's rows on screen, dimmed, until its own first page lands
 * (a later page starts over with each). `retry: false`, as the order reads: Seller Centre refusing, or a signed-out
 * browser, is not cured by asking again — Coba Lagi asks once more.
 */
export function useSettlementPages(ask: SettlementAsk, cursors: readonly string[], enabled: boolean) {
  const client = useShopeeSettlementClient();
  const first = useQuery({
    queryKey: settlementKey(ask, undefined),
    queryFn: ({ signal }) => client.extractSettlementList(settlementRequestOf(ask), { signal }),
    enabled,
    retry: false,
    ...listQuery,
  });
  const later = useQueries({
    queries: cursors.map((cursor) => ({
      queryKey: settlementKey(ask, cursor),
      queryFn: ({ signal }: { signal: AbortSignal }) => client.extractSettlementList(settlementRequestOf(ask, cursor), { signal }),
      enabled,
      retry: false,
    })),
  });

  return [first, ...later];
}

/** The prefix of every sync-state read — what a sync invalidates. */
export const WALLET_SYNC_STATE_KEY = ["swx", "walletSyncState"] as const;

/**
 * WHERE THE WALLET ROWS ON SCREEN STAND IN OUR SETTLEMENT (the-extension-syncs-shopee-wallet-transactions, *what the
 * panel reads*) — `SettlementImporterService.ShopeeWalletSyncState`, through the app's own importer client (the web-app
 * transport the marks and Jadikan Dikirim use, never the service worker): ONE CALL PER PAGE of rows (`rowPages` — the
 * first page, then each page "Muat Lagi" read), never one per row, keyed by the team, the shop and the page's ids, so
 * another shop, a re-read page with other rows or another filter is a new read while a page already marked is not asked
 * again. Only with a team and a shop. A sync invalidates every one (`useWalletSync`). The always-fresh default (rule 10):
 * a re-read keeps the marks drawn until it lands. A failed read is logged and marks nothing — no row is then offered.
 */
export function useWalletSyncStates(teamId: bigint, shopId: bigint, rowPages: readonly (readonly ShopeeSettlement[])[]) {
  const states = useQueries({
    queries: rowPages.map((rows) => {
      const asked = syncStateRowsOf(rows);

      return {
        queryKey: [...WALLET_SYNC_STATE_KEY, teamId.toString(), shopId.toString(), asked.map((row) => row.transactionId)],
        queryFn: ({ signal }: { signal: AbortSignal }) => settlementImporterClient.shopeeWalletSyncState({ teamId, shopId, rows: asked }, { signal }),
        enabled: teamId > 0n && shopId > 0n && asked.length > 0,
      };
    }),
  });
  const failed = states.find((state) => state.error)?.error;

  useEffect(() => {
    if (failed) {
      console.warn("San Warehouse Extension: the sync marks did not read — no row is offered", failed);
    }
  }, [failed]);

  return states;
}

/** What a sync answered: each row's result from the calls that answered — and, when a LATER call failed after an earlier
 *  one answered, the rows it never sent and why. */
export interface WalletSyncAnswer {
  results: ShopeeWalletSyncResult[];
  unsent: ShopeeSettlement[];
  error?: unknown;
}

/**
 * THE SYNC (the-extension-syncs-shopee-wallet-transactions; owner: "sync is manual per item or per selected") —
 * `SettlementImporterService.ShopeeWalletSync` for the rows a person confirmed, into `shopId` for `teamId`, through the
 * app's own importer client: at most `walletSyncLimits.batch` (200, the request's cap) a call, one call after another in
 * the rows' order (walletSync.ts `syncBatchesOf`). It resolves to the per-row results — a refusal is an answer, never a
 * failed call — and rejects only when the FIRST call fails (nothing sent). Once it settles either way every sync-state
 * read is read again (`WALLET_SYNC_STATE_KEY`), so a recorded row shows *Sudah di San* and loses its checkbox.
 */
export function useWalletSync() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: ["swx", "walletSync"],
    mutationFn: async ({ teamId, shopId, rows }: { teamId: bigint; shopId: bigint; rows: ShopeeSettlement[] }): Promise<WalletSyncAnswer> => {
      const results: ShopeeWalletSyncResult[] = [];
      const batches = syncBatchesOf(rows);

      for (const [i, batch] of batches.entries()) {
        try {
          const answer = await settlementImporterClient.shopeeWalletSync({ teamId, shopId, transactions: batch.map(syncTransactionOf) });
          results.push(...answer.results);
        } catch (error) {
          if (i === 0) {
            throw error;
          }

          return { results, unsent: batches.slice(i).flat(), error };
        }
      }

      return { results, unsent: [] };
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: WALLET_SYNC_STATE_KEY }),
  });
}

/** The side panel's page for the active tab's address — for Seller Centre's order list, ExtractOrderList's read of it
 *  (shopee/orderList.ts `orderListPageOf`); else OrderInfo's answer mapped onto the panel's states (shopee/orderInfo.ts).
 *  A failed OrderInfo shows the page as not read; a failed list says why. Both are logged. */
export function usePanelPage(url: string | undefined): PanelPage {
  const { identity } = useAuth();
  const info = useOrderInfo(url, identity !== null);
  const list = useOrderList(url, identity !== null);

  useEffect(() => {
    if (info.error) {
      console.warn("San Warehouse Extension: OrderInfo failed — the order page shows as not read", info.error);
    }
  }, [info.error]);

  useEffect(() => {
    if (list.error) {
      console.warn("San Warehouse Extension: ExtractOrderList failed — the order list says why", list.error);
    }
  }, [list.error]);

  const listTab = shopeeOrderListTabOf(url);

  return listTab !== undefined ? orderListPageOf(url!, listTab.tab, list) : panelPageOf(url, info.data);
}
