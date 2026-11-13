import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE INBOUND LIST CANNOT DO YET — see `features/pending` for the four kinds and why a badge's number is its
// position in this list.

/** One unwired part. The id is also its i18n key (`stock.restockList.pending.<id>`). */
export type InboundPendingId = "proof";

const PARTS: PendingPart<InboundPendingId>[] = [
  // Mark Arrived's photo of the courier's note is picked but never sent: stock_service has no upload contract yet, so
  // RestockArrive goes without `image_of_proof_url`.
  { id: "proof", kind: "dropped" },
];

export const RESTOCK_INBOUND_PENDING: PendingList<InboundPendingId> = { ns: "stock.restockList", parts: PARTS };
