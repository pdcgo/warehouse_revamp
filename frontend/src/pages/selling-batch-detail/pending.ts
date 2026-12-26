import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT A SELLING TEAM'S BATCH PAGE CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position
// in this array. The warehouse's batch page has one read for the batch (BatchDetail) and one for its ledger; the team that
// owns the batch reads its product's batches and its product's ledger, and keeps this batch's.

/** One unwired part of the screen. The id is also its i18n key (`sellingBatchDetail.pending.<id>`). */
export type PendingId = "batchRead" | "figureValues" | "historyRead" | "record";

const PARTS: PendingPart<PendingId>[] = [
  // True and working, read the long way: the product's batches in one page, this one picked out — the address carries
  // the product (`?product=`), which the list's link puts there.
  { id: "batchRead", kind: "interim" },
  // Rusak, Hilang and Terpakai show their units, no Rp under them: what each was worth comes from the batch's own rows,
  // which this read does not carry — never units × today's price (a-late-cost-is-an-expense-not-a-revaluation).
  { id: "figureValues", kind: "missing" },
  // The product's newest movements in the batch's warehouse, this batch's kept — an older one past them is not listed.
  { id: "historyRead", kind: "interim" },
  // ⚠ NOT ON SCREEN. A movement comes with no word of the restock, order or transfer behind it, so Riwayat says what
  // happened and not which record did it. The rows name and open it the day they carry one (MovementRow.record).
  { id: "record", kind: "missing" },
];

/** What the badges and the summary on a selling team's batch page read. */
export const SELLING_BATCH_DETAIL_PENDING: PendingList<PendingId> = { ns: "sellingBatchDetail", parts: PARTS };
