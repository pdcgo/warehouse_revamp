import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT A BATCH'S PAGE CANNOT SHOW YET — in ONE list (features/pending). The number on a badge is the position in this
// array.

/** One unwired part of the page. The id is also its i18n key (`batchDetail.pending.<id>`). */
export type PendingId = "record";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ NOT ON SCREEN. A movement comes with no word of the restock, order or transfer behind it, so Riwayat says what
  // happened and not which record did it. The rows name and open it the day they carry one (MovementRow.record).
  { id: "record", kind: "missing" },
];

/** What the badges and the summary on a batch's page read. */
export const BATCH_DETAIL_PENDING: PendingList<PendingId> = { ns: "batchDetail", parts: PARTS };
