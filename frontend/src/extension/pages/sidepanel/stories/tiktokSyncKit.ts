import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { spyOn } from "storybook/test";

import { settlementImporterRefusal } from "../../../../../.storybook/refusalStub";
import { settlementImporterClient } from "../../../../api/clients";
import {
  TiktokStatementSyncOutcome,
  TiktokStatementSyncResponseSchema,
  TiktokStatementSyncState,
  TiktokStatementSyncStateResponseSchema,
} from "../../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import type { TiktokStatementFeeLine, TiktokStatementPageAnswer, TiktokStatementRecord, TiktokStatementRun } from "../../../tiktok/settlementReader";
import { scene, statementRecord } from "./tiktokKit";
import { listed } from "./tiktokSettlementKit";

// THE TIKTOK SETTLEMENT SYNC STORIES' SHARED FAKES (the-extension-syncs-tiktok-statement-transactions) — not a
// `.stories` file, so Storybook's glob skips it. Seller Center's side: the Transaksi reader (./tiktokKit.tsx's
// `scene.statement`) answering the Selesai rows below, two pages, the Untuk Dibayar ones, and each row's DETAIL (its out
// lines, an affiliate commission among them) — every ask logged in `scene.statementRuns`. Our side: a story-side fake of
// the importer's two calls on the app's own importer client, SettlementImporterService.TiktokStatementSyncState and
// TiktokStatementSync, answering as phase 1's handlers do — one state per row in the request's order (a row the story
// names nothing for is SYNCABLE), one result per row (a row in San already ALREADY_THERE, before the file line
// BEFORE_FILE_LINE, not mapped NOT_MAPPED; a syncable row what the story set, else POSTED), and, as the server does, an
// ORDER row sent without its affiliate commission refuses the WHOLE call (InvalidArgument). What a sync answers becomes
// the row's state (a posted row is in San), so the marks' re-read shows it. Every request is recorded as plain values,
// the commission's presence included. Used by TiktokSettlementSync.stories.tsx and TiktokSettlementSyncMove.stories.tsx.
// MADE-UP ids, orders, shops and amounts only — this repo is public.

/** The sync stories' row number → its made-up record. Page 1 (Selesai): orders T31 (an affiliate commission), T32 (in
 *  San already), T33 (before the shop's file line), T36 (no commission); adjustments T34 (TikTok's ads fee — a kind the
 *  importer does not map) and T35 (logistic compensation, with its own words). Page 2: order T37 (two affiliate lines),
 *  order T38 (in San already). Untuk Dibayar: T41. */
const ADJ = (n: number) => ({ reference_id: `ADJ0000000000${n}`, trade_order_id: "0", trade_type: 2 });
export const SYNC_PAGE_1: TiktokStatementRecord[] = [
  statementRecord(31),
  statementRecord(32, { settlement_amount: { amount: "120500" }, earning_amount: { amount: "140000" }, fees: { amount: "-19500" } }),
  statementRecord(33, { settlement_amount: { amount: "64000" } }),
  statementRecord(34, { ...ADJ(34), settlement_amount: { amount: "-25000" }, other_fee: { type: 14, starling: { starling_text: "Biaya iklan TikTok" } } }),
  statementRecord(35, { ...ADJ(35), settlement_amount: { amount: "7000" }, other_fee: { type: 11, starling: { starling_text: "Penggantian Biaya Logistik" } } }),
  statementRecord(36, { settlement_amount: { amount: "45000" } }),
];
export const SYNC_PAGE_2: TiktokStatementRecord[] = [statementRecord(37, { settlement_amount: { amount: "33000" } }), statementRecord(38)];
export const SYNC_TO_SETTLE: TiktokStatementRecord[] = [
  statementRecord(41, { settlement_status: 1, settlement_time: undefined, to_settle_reason: 3, settlement_amount: { amount: "52000" } }),
];

/** A made-up row's TikTok id. */
export const T = (n: number) => statementRecord(n).statement_detail_id as string;

/** Each row's detail out lines, by its id — the affiliate commission the sync reads is the sum of the `affiliate…`
 *  lines: T31 −8.500, T37 −1.500 (two lines), every other row 0. */
export const DETAIL_LINES: Record<string, TiktokStatementFeeLine[]> = {
  [T(31)]: [
    { type: "affiliate_commission", amount: "-8500" },
    { type: "platform_commission", amount: "-4000" },
  ],
  [T(36)]: [{ type: "platform_commission", amount: "-2000" }],
  [T(37)]: [
    { type: "affiliate_commission", amount: "-1200" },
    { type: "affiliate_shop_ads_commission", amount: "-300" },
  ],
};

/** The detail asks the Transaksi reader was given, in order — each call's ids. */
export const detailAsks = (): string[][] => scene.statementRuns.flatMap((ask) => ("detail" in ask ? [ask.detail.ids] : []));

/** Seller Center's side for the sync stories: Selesai page 1 (8 rows in all, so Muat Lagi reads page 2 from row 6), page
 *  2, the Untuk Dibayar rows, and each detail — a detail ask whose number is in `refuseDetails` is refused by Seller
 *  Center (code ≠ 0), as a signed-out or failing page would; the Untuk Dibayar list answers `toSettleAfterMs` late (the
 *  Selesai rows then stay on screen, dimmed, while it reads — rule 10). */
export function sellerCenterWithSync(refuseDetails: number[] = [], toSettleAfterMs = 0): void {
  scene.statement = (run: TiktokStatementRun): TiktokStatementPageAnswer => {
    if ("detail" in run.ask) {
      ours.timeline.push(`detail ${run.ask.detail.ids.length}`);
      if (refuseDetails.includes(detailAsks().length)) {
        return { signedIn: true, given: false, code: 98001001, message: "system busy" };
      }

      return { signedIn: true, given: true, details: run.ask.detail.ids.map((id) => ({ id, lines: DETAIL_LINES[id] ?? [] })) };
    }

    if (run.ask.list.settlementStatus === 1) {
      const answer = listed(SYNC_TO_SETTLE, SYNC_TO_SETTLE.length);

      // The reader's run is awaited: a late answer is a promise of it.
      return (toSettleAfterMs > 0 ? new Promise((resolve) => setTimeout(() => resolve(answer), toSettleAfterMs)) : answer) as TiktokStatementPageAnswer;
    }

    return run.ask.list.from > 0 ? listed(SYNC_PAGE_2, 8) : listed(SYNC_PAGE_1, 8);
  };
}

/** What our settlement says of the rows in every sync story (the rest syncable). */
export const MARKED: Record<string, TiktokStatementSyncState> = {
  [T(32)]: TiktokStatementSyncState.SYNCED,
  [T(33)]: TiktokStatementSyncState.BEFORE_FILE_LINE,
  [T(34)]: TiktokStatementSyncState.NOT_MAPPED,
  [T(38)]: TiktokStatementSyncState.SYNCED,
};

/** One state row as asked — plain values. */
export interface AskedStateRow {
  statementDetailId: string;
  tradeType: number;
  otherFeeType: number;
  settlementStatus: number;
  settledAt: bigint;
}

/** One row as a sync sent it — plain values; `hasCommission` says whether the field was there at all (an unset proto3
 *  `optional` is absent, never `undefined`-valued). */
export interface SentRow {
  statementDetailId: string;
  tradeType: number;
  otherFeeType: number;
  settlementStatus: number;
  amount: number;
  settledAt: bigint;
  orderId: string;
  referenceId: string;
  hasCommission: boolean;
  affiliateCommission: number | undefined;
  title: string;
}

/** The requests as the panel hands them to the client — its init shapes, read as plain values. */
type StateAsk = { teamId: bigint; shopId: bigint; rows: AskedStateRow[] };
type SyncAsk = { teamId: bigint; shopId: bigint; transactions: Omit<SentRow, "hasCommission">[] };

export const ours = {
  /** What our settlement says of each row, by TikTok's id — none = SYNCABLE. */
  states: {} as Record<string, TiktokStatementSyncState>,
  /** What a sync answers for a syncable row, by TikTok's id, with the importer's words — none = POSTED. */
  outcomes: {} as Record<string, { outcome: TiktokStatementSyncOutcome; message: string }>,
  /** Every state read, as asked. */
  stateAsks: [] as { teamId: bigint; shopId: bigint; rows: AskedStateRow[] }[],
  /** Every sync call, as asked. */
  syncs: [] as { teamId: bigint; shopId: bigint; transactions: SentRow[] }[],
  /** The sync's CALL fails from this call on — 1 = the first; 0 = never. */
  syncFailsFrom: 0,
  /** The state reads that fail, by call — 1 = the first. */
  stateFailsOn: [] as number[],
  /** Seller Center's detail reads and the importer's sync calls, in the order they were made — `detail <n ids>` /
   *  `sync <n rows>`. */
  timeline: [] as string[],
};

/** What a failing state read throws — a fault, so the panel says the app's words for it, never this text. */
export const STATE_READ_FAULT = () => new ConnectError("the tiktok sync state index is not there yet", Code.Internal);

/** What a failing sync call throws. */
export const SYNC_FAULT = () => new ConnectError("the settlement importer did not answer", Code.Unavailable);

const OUTCOME_OF_STATE: Partial<Record<TiktokStatementSyncState, TiktokStatementSyncOutcome>> = {
  [TiktokStatementSyncState.SYNCED]: TiktokStatementSyncOutcome.ALREADY_THERE,
  [TiktokStatementSyncState.BEFORE_FILE_LINE]: TiktokStatementSyncOutcome.BEFORE_FILE_LINE,
  [TiktokStatementSyncState.NOT_MAPPED]: TiktokStatementSyncOutcome.NOT_MAPPED,
};

/** What an answer makes the row's state from then on — another shop's order or a failure leaves it as it was. */
const STATE_OF_OUTCOME: Partial<Record<TiktokStatementSyncOutcome, TiktokStatementSyncState>> = {
  [TiktokStatementSyncOutcome.POSTED]: TiktokStatementSyncState.SYNCED,
  [TiktokStatementSyncOutcome.ALREADY_THERE]: TiktokStatementSyncState.SYNCED,
  [TiktokStatementSyncOutcome.BEFORE_FILE_LINE]: TiktokStatementSyncState.BEFORE_FILE_LINE,
  [TiktokStatementSyncOutcome.NOT_MAPPED]: TiktokStatementSyncState.NOT_MAPPED,
};

async function answerState(req: StateAsk) {
  ours.stateAsks.push({
    teamId: req.teamId,
    shopId: req.shopId,
    rows: req.rows.map((r) => ({ statementDetailId: r.statementDetailId, tradeType: r.tradeType, otherFeeType: r.otherFeeType, settlementStatus: r.settlementStatus, settledAt: r.settledAt })),
  });
  if (ours.stateFailsOn.includes(ours.stateAsks.length)) {
    throw STATE_READ_FAULT();
  }

  return create(TiktokStatementSyncStateResponseSchema, {
    items: req.rows.map((row) => ({ statementDetailId: row.statementDetailId, state: ours.states[row.statementDetailId] ?? TiktokStatementSyncState.SYNCABLE })),
    fileLineDay: "",
  });
}

async function answerSync(req: SyncAsk) {
  ours.timeline.push(`sync ${req.transactions.length}`);
  ours.syncs.push({
    teamId: req.teamId,
    shopId: req.shopId,
    transactions: req.transactions.map((t) => ({
      statementDetailId: t.statementDetailId,
      tradeType: t.tradeType,
      otherFeeType: t.otherFeeType,
      settlementStatus: t.settlementStatus,
      amount: t.amount,
      settledAt: t.settledAt,
      orderId: t.orderId,
      referenceId: t.referenceId,
      hasCommission: "affiliateCommission" in t,
      affiliateCommission: t.affiliateCommission,
      title: t.title,
    })),
  });
  if (ours.syncFailsFrom > 0 && ours.syncs.length >= ours.syncFailsFrom) {
    throw SYNC_FAULT();
  }
  // As the server: an order row without its commission refuses the whole call.
  const bare = req.transactions.find((t) => t.tradeType === 1 && t.affiliateCommission === undefined);
  if (bare !== undefined) {
    throw settlementImporterRefusal(`order row ${bare.statementDetailId} came without its affiliate_commission — nothing was synced`, Code.InvalidArgument, {
      case: "rowWithoutCommission",
      value: { rowId: bare.statementDetailId },
    });
  }

  const results = req.transactions.map((t) => {
    const id = t.statementDetailId;
    const known = OUTCOME_OF_STATE[ours.states[id] ?? TiktokStatementSyncState.SYNCABLE];
    const set = known === undefined ? ours.outcomes[id] : undefined;
    const outcome = known ?? set?.outcome ?? TiktokStatementSyncOutcome.POSTED;
    const next = STATE_OF_OUTCOME[outcome];

    if (next !== undefined) {
      // A new object: the story's own table stays as it was for the next story.
      ours.states = { ...ours.states, [id]: next };
    }

    return { statementDetailId: id, outcome, orderId: 0n, message: set?.message ?? "" };
  });

  return create(TiktokStatementSyncResponseSchema, { results, uploadedFileId: 1n, fileLineDay: "" });
}

/** A `beforeEach`: our settlement says `states` of the rows, a sync answers `outcomes` for syncable ones; nothing
 *  recorded yet, nothing failing; Seller Center answers the sync stories' rows and details. */
export function settlingTiktok(states: Record<string, TiktokStatementSyncState> = MARKED, outcomes: typeof ours.outcomes = {}) {
  return () => {
    ours.states = { ...states };
    ours.outcomes = { ...outcomes };
    ours.stateAsks = [];
    ours.syncs = [];
    ours.syncFailsFrom = 0;
    ours.stateFailsOn = [];
    ours.timeline = [];
    sellerCenterWithSync();

    const s = spyOn(settlementImporterClient, "tiktokStatementSyncState").mockImplementation(((req: StateAsk) => answerState(req)) as never);
    const y = spyOn(settlementImporterClient, "tiktokStatementSync").mockImplementation(((req: SyncAsk) => answerSync(req)) as never);

    return () => {
      s.mockRestore();
      y.mockRestore();
    };
  };
}
