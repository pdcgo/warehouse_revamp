import type { MessageInitShape } from "@bufbuild/protobuf";

import { SettlementStatus } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { TiktokSettlement, TiktokSettlementDetail } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import { TiktokStatementSyncOutcome, TiktokStatementSyncState } from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import type {
  TiktokStatementSyncResult,
  TiktokStatementSyncStateResponse,
  TiktokStatementSyncStateRowSchema,
  TiktokStatementTransactionSchema,
} from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { TRADE_TYPE_ORDER, adjustmentWordsOf } from "../../tiktok/settlementLabels";
import { syncBatchesOf } from "./walletSync";
import type { SyncMark, SyncOutcome, SyncRefusal } from "./walletSync";

// THE TIKTOK PENYELESAIAN'S SYNC RULES (the-extension-syncs-tiktok-statement-transactions, docs/business/settlement/
// settlement_importer_decision.md — "exactly as Shopee's wallet transactions are synced"; the panel's half is
// the-panel-also-reads-tiktok-shop's step 5) — pure, unit-tested beside the screen (tiktokSync.test.ts), as Shopee's are
// in walletSync.ts, whose mark and refusal words, batching and outcome shape they share: which rows the state read
// asks about, what each answer marks a row, which rows may be ticked, what a sync sends — FIRST each order row's
// affiliate commission through the service worker's `TiktokSettlementService.ExtractSettlementDetail` (at most
// `tiktokSyncLimits.detail` ids a call), THEN `SettlementImporterService.TiktokStatementSync` (at most
// `tiktokSyncLimits.batch` rows a call) — and how its answer splits into posted / already there / not recorded.
// Only a SELESAI row (Seller Center's settlement_status 2) is ever asked about or sent: an Untuk Dibayar row is TikTok's
// estimate, no money has moved and no file holds it (the importer refuses it).

/** Seller Center's settlement_status of a settled row — what the importer takes, and the only one it takes. */
export const TIKTOK_SETTLED_STATUS = 2;

/** How many rows one TiktokStatementSync call carries at most (the request's cap, 200) and how many ids one
 *  ExtractSettlementDetail call asks at most (its cap, 20). Exported as an object so a story can shorten them to see a
 *  selection split, and puts them back after. */
export const tiktokSyncLimits = { batch: 200, detail: 20 };

const MARK_OF_STATE: Partial<Record<TiktokStatementSyncState, SyncMark>> = {
  [TiktokStatementSyncState.SYNCED]: "synced",
  [TiktokStatementSyncState.BEFORE_FILE_LINE]: "before_file_line",
  [TiktokStatementSyncState.NOT_MAPPED]: "not_mapped",
  [TiktokStatementSyncState.SYNCABLE]: "syncable",
};

/** Every row's mark from the state reads answered so far (one per page of rows), by TikTok's statement id; a state the
 *  panel does not know (UNSPECIFIED, a newer value) marks nothing — and offers nothing. */
export function tiktokSyncMarksOf(answers: readonly (TiktokStatementSyncStateResponse | undefined)[]): Record<string, SyncMark> {
  const marks: Record<string, SyncMark> = {};

  for (const answer of answers) {
    for (const item of answer?.items ?? []) {
      const mark = MARK_OF_STATE[item.state];

      if (mark !== undefined) {
        marks[item.statementDetailId] = mark;
      }
    }
  }

  return marks;
}

/** Whether a row is an ORDER row (`trade_type` 1) — the one kind whose affiliate commission is read and sent. */
export function isOrderRow(row: Pick<TiktokSettlement, "tradeType">): boolean {
  return row.tradeType === TRADE_TYPE_ORDER;
}

/** A Selesai row with TikTok's id (digits — the request's own pattern) and a settlement time: what the state read can
 *  ask about. */
function isAskable(row: TiktokSettlement): boolean {
  return row.status === SettlementStatus.SETTLED && /^[0-9]{1,64}$/.test(row.transactionId) && (row.settledAt ?? 0n) > 0n;
}

/** Whether the panel can send a row at all: a Selesai row with its id, its settlement time and an amount — the sync's
 *  request needs each. An Untuk Dibayar row never is, whatever else it carries. */
export function canSendTiktokRow(row: TiktokSettlement): boolean {
  return isAskable(row) && row.amount !== undefined;
}

/** The rows of one page as the state read asks for them — the Selesai rows only, each id once, in order. */
export function tiktokSyncStateRowsOf(rows: readonly TiktokSettlement[]): MessageInitShape<typeof TiktokStatementSyncStateRowSchema>[] {
  const seen = new Set<string>();
  const asked: MessageInitShape<typeof TiktokStatementSyncStateRowSchema>[] = [];

  for (const row of rows) {
    if (!isAskable(row) || seen.has(row.transactionId)) {
      continue;
    }
    seen.add(row.transactionId);
    asked.push({
      statementDetailId: row.transactionId,
      tradeType: row.tradeType,
      otherFeeType: row.otherFeeType ?? 0,
      settlementStatus: TIKTOK_SETTLED_STATUS,
      settledAt: row.settledAt ?? 0n,
    });
  }

  return asked;
}

/** The rows on screen a person may tick: each id once, in order, whose mark is SYNCABLE and which the panel can send —
 *  never a row in San already, before the file line or not mapped, nor one whose mark has not come. */
export function tiktokSyncableRowsOf(rows: readonly TiktokSettlement[], marks: Readonly<Record<string, SyncMark>>): TiktokSettlement[] {
  const seen = new Set<string>();

  return rows.filter((row) => {
    if (seen.has(row.transactionId) || marks[row.transactionId] !== "syncable" || !canSendTiktokRow(row)) {
      return false;
    }
    seen.add(row.transactionId);

    return true;
  });
}

/** The request's own cap on a title (`TiktokStatementTransaction.title` max_len) — a longer label would refuse the call. */
const SYNC_TITLE_MAX = 500;

/** The row's label as the panel shows it (its detail's *Tipe*): the page's badge — *Pesanan* —, and for any other row
 *  the adjustment's own words after it — *Penyesuaian · <Seller Center's words>* —; cut to the request's 500 characters.
 *  A type the page names no badge for gives only its words ("" for none — the importer then names it itself). */
export function tiktokSyncTitleOf(row: Pick<TiktokSettlement, "label" | "tradeType" | "otherFeeText" | "otherFeeType">): string {
  const words = isOrderRow(row) ? undefined : adjustmentWordsOf(row)?.trim();
  const title = [row.label.trim(), words ?? ""].filter((part) => part !== "").join(" · ");

  return [...title].slice(0, SYNC_TITLE_MAX).join("");
}

/** One row as TiktokStatementSync takes it: TikTok's statement id, trade type and adjustment kind (0 = none), settled
 *  (2), the signed settlement amount, the settlement time, the related order and the page's ID, the title — and on an
 *  ORDER row its affiliate commission as ExtractSettlementDetail read it (never on any other row; an order row without
 *  one is never sent — runTiktokSync holds the whole sync first). */
export function tiktokSyncTransactionOf(row: TiktokSettlement, commission: number | undefined): MessageInitShape<typeof TiktokStatementTransactionSchema> {
  const sent: MessageInitShape<typeof TiktokStatementTransactionSchema> = {
    statementDetailId: row.transactionId,
    tradeType: row.tradeType,
    otherFeeType: row.otherFeeType ?? 0,
    settlementStatus: TIKTOK_SETTLED_STATUS,
    amount: row.amount ?? 0,
    settledAt: row.settledAt ?? 0n,
    orderId: row.orderId ?? "",
    referenceId: row.referenceId ?? "",
    title: tiktokSyncTitleOf(row),
  };

  return isOrderRow(row) && commission !== undefined ? { ...sent, affiliateCommission: commission } : sent;
}

/** The ORDER rows' ids whose commission a sync reads first — each once, in the rows' order. */
export function commissionIdsOf(rows: readonly TiktokSettlement[]): string[] {
  return [...new Set(rows.filter(isOrderRow).map((row) => row.transactionId))];
}

const REFUSAL_OF_OUTCOME: Partial<Record<TiktokStatementSyncOutcome, SyncRefusal>> = {
  [TiktokStatementSyncOutcome.BEFORE_FILE_LINE]: "before_file_line",
  [TiktokStatementSyncOutcome.NOT_MAPPED]: "not_mapped",
  [TiktokStatementSyncOutcome.REFUSED_OTHER_SHOP]: "other_shop",
  [TiktokStatementSyncOutcome.FAILED]: "failed",
};

/** The answer per row, matched by TikTok's id (the server answers in the request's order, but the id is the match): a
 *  row the server answered nothing for, or with an outcome the panel does not know, is not recorded — `unknown`. */
export function tiktokSyncOutcomeOf(rows: readonly TiktokSettlement[], results: readonly TiktokStatementSyncResult[]): SyncOutcome<TiktokSettlement> {
  const byId = new Map(results.map((result) => [result.statementDetailId, result]));
  const outcome: SyncOutcome<TiktokSettlement> = { posted: [], already: [], refused: [] };

  for (const row of rows) {
    const result = byId.get(row.transactionId);

    if (result?.outcome === TiktokStatementSyncOutcome.POSTED) {
      outcome.posted.push(row);
    } else if (result?.outcome === TiktokStatementSyncOutcome.ALREADY_THERE) {
      outcome.already.push(row);
    } else {
      const why = result === undefined ? "unknown" : (REFUSAL_OF_OUTCOME[result.outcome] ?? "unknown");
      outcome.refused.push({ row, why, message: result?.message.trim() ?? "" });
    }
  }

  return outcome;
}

/** The two calls a sync makes — the service worker's detail read and the importer's sync — handed in, so the order of
 *  things is tested without either. */
export interface TiktokSyncCalls {
  readDetails: (ids: string[]) => Promise<readonly Pick<TiktokSettlementDetail, "transactionId" | "affiliateCommission">[]>;
  sync: (transactions: MessageInitShape<typeof TiktokStatementTransactionSchema>[]) => Promise<readonly TiktokStatementSyncResult[]>;
}

/** What a sync came to: the commissions could not ALL be read — a read failed (`error`), or answered no detail for some
 *  order rows (`missing`) — so NOTHING was sent; or the per-row results of the calls that answered and, when a LATER
 *  sync call failed after an earlier one answered, the rows it never sent and why. */
export type TiktokSyncRun =
  | { kind: "commission"; error: unknown; missing: TiktokSettlement[] }
  | { kind: "synced"; results: TiktokStatementSyncResult[]; unsent: TiktokSettlement[]; error?: unknown };

/**
 * THE SYNC, IN ITS ORDER (⚠ my spec: a commission read that fails sends nothing) — first ExtractSettlementDetail for the
 * ORDER rows' ids, `tiktokSyncLimits.detail` a call, one call after another; any read failing, or answering no detail
 * for an order row, ends it there with nothing sent (an order row is never sent without its commission). Then
 * TiktokStatementSync, `tiktokSyncLimits.batch` rows a call, one after another in the rows' order. It rejects only when
 * the FIRST sync call fails (nothing recorded); a later one failing answers what was sent and what was not.
 */
export async function runTiktokSync(rows: readonly TiktokSettlement[], calls: TiktokSyncCalls): Promise<TiktokSyncRun> {
  const commissions = new Map<string, number>();

  for (const ids of syncBatchesOf(commissionIdsOf(rows), tiktokSyncLimits.detail)) {
    try {
      for (const detail of await calls.readDetails(ids)) {
        commissions.set(detail.transactionId, detail.affiliateCommission);
      }
    } catch (error) {
      return { kind: "commission", error, missing: [] };
    }
  }

  const missing = rows.filter((row) => isOrderRow(row) && !commissions.has(row.transactionId));
  if (missing.length > 0) {
    return { kind: "commission", error: undefined, missing };
  }

  const results: TiktokStatementSyncResult[] = [];
  const batches = syncBatchesOf(rows, tiktokSyncLimits.batch);

  for (const [i, batch] of batches.entries()) {
    try {
      results.push(...(await calls.sync(batch.map((row) => tiktokSyncTransactionOf(row, commissions.get(row.transactionId))))));
    } catch (error) {
      if (i === 0) {
        throw error;
      }

      return { kind: "synced", results, unsent: batches.slice(i).flat(), error };
    }
  }

  return { kind: "synced", results, unsent: [] };
}
