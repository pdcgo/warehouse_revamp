import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT TERIMA TRANSFER SHOWS AHEAD OF ITS BACKEND — one entry (features/pending).
//
// A restock's accept keeps two photos: the broken units' and the courier's slip. WarehouseTransferAccept has no field for
// either, so on a transfer they are picked and shown here, and not sent.

/** One part nothing keeps yet. The id is also its i18n key (`warehouseTransfer.accept.pending.<id>`). */
export type PendingId = "photos";

const PARTS: PendingPart<PendingId>[] = [{ id: "photos", kind: "dropped" }];

/** What the marks and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_ACCEPT_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer.accept", parts: PARTS };
