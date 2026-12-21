import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT CETAK LABEL DOES THE LONG WAY ROUND FOR TRANSFERS — one entry (features/pending).
//
// The restocks' labels are one read of every restock on the print (RestockRequestByIds). A transfer has no such read: each is
// asked by its own WarehouseTransferDetail, and its racks' codes by the warehouse's own list (useTransferLabelSets). True and
// working — a call per transfer (an-interim-read-is-marked).

/** One part done the long way. The id is also its i18n key (`warehouseTransfer.labels.pending.<id>`). */
export type PendingId = "oneByOne";

const PARTS: PendingPart<PendingId>[] = [{ id: "oneByOne", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_LABELS_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer.labels", parts: PARTS };
