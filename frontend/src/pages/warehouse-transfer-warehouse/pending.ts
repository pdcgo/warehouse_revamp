import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S TRANSFER LIST READS THE LONG WAY ROUND — one entry, the mark by the count cards (features/pending).
//
// Each card's figure is the LIST's own total for one status: the list is asked once per card, for a single row, and only
// its total is read (useWarehouseTransferCount). True, and always fresh — but a call per card, and it stands on the list
// giving a total at all. The cards need a read of their own, counting per status in one answer
// (an-interim-read-is-marked).

/** One part read the long way. The id is also its i18n key (`warehouseTransfer.pending.<id>`). */
export type PendingId = "summaryCount";

const PARTS: PendingPart<PendingId>[] = [{ id: "summaryCount", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_LIST_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer", parts: PARTS };
