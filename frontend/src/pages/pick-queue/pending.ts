import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S ORDER LIST CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position
// in this array.

/** One unwired part of the screen. The id is also its i18n key (`warehouseOrders.pending.<id>`). */
export type PendingId = "picked" | "dateType" | "deadline";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ THE STATUS `picked` (Pengemasan) IS ON THE SCREENS ALONE. This branch took frada's screens without their server, so:
  //
  //   → picked                    refused: the enum has no such value here (Daftar Ambil's Sudah Diambil, and the Pengemasan tab's own read)
  //   pending → packed            refused: not in `orderMoves` (Daftar Ambil's Selesai Dikemas and Paksa Selesai Dikemas from Perlu konfirmasi)
  //   `seen_statuses`             ignored: an order somebody else moved meanwhile is not refused
  //
  // TO WIRE IT, either way: take `proto/`, `backend/` and `docs/` of frada's a114e8ed and adapt them (its migration is
  // selling_service 00066), or write it here. Until then `src/gen/warehouse/selling/v1/` is ahead of `proto/` — a
  // `buf generate` on this branch takes the status away from the screens.
  { id: "picked", kind: "dropped" },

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
