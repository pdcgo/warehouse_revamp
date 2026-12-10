import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE RESTOCK LIST CANNOT DO YET. The list itself is real, and so are its courier filter, its statistics and its
// export. The list shrinks by one entry each time something behind it lands.

/**
 * One unwired part of the page. The id is also its i18n key (`restock.selling.pending.<id>`). `never` while the list is
 * empty: no control can mark itself against an id nobody declared.
 */
export type PendingId = never;

// In the order they sit on the screen — the number on a badge is its position here.
// ⚠ THE LIST IS EMPTY (2026-12-09). `NotImplementedSummary` renders nothing for an empty list; the file and the summary
// mount stay so the next part built ahead of the system is one entry here (rack-detail's list and the order form's
// are the precedent).
const PARTS: PendingPart<PendingId>[] = [
  // (Ekspor carried a `dropped` mark — its click thrown away with a toast — until RestockRequestExport wrote the list as a
  // file, the-restock-list-exports-and-filters-by-courier.)
  // (The courier filter carried a `dropped` mark until the list could ask for it: `RestockRequestListFilter.shipment_id`,
  // the-restock-list-exports-and-filters-by-courier.)
  // (The statistics' cards and Rincian's value per paying account carried two `sample` marks, `summary` and `payments`,
  // until RestockSellingStat counted them — through the list's own predicate, so they follow every filter.)
  // (The cancel check carried a `missing` mark, `cancelReview`, while the cancel dialog warned *"Pembatalan restok akan
  // diperiksa"* and nothing checked a cancel — gone with the warning: a cancel is just a cancel, nobody reviews one
  // (owner, 2026-12-09, the 🔄 on a-restock-cancel-warns-it-will-be-checked).)
  // (The notes dialog — the-list-opens-the-notes-in-a-dialog — carried a mark for the warehouse's note until it was kept:
  // read there now with its writer and time, the-warehouse-writes-its-own-note.)
];

/** What the badges and the summary on this page read. `ns` is where its copy lives. */
export const RESTOCK_SELLING_PENDING: PendingList<PendingId> = { ns: "restock.selling", parts: PARTS };
