import type { MessageInitShape } from "@bufbuild/protobuf";

import { SettlementFlow } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ShopeeSettlement } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import {
  ShopeeWalletFlow,
  ShopeeWalletSyncOutcome,
  ShopeeWalletSyncState,
} from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import type {
  ShopeeWalletSyncResult,
  ShopeeWalletSyncStateResponse,
  ShopeeWalletSyncStateRowSchema,
  ShopeeWalletTransactionSchema,
} from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import { settlementNoteOf } from "./settlement";

// THE PENYELESAIAN TAB'S SYNC RULES (the-extension-syncs-shopee-wallet-transactions, docs/business/settlement/
// settlement_importer_decision.md — owner: "sync is manual per item or per selected") — pure, so they are unit-tested
// beside the screen: what the marks read asks for the rows on a page, what each answer marks a row, which rows may be
// ticked, what a sync sends (at most `walletSyncLimits.batch` a call) and how its answer splits into posted / already
// there / not recorded. The warehouse side is SettlementImporterService.ShopeeWalletSync / ShopeeWalletSyncState
// (#281); the panel calls them through the app's own importer client (pages/sidepanel/queries.ts).

/** A row's mark — ShopeeWalletSyncState's answer for it: in San already, before the shop's file line, its type not
 *  mapped, skipped (a failed withdrawal or its refund), or syncable (no mark drawn — its checkbox says it). */
export type SyncMark = "synced" | "before_file_line" | "not_mapped" | "skipped" | "syncable";

const MARK_OF_STATE: Partial<Record<ShopeeWalletSyncState, SyncMark>> = {
  [ShopeeWalletSyncState.SYNCED]: "synced",
  [ShopeeWalletSyncState.BEFORE_FILE_LINE]: "before_file_line",
  [ShopeeWalletSyncState.NOT_MAPPED]: "not_mapped",
  [ShopeeWalletSyncState.SKIPPED]: "skipped",
  [ShopeeWalletSyncState.SYNCABLE]: "syncable",
};

/** Every row's mark from the state reads answered so far (one per page of rows), by Shopee's transaction id; a state
 *  the panel does not know (UNSPECIFIED, a newer value) marks nothing — and offers nothing. */
export function syncMarksOf(answers: readonly (ShopeeWalletSyncStateResponse | undefined)[]): Record<string, SyncMark> {
  const marks: Record<string, SyncMark> = {};

  for (const answer of answers) {
    for (const item of answer?.items ?? []) {
      const mark = MARK_OF_STATE[item.state];

      if (mark !== undefined) {
        marks[item.transactionId] = mark;
      }
    }
  }

  return marks;
}

/** How many transactions one ShopeeWalletSync call carries at most — the request's own cap (200). Exported as an
 *  object so a story can shorten it to see a selection split, and puts it back after. */
export const walletSyncLimits = { batch: 200 };

/** `items` in calls of at most `size`, in order — none for none. */
export function syncBatchesOf<T>(items: readonly T[], size: number = walletSyncLimits.batch): T[][] {
  const batches: T[][] = [];

  for (let i = 0; i < items.length; i += size) {
    batches.push(items.slice(i, i + size));
  }

  return batches;
}

const WALLET_FLOW_OF: Record<SettlementFlow, ShopeeWalletFlow> = {
  [SettlementFlow.UNSPECIFIED]: ShopeeWalletFlow.UNSPECIFIED,
  [SettlementFlow.IN]: ShopeeWalletFlow.IN,
  [SettlementFlow.OUT]: ShopeeWalletFlow.OUT,
};

/** Whether the panel can send a row at all: Shopee's id, a time, a direction and an amount — the sync's request needs
 *  each (its flow may not be unset, its time is above 0). ⚠ my spec: a row Shopee gave none of those is never offered,
 *  whatever the state read says of it. */
export function canSendRow(row: ShopeeSettlement): boolean {
  return row.transactionId.trim() !== "" && row.createdAt > 0n && row.flow !== SettlementFlow.UNSPECIFIED && row.amount !== undefined;
}

/** The rows of one page as the state read asks for them — each id once, in order; a row with no id or no time left out
 *  (the request refuses them). */
export function syncStateRowsOf(rows: readonly ShopeeSettlement[]): MessageInitShape<typeof ShopeeWalletSyncStateRowSchema>[] {
  const seen = new Set<string>();
  const asked: MessageInitShape<typeof ShopeeWalletSyncStateRowSchema>[] = [];

  for (const row of rows) {
    if (row.transactionId.trim() === "" || row.createdAt <= 0n || seen.has(row.transactionId)) {
      continue;
    }
    seen.add(row.transactionId);
    asked.push({
      transactionId: row.transactionId,
      transactionType: row.transactionType,
      status: row.status ?? 0,
      flow: WALLET_FLOW_OF[row.flow],
      createdAt: row.createdAt,
    });
  }

  return asked;
}

/** The request's own cap on a title (`ShopeeWalletTransaction.title` max_len) — a longer label would refuse the call. */
const SYNC_TITLE_MAX = 500;

/** What joins a synced note's parts — the panel's own " · ". */
const SYNC_NOTE_SEPARATOR = " · ";

/** One row as ShopeeWalletSync takes it: Shopee's id, type, status (0 = not given), direction, plain rupiah, time, the
 *  order number — and the row in the panel's words (a-synced-row-reads-as-the-panel-shows-it): `title` the row's label
 *  as the panel titles it (Shopee's own title, else walletLabels.ts's; cut to the request's 500 characters), and
 *  `description` its note as the panel shows it (syncNoteOf) — never Shopee's raw `comment`. The server stores
 *  `title · description`. */
export function syncTransactionOf(row: ShopeeSettlement): MessageInitShape<typeof ShopeeWalletTransactionSchema> {
  return {
    transactionId: row.transactionId,
    transactionType: row.transactionType,
    status: row.status ?? 0,
    flow: WALLET_FLOW_OF[row.flow],
    amount: row.amount ?? 0,
    createdAt: row.createdAt,
    orderSn: row.orderSn ?? "",
    description: syncNoteOf(row),
    title: [...row.label.trim()].slice(0, SYNC_TITLE_MAX).join(""),
  };
}

/** The row's note as the panel shows it, as one line of text: settlementNoteOf's labelled fields `Label: value` joined
 *  " · ", then its plain text — a JSON note never raw, a plain note that only repeats the title left out, "" for none.
 *  Unlike the row's own line, the order-number field is KEPT even when it repeats the row's order (the panel drops it
 *  there because it draws the order beside it; the stored text stands alone). */
export function syncNoteOf(row: Pick<ShopeeSettlement, "description" | "label">): string {
  const note = settlementNoteOf({ description: row.description, label: row.label, orderSn: undefined });
  const parts = note.fields.map((f) => `${f.label}: ${f.value}`);

  if (note.text !== undefined) {
    parts.push(note.text);
  }

  return parts.join(SYNC_NOTE_SEPARATOR);
}

/** The rows on screen a person may tick: each id once, in order, whose mark is SYNCABLE and which the panel can send —
 *  never a row in San already, before the file line, not mapped or skipped, nor one whose mark has not come. */
export function syncableRowsOf(rows: readonly ShopeeSettlement[], marks: Readonly<Record<string, SyncMark>>): ShopeeSettlement[] {
  const seen = new Set<string>();

  return rows.filter((row) => {
    if (seen.has(row.transactionId) || marks[row.transactionId] !== "syncable" || !canSendRow(row)) {
      return false;
    }
    seen.add(row.transactionId);

    return true;
  });
}

/** Why a transaction was not recorded, in the panel's words (each its own key in the component). */
export type SyncRefusal = "before_file_line" | "not_mapped" | "skipped" | "other_shop" | "failed" | "unknown";

const REFUSAL_OF_OUTCOME: Partial<Record<ShopeeWalletSyncOutcome, SyncRefusal>> = {
  [ShopeeWalletSyncOutcome.BEFORE_FILE_LINE]: "before_file_line",
  [ShopeeWalletSyncOutcome.NOT_MAPPED]: "not_mapped",
  [ShopeeWalletSyncOutcome.SKIPPED]: "skipped",
  [ShopeeWalletSyncOutcome.REFUSED_OTHER_SHOP]: "other_shop",
  [ShopeeWalletSyncOutcome.FAILED]: "failed",
};

/** What a sync answered, by the rows it sent: recorded now, in San already, and each one not recorded with why (the
 *  server's own words beside it). Over Shopee's wallet rows — or TikTok's statement rows (tiktokSync.ts). */
export interface SyncOutcome<R = ShopeeSettlement> {
  posted: R[];
  already: R[];
  refused: { row: R; why: SyncRefusal; message: string }[];
}

/** The answer per row, matched by Shopee's id (the server answers in the request's order, but the id is the match): a
 *  row the server answered nothing for, or with an outcome the panel does not know, is not recorded — `unknown`. */
export function syncOutcomeOf(rows: readonly ShopeeSettlement[], results: readonly ShopeeWalletSyncResult[]): SyncOutcome {
  const byId = new Map(results.map((result) => [result.transactionId, result]));
  const outcome: SyncOutcome = { posted: [], already: [], refused: [] };

  for (const row of rows) {
    const result = byId.get(row.transactionId);

    if (result?.outcome === ShopeeWalletSyncOutcome.POSTED) {
      outcome.posted.push(row);
    } else if (result?.outcome === ShopeeWalletSyncOutcome.ALREADY_THERE) {
      outcome.already.push(row);
    } else {
      const why = result === undefined ? "unknown" : (REFUSAL_OF_OUTCOME[result.outcome] ?? "unknown");
      outcome.refused.push({ row, why, message: result?.message.trim() ?? "" });
    }
  }

  return outcome;
}
