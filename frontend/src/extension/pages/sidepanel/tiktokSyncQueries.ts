import { useEffect } from "react";
import { useMutation, useQueries, useQueryClient } from "@tanstack/react-query";

import { settlementImporterClient } from "../../../api/clients";
import type { TiktokSettlement } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { useTiktokSettlementClient } from "../../services/serviceWorkerTransport";
import { runTiktokSync, tiktokSyncStateRowsOf } from "./tiktokSync";

// THE TIKTOK PENYELESAIAN'S SYNC CALLS (the-extension-syncs-tiktok-statement-transactions) — Shopee's two
// (queries.ts `useWalletSyncStates` / `useWalletSync`) written for TikTok: the importer's TiktokStatementSyncState and
// TiktokStatementSync through the app's own importer client (`settlementImporterClient` — the web-app transport the
// marks and Jadikan Dikirim use, never the service worker), and each order row's affiliate commission read FIRST through
// the service worker's TiktokSettlementService.ExtractSettlementDetail (the order of things: tiktokSync.ts
// `runTiktokSync`).

/** The prefix of every TikTok sync-state read — what a sync invalidates. Apart from Shopee's: the two never share. */
export const TIKTOK_SYNC_STATE_KEY = ["swx", "tiktokSyncState"] as const;

/**
 * WHERE THE SELESAI ROWS ON SCREEN STAND IN OUR SETTLEMENT — `TiktokStatementSyncState`, ONE CALL PER PAGE of rows
 * (`rowPages` — the first page, then each page "Muat Lagi" read; only Selesai rows are asked about), never one per row,
 * keyed by the team, the shop and the page's ids: another shop, a re-read page with other rows or another period is a
 * new read, while a page already marked is not asked again. Only with a team and a shop. A sync invalidates every one
 * (`useTiktokStatementSync`). The always-fresh default (rule 10): a re-read keeps the marks drawn until it lands. A
 * failed read is logged and marks nothing — no row of that page is offered (the sync area says so, #284's rule).
 */
export function useTiktokSyncStates(teamId: bigint, shopId: bigint, rowPages: readonly (readonly TiktokSettlement[])[]) {
  const states = useQueries({
    queries: rowPages.map((rows) => {
      const asked = tiktokSyncStateRowsOf(rows);

      return {
        queryKey: [...TIKTOK_SYNC_STATE_KEY, teamId.toString(), shopId.toString(), asked.map((row) => row.statementDetailId)],
        queryFn: ({ signal }: { signal: AbortSignal }) => settlementImporterClient.tiktokStatementSyncState({ teamId, shopId, rows: asked }, { signal }),
        enabled: teamId > 0n && shopId > 0n && asked.length > 0,
      };
    }),
  });
  const failed = states.find((state) => state.error)?.error;

  useEffect(() => {
    if (failed) {
      console.warn("San Warehouse Extension: the TikTok sync marks did not read — no row is offered", failed);
    }
  }, [failed]);

  return states;
}

/**
 * THE SYNC — for the rows a person confirmed, into `shopId` for `teamId`: each ORDER row's affiliate commission read
 * first through the service worker (ExtractSettlementDetail, ≤ 20 ids a call), then TiktokStatementSync (≤ 200 rows a
 * call), one call after another (tiktokSync.ts `runTiktokSync`). A commission that cannot be read sends nothing and
 * answers so; otherwise it resolves to the per-row results — a refusal is an answer, never a failed call — and rejects
 * only when the FIRST sync call fails. Once anything was sent (answered or not) every sync-state read is read again
 * (`TIKTOK_SYNC_STATE_KEY`), so a recorded row shows *Sudah di San* and loses its checkbox; a sync that sent nothing
 * leaves the marks as they are.
 */
export function useTiktokStatementSync() {
  const queryClient = useQueryClient();
  const client = useTiktokSettlementClient();

  return useMutation({
    mutationKey: ["swx", "tiktokStatementSync"],
    mutationFn: ({ teamId, shopId, rows }: { teamId: bigint; shopId: bigint; rows: TiktokSettlement[] }) =>
      runTiktokSync(rows, {
        readDetails: async (ids) => (await client.extractSettlementDetail({ ids })).details,
        sync: async (transactions) => (await settlementImporterClient.tiktokStatementSync({ teamId, shopId, transactions })).results,
      }),
    onSettled: (run) => (run?.kind === "commission" ? undefined : queryClient.invalidateQueries({ queryKey: TIKTOK_SYNC_STATE_KEY })),
  });
}
