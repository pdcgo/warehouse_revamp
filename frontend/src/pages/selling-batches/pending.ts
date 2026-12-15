import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT A SELLING TEAM'S BATCH LIST CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position
// in this array. The list's read is OwnerBatchList, which narrows by warehouse only (and by product, which this list does
// not offer): the warehouse's own list's other filters, and its expiring count, are not in it — the count shows 0.

/** One unwired part of the screen. The id is also its i18n key (`sellingBatches.pending.<id>`). */
export type PendingId = "search" | "expiry" | "dateRange" | "expiringCount";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ THE VALUES ARE THROWN AWAY — the three filters are held in the URL as the warehouse list's are, and the list is not
  // narrowed by any of them.
  { id: "search", kind: "dropped" },
  { id: "expiry", kind: "dropped" },
  { id: "dateRange", kind: "dropped" },
  // The warehouse list's third card, *Kedaluwarsa ≤ 30 hari* — on the screen with a 0 standing in (owner: *"pasang, tapi 0
  // saja"*): the figure is not read yet.
  { id: "expiringCount", kind: "sample" },
];

/** What the badges and the summary on the selling team's Batch list read. */
export const SELLING_BATCHES_PENDING: PendingList<PendingId> = { ns: "sellingBatches", parts: PARTS };
