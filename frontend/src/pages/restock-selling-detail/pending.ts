import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT A RESTOCK'S PAGE CANNOT DO YET. The list shrinks by one entry each time something behind it lands. In the order
// they sit on the page — the number on a badge is its position here.
//
// ⚠ THE LIST IS EMPTY (2026-12-09). `NotImplementedSummary` renders nothing for an empty list; the file and the summary
// mount stay so the next part built ahead of the system is one entry here (rack-detail's list and the order form's
// are the precedent).

/**
 * One unwired part of the page. The id is also its i18n key (`restock.detail.pending.<id>`). `never` while the list is
 * empty: no control can mark itself against an id nobody declared.
 */
export type PendingId = never;

const PARTS: PendingPart<PendingId>[] = [
  // (The cancel check carried a `missing` mark, `cancelReview`, while the cancel dialog warned *"Pembatalan restok akan
  // diperiksa"* and nothing checked a cancel — gone with the warning: a cancel is just a cancel, nobody reviews one
  // (owner, 2026-12-09, the 🔄 on a-restock-cancel-warns-it-will-be-checked).)
  // (The broken units' photo and the courier's slip were samples here until Terima kept them — they are the restock's own
  // now, read through RestockDoorPhotos: the-detail-pages-show-the-broken-photo,
  // the-detail-pages-show-the-slip-and-the-broken-rack.)
  // (The warehouse's note had no field until the receiving warehouse's own note was kept — read here with its writer and
  // time: the-warehouse-writes-its-own-note.)
];

/** What the badges and the summary on this page read. `ns` is where its copy lives. */
export const RESTOCK_SELLING_DETAIL_PENDING: PendingList<PendingId> = { ns: "restock.detail", parts: PARTS };
