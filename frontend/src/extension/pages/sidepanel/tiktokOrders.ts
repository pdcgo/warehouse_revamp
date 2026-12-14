import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { listQuery } from "../../../api/queryClient";
import { useAuth } from "../../../features/auth/AuthContext";
import { useTiktokOrderClient } from "../../services/serviceWorkerTransport";
import { tiktokOrderListPageOf, tiktokPanelPageOf } from "../../tiktok/orders";
import { isTiktokOrderListUrl, isTiktokOrderUrl, tiktokOrderListOf } from "../../tiktok/types";
import type { TiktokPanelPage } from "../../tiktok/types";

// THE TIKTOK SHOP ORDERS THE SIDE PANEL READS (the-panel-also-reads-tiktok-shop, step 2 — #308): Shopee's reads
// (queries.ts `useOrderInfo`, `useOrderList`, `usePanelPage`) written for TiktokOrderService, served by the extension's
// SERVICE WORKER (services/tiktokOrder.ts) through the one transport seam. The same rules: asked only for such a page
// and only while someone is signed in to the warehouse (a signed-out panel shows the login), `retry: false` (not being
// signed in to Seller Center is not cured by asking again — the list's Coba Lagi asks once more), a tab switch drops the
// read (the query's signal cancels it), the list `listQuery` (another tab's read keeps the last rows on screen, dimmed).
// Keyed apart from Shopee's, so a Shopee address and a TikTok one never share a read.

/**
 * THE TIKTOK ORDER ON THE ACTIVE TAB — `TiktokOrderService.OrderInfo`, keyed by the order page's address. Asked only
 * for a Seller Center order page (tiktok/types.ts) and only while `enabled`.
 */
export function useTiktokOrderInfo(url: string | undefined, enabled: boolean) {
  const client = useTiktokOrderClient();

  return useQuery({
    queryKey: ["swx", "tiktokOrderInfo", url],
    queryFn: ({ signal }) => client.orderInfo({ url }, { signal }),
    enabled: enabled && isTiktokOrderUrl(url),
    retry: false,
  });
}

/** The key of the TikTok order list's read for one list page address. */
const tiktokOrderListKey = (url: string | undefined) => ["swx", "tiktokOrderList", url] as const;

/**
 * THE TIKTOK ORDER LIST ON THE ACTIVE TAB — `TiktokOrderService.ExtractOrderList`, keyed by the list page's address, so
 * another tab (`tab=`) or sub-filter is a new read. Asked only for Seller Center's order list page and only while
 * `enabled`.
 */
export function useTiktokOrderList(url: string | undefined, enabled: boolean) {
  const client = useTiktokOrderClient();

  return useQuery({
    queryKey: tiktokOrderListKey(url),
    queryFn: ({ signal }) => client.extractOrderList({ url }, { signal }),
    enabled: enabled && isTiktokOrderListUrl(url),
    retry: false,
    ...listQuery,
  });
}

/** The panel's Coba Lagi on a failed TikTok list: reads the list at `url` once more. */
export function useRereadTiktokOrderList(url: string): () => void {
  const queryClient = useQueryClient();

  return () => void queryClient.refetchQueries({ queryKey: tiktokOrderListKey(url) });
}

/** The Pesanan tab's page for a TikTok Shop tab's address — its order list (ExtractOrderList), else its order page
 *  (OrderInfo), else another page. A failed read is logged; the list says why, the order shows as not read. */
export function useTiktokPanelPage(url: string | undefined): TiktokPanelPage {
  const { identity } = useAuth();
  const info = useTiktokOrderInfo(url, identity !== null);
  const list = useTiktokOrderList(url, identity !== null);

  useEffect(() => {
    if (info.error) {
      console.warn("San Warehouse Extension: TikTok OrderInfo failed — the order page shows as not read", info.error);
    }
  }, [info.error]);

  useEffect(() => {
    if (list.error) {
      console.warn("San Warehouse Extension: TikTok ExtractOrderList failed — the order list says why", list.error);
    }
  }, [list.error]);

  const ask = tiktokOrderListOf(url);

  return ask !== undefined ? tiktokOrderListPageOf(url!, ask.tab, list) : tiktokPanelPageOf(url, info);
}
