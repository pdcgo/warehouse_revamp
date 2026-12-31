import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S ORDER LIST CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position
// in this array.

/**
 * One unwired part of the screen. The id is also its i18n key (`warehouseOrders.pending.<id>`). `never` while the list is
 * empty: no control can mark itself against an id nobody declared.
 */
export type PendingId = never;

// ⚠ THE LIST IS EMPTY (2026-12-31, #576). `NotImplementedSummary` renders nothing for an empty list; the file and the
// summary mount stay so the next part built ahead of the system is one entry here (restock-selling's list is the
// precedent).
const PARTS: PendingPart<PendingId>[] = [
  // (The status `picked` (Pengemasan) carried a mark until it was on the server — #575, selling 00066, frada's a114e8ed
  // adapted: → picked, pending → packed confirmed on the way, and `seen_statuses` served.)
  // (Two of the date filter's types, Pengemasan and Dibatalkan, carried a `dropped` mark, `dateType`, until
  // `OrderDateField` gained `ENTERED_PICKED` and `ENTERED_CANCEL`, read off the timeline as the other five — #576,
  // the-warehouse-lists-date-has-a-type-per-status.)
  // (The ship-by deadline filter carried a `dropped` mark, `deadline`, until `OrderListFilter.shipment_deadline` narrowed
  // the list, its count and Ekspor alike — #576, the-warehouse-list-filters-by-ship-by-deadline.)
];

/** What the badges and the summary on this screen read. */
export const WAREHOUSE_ORDERS_PENDING: PendingList<PendingId> = { ns: "warehouseOrders", parts: PARTS };
