import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S ORDER LIST CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position
// in this array.

/** One unwired part of the screen. The id is also its i18n key (`warehouseOrders.pending.<id>`). */
export type PendingId = "dateType" | "deadline";

// The status `picked` (Pengemasan) is on the server since #575 (selling 00066, frada's a114e8ed adapted): → picked,
// pending → packed confirmed on the way, and `seen_statuses` are served — no mark left for it here.
const PARTS: PendingPart<PendingId>[] = [
  // ⚠ TWO OF THE DATE FILTER'S TYPES (dateTypes.ts) HAVE NO `OrderDateField`: the day an order entered Pengemasan, and the
  // day it was cancelled. TO ASK FOR: `ENTERED_PICKED` and `ENTERED_CANCEL`, read from the timeline as the five there are.
  // Until then a window on one of them is not sent, so the list is not narrowed by another date instead.
  { id: "dateType", kind: "dropped" },

  // ⚠ NO DEADLINE FILTER IN `OrderListFilter`. TO ASK FOR: one of three, on `platform_shipment_deadline` of the orders whose
  // clock still runs (features/orders/deadline.ts, `orderDeadline`) — past now · the rest of today, Asia/Jakarta · from
  // tomorrow on. An order with no deadline is under none of them. The list, its count and the export read it alike.
  { id: "deadline", kind: "dropped" },
];

/** What the badges and the summary on this screen read. */
export const WAREHOUSE_ORDERS_PENDING: PendingList<PendingId> = { ns: "warehouseOrders", parts: PARTS };
