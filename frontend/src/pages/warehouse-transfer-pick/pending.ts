import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE TRANSFERS' PICK LIST DOES THE LONG WAY ROUND — one entry, the mark under the list's button (features/pending).
//
// The orders' pick list is one read of every order asked for and one status change for every one ticked. A transfer has
// neither yet: each is read by its own WarehouseTransferDetail and marked by its own WarehouseTransferProcess
// (useTransferPicks, useProcessWarehouseTransfers). True and working — a call per transfer (an-interim-read-is-marked).

/** One part done the long way. The id is also its i18n key (`warehouseTransfer.pick.pending.<id>`). */
export type PendingId = "oneByOne";

const PARTS: PendingPart<PendingId>[] = [{ id: "oneByOne", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_PICK_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer.pick", parts: PARTS };
