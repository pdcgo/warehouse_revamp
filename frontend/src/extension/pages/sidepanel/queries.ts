import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { orderClient, orderDraftClient } from "../../../api/clients";
import { listQuery } from "../../../api/queryClient";
import { useAuth } from "../../../features/auth/AuthContext";
import { useInvalidateOrderDrafts } from "../../../features/orderDrafts/queries";
import { useShopeeOrderClient } from "../../services/serviceWorkerTransport";
import type { DraftPush } from "../../shopee/draftPush";
import { panelPageOf } from "../../shopee/orderInfo";
import { orderListPageOf } from "../../shopee/orderList";
import { isShopeeOrderListUrl, isShopeeOrderUrl, shopeeOrderListTabOf } from "../../shopee/types";
import type { PanelPage } from "../../shopee/types";
import { usePushTeam } from "./components/TeamField";
import { markNumbers, marksOf } from "./marks";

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

  return useMutation({
    mutationKey: ["orderDraftPush"],
    mutationFn: (push: DraftPush) => orderDraftClient.orderDraftPush(push),
    onSuccess: () => {
      invalidate();
      void queryClient.invalidateQueries({ queryKey: SYSTEM_MARKS_KEY });
    },
  });
}

/** The prefix of every marks read — what a push invalidates. */
export const SYSTEM_MARKS_KEY = ["swx", "systemMarks"] as const;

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
