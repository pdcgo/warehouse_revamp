// WHICH RESTOCK WRITE A SAVE CALLED, in Storybook — recorded by restockStub.ts and reset with it:
//   writes  each RestockRequestUpdate (the edit form, the whole restock — it carries no note since backlog #218) and
//           RestockRequestNoteAdd (a note added to the restock's timeline) the stub took, in order, with the team, the
//           restock and — for an add — the note AS SENT. A story pins that the edit form sends no note, and what an add
//           sends (the trimmed words).
//
// ⚠ ITS OWN MODULE (as sessionScenario.ts): a story imports it, and importing stubTransport.ts would pull the whole stub
// into `npm run typecheck`.

export type RestockWrite =
  | { rpc: "RestockRequestUpdate"; teamId: bigint; requestId: bigint }
  | { rpc: "RestockRequestNoteAdd"; teamId: bigint; requestId: bigint; note: string };

export const restockWriteScenario: { writes: RestockWrite[] } = { writes: [] };

export function resetRestockWriteScenario() {
  restockWriteScenario.writes = [];
}
