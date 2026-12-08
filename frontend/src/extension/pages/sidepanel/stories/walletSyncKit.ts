import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { spyOn } from "storybook/test";

import { settlementImporterClient } from "../../../../api/clients";
import {
  ShopeeWalletSyncOutcome,
  ShopeeWalletSyncResponseSchema,
  ShopeeWalletSyncState,
  ShopeeWalletSyncStateResponseSchema,
} from "../../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import type {
  ShopeeWalletFlow,
  ShopeeWalletSyncRequest,
  ShopeeWalletSyncStateRequest,
} from "../../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import type { WalletTransaction } from "../../../shopee/settlement";
import type { ShopeeWalletPageAnswer, ShopeeWalletPageRun } from "../../../shopee/settlementReader";
import { at, tx } from "./settlementKit";

// THE PENYELESAIAN SYNC STORIES' SHARED FAKES (the-extension-syncs-shopee-wallet-transactions): the wallet rows they
// list, and "our settlement" — a story-side fake of the importer's two calls behind the sync,
// SettlementImporterService.ShopeeWalletSyncState and ShopeeWalletSync, on the app's own importer client, answering as
// #281's handlers do: one state per row in the request's order (a row the story names nothing for is SYNCABLE), and one
// result per transaction — a row in San already ALREADY_THERE, before the file line BEFORE_FILE_LINE, not mapped
// NOT_MAPPED, skipped SKIPPED; a syncable row what the story set (another shop's order, a failure — or it became
// already-there or before the line meanwhile), else POSTED. What a sync answers becomes the row's state from then on (a
// posted row is in San), so the marks' re-read shows it. Every request is recorded as plain values; a sync call can be
// made to fail from a call on (`syncFailsFrom`), a state read on given calls (`stateFailsOn`, #284). Used by
// SettlementSync.stories.tsx (the marks, the shop) and SettlementSyncMove.stories.tsx (the sync). MADE-UP ids, orders,
// shops and amounts only — this repo is public.

/** The rows' Shopee ids. Page 1: syncable S1, S6, S7, S10; in San already S2; before the shop's file line S3; a type not
 *  mapped S4; a failed withdrawal S5. Page 2: syncable S8; in San already S9. */
export const S = {
  s1: "8820000000000000101",
  s2: "8820000000000000102",
  s3: "8820000000000004000",
  s4: "8820000000000000478",
  s5: "8820000000000004001",
  s6: "8820000000000000103",
  s7: "8820000000000000401",
  s10: "8820000000000000106",
  s8: "8820000000000000104",
  s9: "8820000000000000105",
} as const;

export const PAGE_1: WalletTransaction[] = [
  tx(S.s1, 101, 2, 125_500, at(11), { status: 3, order_id: 900000101, order_sn: "261201SWXS0001", user_name: "pembeli.satu" }),
  tx(S.s2, 101, 2, 89_000, at(10), { status: 3, order_id: 900000102, order_sn: "261201SWXS0002" }),
  tx(S.s3, 4000, 3, -250_000, at(9), { status: 3 }),
  tx(S.s4, 478, 2, 1_500, at(8), { status: 3 }),
  tx(S.s5, 4001, 3, -75_000, at(7), { status: 4 }),
  // S6's note is Shopee's JSON naming its own order: the panel draws nothing of it (the order is drawn already), the
  // sync sends it readable — "No. Pesanan: …" — never the raw JSON (a-synced-row-reads-as-the-panel-shows-it).
  tx(S.s6, 101, 2, 64_000, at(6), { status: 3, order_id: 900000103, order_sn: "261201SWXS0003", comment: '{"order_sn":"261201SWXS0003"}' }),
  tx(S.s7, 401, 2, 4_000, at(5), { status: 3 }),
  tx(S.s10, 101, 2, 45_000, at(4), { status: 3, order_id: 900000106, order_sn: "261201SWXS0006" }),
];
export const PAGE_2: WalletTransaction[] = [
  tx(S.s8, 101, 2, 33_000, at(3), { status: 3, order_id: 900000104, order_sn: "261201SWXS0004" }),
  tx(S.s9, 101, 2, 52_000, at(2), { status: 3, order_id: 900000105, order_sn: "261201SWXS0005" }),
];
const CURSOR_2 = "cur-wallet-sync-page-2-000000000000000000000000";

/** Seller Centre's answers for the sync stories: page 1, then page 2 only for page 1's cursor. */
export function sellerCentreWithSync(run: ShopeeWalletPageRun): ShopeeWalletPageAnswer {
  return run.cursor === CURSOR_2
    ? { signedIn: true, given: true, transactions: PAGE_2, nextCursor: "", hasMore: false }
    : { signedIn: true, given: true, transactions: PAGE_1, nextCursor: CURSOR_2, hasMore: true };
}

/** What our settlement says of the rows in every sync story (the rest syncable). */
export const MARKED: Record<string, ShopeeWalletSyncState> = {
  [S.s2]: ShopeeWalletSyncState.SYNCED,
  [S.s3]: ShopeeWalletSyncState.BEFORE_FILE_LINE,
  [S.s4]: ShopeeWalletSyncState.NOT_MAPPED,
  [S.s5]: ShopeeWalletSyncState.SKIPPED,
  [S.s9]: ShopeeWalletSyncState.SYNCED,
};

/** One transaction as a sync sent it — plain values, for a story's `toEqual`; `title` and `description` the row in the
 *  panel's words (a-synced-row-reads-as-the-panel-shows-it). */
export interface SentTransaction {
  transactionId: string;
  transactionType: number;
  status: number;
  flow: ShopeeWalletFlow;
  amount: number;
  createdAt: bigint;
  orderSn: string;
  title: string;
  description: string;
}

export const settlement = {
  /** What our settlement says of each row, by Shopee's id — none = SYNCABLE. */
  states: {} as Record<string, ShopeeWalletSyncState>,
  /** What a sync answers for a row that is syncable, by Shopee's id, with the server's words — none = POSTED. */
  outcomes: {} as Record<string, { outcome: ShopeeWalletSyncOutcome; message: string }>,
  /** Every state read, as asked. */
  stateAsks: [] as { teamId: bigint; shopId: bigint; ids: string[] }[],
  /** Every sync call, as asked. */
  syncs: [] as { teamId: bigint; shopId: bigint; transactions: SentTransaction[] }[],
  /** The sync's CALL fails (the server or the network) from this call on — 1 = the first; 0 = never. */
  syncFailsFrom: 0,
  /** The state reads that fail (the server or its database), by call — 1 = the first; none = every one answers. */
  stateFailsOn: [] as number[],
};

/** What a failing state read throws — a fault, so the panel says the app's words for it, never this text. */
export const STATE_READ_FAULT = () => new ConnectError("the sync state table is not there yet", Code.Internal);

const OUTCOME_OF_STATE: Partial<Record<ShopeeWalletSyncState, ShopeeWalletSyncOutcome>> = {
  [ShopeeWalletSyncState.SYNCED]: ShopeeWalletSyncOutcome.ALREADY_THERE,
  [ShopeeWalletSyncState.BEFORE_FILE_LINE]: ShopeeWalletSyncOutcome.BEFORE_FILE_LINE,
  [ShopeeWalletSyncState.NOT_MAPPED]: ShopeeWalletSyncOutcome.NOT_MAPPED,
  [ShopeeWalletSyncState.SKIPPED]: ShopeeWalletSyncOutcome.SKIPPED,
};

/** What an answer makes the row's state from then on — a refusal for another shop's order or a failure leaves it as
 *  it was (syncing it again tries again). */
const STATE_OF_OUTCOME: Partial<Record<ShopeeWalletSyncOutcome, ShopeeWalletSyncState>> = {
  [ShopeeWalletSyncOutcome.POSTED]: ShopeeWalletSyncState.SYNCED,
  [ShopeeWalletSyncOutcome.ALREADY_THERE]: ShopeeWalletSyncState.SYNCED,
  [ShopeeWalletSyncOutcome.BEFORE_FILE_LINE]: ShopeeWalletSyncState.BEFORE_FILE_LINE,
  [ShopeeWalletSyncOutcome.NOT_MAPPED]: ShopeeWalletSyncState.NOT_MAPPED,
  [ShopeeWalletSyncOutcome.SKIPPED]: ShopeeWalletSyncState.SKIPPED,
};

async function answerState(req: ShopeeWalletSyncStateRequest) {
  settlement.stateAsks.push({ teamId: req.teamId, shopId: req.shopId, ids: req.rows.map((row) => row.transactionId) });
  if (settlement.stateFailsOn.includes(settlement.stateAsks.length)) {
    throw STATE_READ_FAULT();
  }

  return create(ShopeeWalletSyncStateResponseSchema, {
    items: req.rows.map((row) => ({
      transactionId: row.transactionId,
      state: settlement.states[row.transactionId] ?? ShopeeWalletSyncState.SYNCABLE,
    })),
    fileLineAt: 0n,
  });
}

async function answerSync(req: ShopeeWalletSyncRequest) {
  settlement.syncs.push({
    teamId: req.teamId,
    shopId: req.shopId,
    transactions: req.transactions.map((t) => ({
      transactionId: t.transactionId,
      transactionType: t.transactionType,
      status: t.status,
      flow: t.flow,
      amount: t.amount,
      createdAt: t.createdAt,
      orderSn: t.orderSn,
      title: t.title,
      description: t.description,
    })),
  });
  if (settlement.syncFailsFrom > 0 && settlement.syncs.length >= settlement.syncFailsFrom) {
    throw new ConnectError("the settlement importer did not answer", Code.Unavailable);
  }

  const results = req.transactions.map((t) => {
    const id = t.transactionId;
    const known = OUTCOME_OF_STATE[settlement.states[id] ?? ShopeeWalletSyncState.SYNCABLE];
    const set = known === undefined ? settlement.outcomes[id] : undefined;
    const outcome = known ?? set?.outcome ?? ShopeeWalletSyncOutcome.POSTED;
    const next = STATE_OF_OUTCOME[outcome];

    if (next !== undefined) {
      // A new object: the story's own table stays as it was for the next story.
      settlement.states = { ...settlement.states, [id]: next };
    }

    return { transactionId: id, outcome, orderId: 0n, message: set?.message ?? "" };
  });

  return create(ShopeeWalletSyncResponseSchema, { results, uploadedFileId: 1n, fileLineAt: 0n });
}

/** A `beforeEach`: our settlement says `states` of the rows, a sync answers `outcomes` for syncable ones; nothing
 *  recorded yet, nothing failing. */
export function settling(states: Record<string, ShopeeWalletSyncState> = MARKED, outcomes: typeof settlement.outcomes = {}) {
  return () => {
    settlement.states = { ...states };
    settlement.outcomes = { ...outcomes };
    settlement.stateAsks = [];
    settlement.syncs = [];
    settlement.syncFailsFrom = 0;
    settlement.stateFailsOn = [];

    const s = spyOn(settlementImporterClient, "shopeeWalletSyncState").mockImplementation(((req: ShopeeWalletSyncStateRequest) =>
      answerState(req)) as never);
    const y = spyOn(settlementImporterClient, "shopeeWalletSync").mockImplementation(((req: ShopeeWalletSyncRequest) => answerSync(req)) as never);

    return () => {
      s.mockRestore();
      y.mockRestore();
    };
  };
}
