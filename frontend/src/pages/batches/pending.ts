import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S BATCH LIST CANNOT DO YET — in ONE list (features/pending).

/** One unwired part of the screen. The id is also its i18n key (`batches.pending.<id>`). */
export type PendingId = "search";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ The box offers a batch's number and its product, and the read narrows by the restock's number and its resi alone
  // (BatchList) — so typing either of the two finds nothing. The rows already mark both, for the day the read takes them.
  { id: "search", kind: "dropped" },
];

/** What the badge and the summary on the Batch list read. */
export const BATCHES_PENDING: PendingList<PendingId> = { ns: "batches", parts: PARTS };
