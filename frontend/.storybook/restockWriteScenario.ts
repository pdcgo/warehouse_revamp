// WHICH RESTOCK WRITE A SAVE CALLED, in Storybook — recorded by restockStub.ts and reset with it:
//   writes  each RestockRequestUpdate (the edit form, the whole restock — it carries no note since backlog #218) and
//           RestockRequestNoteAdd (a note added to the restock's timeline) the stub took, in order, with the team, the
//           restock and — for an add — the note AS SENT. A story pins that the edit form sends no note, and what an add
//           sends (the trimmed words). RestockRequestCreate is recorded too (#561): its team, its kind, its paying account,
//           each line's product, count and unit price, and its note AS SENT — *Buat Batch*'s stories pin that the form
//           raises a created batch with no account and each line's typed unit price.
//
// ⚠ ITS OWN MODULE (as sessionScenario.ts): a story imports it, and importing stubTransport.ts would pull the whole stub
// into `npm run typecheck`.

import type { RestockKind } from "../src/gen/warehouse/inventory/v1/restock_request_pb";

export type RestockWrite =
  | { rpc: "RestockRequestUpdate"; teamId: bigint; requestId: bigint }
  | { rpc: "RestockRequestNoteAdd"; teamId: bigint; requestId: bigint; note: string }
  | {
      rpc: "RestockRequestCreate";
      teamId: bigint;
      kind: RestockKind;
      financeAccountId: bigint;
      items: { productId: bigint; count: bigint; priceUnit: number }[];
      note: string;
    };

export const restockWriteScenario: {
  writes: RestockWrite[];
  /** Each RestockRequestCancel, as sent — a story pins a created batch's cancel sends `moneyReturned` false. */
  cancels: { teamId: bigint; requestId: bigint; moneyReturned: boolean }[];
} = { writes: [], cancels: [] };

export function resetRestockWriteScenario() {
  restockWriteScenario.writes = [];
  restockWriteScenario.cancels = [];
}
