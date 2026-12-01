import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S ORDER LIST CANNOT DO YET — one part (the-packed-step-is-shown-ahead-of-its-status).
//
// SELESAI DIKEMAS (owner: *"perlu 1 status untuk dikemas, kasih saja sebagai warning — selesai dikemas"*): the crew's old
// step between picking and the handover — the parcel boxed, its label on, waiting for the courier. Orders have no such
// status, so the tab stands between Sudah diambil and Sudah diserahkan, switched off, with its ⚠: a packed parcel is
// still counted under Sudah diambil, and nothing moves an order into it.
//
// ⚠ AGAINST A WRITTEN BUSINESS DECISION (a-conflict-with-a-business-decision-is-said-in-its-mark): the business status
// diagram has no packed status — packing happens, but the order goes from picked straight to shipping.

/** One unwired part of the screen. The id is also its i18n key (`warehouseOrders.pending.<id>`). */
export type PendingId = "packed";

const PARTS: PendingPart<PendingId>[] = [{ id: "packed", kind: "missing", conflict: true }];

export const WAREHOUSE_ORDERS_PENDING: PendingList<PendingId> = { ns: "warehouseOrders", parts: PARTS };
