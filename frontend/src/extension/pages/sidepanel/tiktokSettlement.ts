import type { MessageInitShape } from "@bufbuild/protobuf";
import { useQueries, useQuery } from "@tanstack/react-query";

import { listQuery } from "../../../api/queryClient";
import { SettlementStatus } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { ExtractSettlementListRequestSchema, TiktokSettlement } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { useTiktokSettlementClient } from "../../services/serviceWorkerTransport";
import { periodDays } from "../../shopee/settlement";
import type { SettlementPeriod } from "../../shopee/settlement";

// PENYELESAIAN ON A TIKTOK TAB — ITS RULES AND ITS READ (the-panel-also-reads-tiktok-shop, its 🔄 *Step 5's probe*:
// Seller Center's *Transaksi* page). The rules are pure, unit-tested beside them (tiktokSettlement.test.ts); the read is
// Shopee's Penyelesaian read (queries.ts `useSettlementPages`) written for TiktokSettlementService, served by the
// extension's SERVICE WORKER through the one transport seam: one query per page, keyed by the tab, the days and the
// page's cursor; `listQuery` (another tab or period keeps the last rows on screen, dimmed, until its own land); `retry:
// false` (a signed-out Seller Center is not cured by asking again — Coba Lagi asks once more); asked only while
// `enabled` — Penyelesaian picked on a TikTok tab. It reads Seller Center only, so it reads signed out of the warehouse
// too. Keyed apart from Shopee's, so the two lists never share a read.

/** The page's two tabs, as the panel's segments: Selesai (the default — the page's own first tab) and Untuk Dibayar. */
export type TiktokSettlementView = "settled" | "toSettle";

/** The segments in the order they are drawn. */
export const TIKTOK_SETTLEMENT_VIEWS: readonly TiktokSettlementView[] = ["settled", "toSettle"];

/** What one segment + period asks — the first page's request (a later page adds its cursor): the tab and the period's
 *  days, counted on the Jakarta calendar today (Shopee's period rule — shopee/settlement.ts `periodDays`). */
export interface TiktokSettlementAsk {
  status: SettlementStatus.SETTLED | SettlementStatus.TO_SETTLE;
  startDate: string;
  endDate: string;
}

export function tiktokSettlementAskOf(view: TiktokSettlementView, period: SettlementPeriod, now: Date = new Date()): TiktokSettlementAsk {
  return { status: view === "toSettle" ? SettlementStatus.TO_SETTLE : SettlementStatus.SETTLED, ...periodDays(period, now) };
}

/** The request one page of an ask sends ExtractSettlementList, plus a later page's cursor. */
export function tiktokSettlementRequestOf(ask: TiktokSettlementAsk, cursor?: string): MessageInitShape<typeof ExtractSettlementListRequestSchema> {
  const asked = { status: ask.status, startDate: ask.startDate, endDate: ask.endDate };

  return cursor === undefined ? asked : { ...asked, cursor };
}

/** An ask's identity — what its reads and its "Muat Lagi" cursors are keyed by: another tab or period starts over. */
export function tiktokSettlementAskKey(ask: TiktokSettlementAsk): string {
  return `${ask.status}:${ask.startDate}:${ask.endDate}`;
}

/** The day a row is listed by — as the page's own columns and its period filter: an Untuk Dibayar row by its ORDER
 *  (*Tanggal pemesanan*), every other row by its settlement (*Tanggal penyelesaian pembayaran*). Unset → none. */
export function tiktokRowDateOf(row: Pick<TiktokSettlement, "status" | "placedAt" | "settledAt">): bigint | undefined {
  return row.status === SettlementStatus.TO_SETTLE ? row.placedAt : row.settledAt;
}

/** Whether a row's money is TikTok's estimate — an Untuk Dibayar row (*Perkiraan jumlah …*). */
export function isEstimated(row: Pick<TiktokSettlement, "status">): boolean {
  return row.status === SettlementStatus.TO_SETTLE;
}

const tiktokSettlementKey = (ask: TiktokSettlementAsk, cursor: string | undefined) =>
  ["swx", "tiktokSettlement", tiktokSettlementAskKey(ask), cursor ?? ""] as const;

/**
 * THE TRANSAKSI PAGE'S ROWS — `TiktokSettlementService.ExtractSettlementList`, one query per page: the first page (no
 * cursor), then each page "Muat Lagi" asked (`cursors`, each the one the page before answered). Asked only while
 * `enabled`; picking the tab again reads every page again (rule 10).
 */
export function useTiktokSettlementPages(ask: TiktokSettlementAsk, cursors: readonly string[], enabled: boolean) {
  const client = useTiktokSettlementClient();
  const first = useQuery({
    queryKey: tiktokSettlementKey(ask, undefined),
    queryFn: ({ signal }) => client.extractSettlementList(tiktokSettlementRequestOf(ask), { signal }),
    enabled,
    retry: false,
    ...listQuery,
  });
  const later = useQueries({
    queries: cursors.map((cursor) => ({
      queryKey: tiktokSettlementKey(ask, cursor),
      queryFn: ({ signal }: { signal: AbortSignal }) => client.extractSettlementList(tiktokSettlementRequestOf(ask, cursor), { signal }),
      enabled,
      retry: false,
    })),
  });

  return [first, ...later];
}
