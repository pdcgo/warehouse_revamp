import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S RESTOCK PAGE CANNOT DO YET — see `features/pending` for the four kinds and why a badge's number
// is its position in this list.

/** One unwired part. The id is also its i18n key (`stock.restockDetail.pending.<id>`). */
export type WarehouseDetailPendingId = "proof";

const PARTS: PendingPart<WarehouseDetailPendingId>[] = [
  // Mark Arrived's photo of the courier's note is picked but never sent: stock_service has no upload contract yet, so
  // RestockArrive goes without `image_of_proof_url`.
  { id: "proof", kind: "dropped" },
];

export const WAREHOUSE_DETAIL_PENDING: PendingList<WarehouseDetailPendingId> = { ns: "stock.restockDetail", parts: PARTS };
