import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT KIRIM ULANG CANNOT KEEP YET — the reshipping's parcel carries ONE supplier, and only one a line of the restock
// names (RestockResolutionCreate's `reshipping.supplier_id`):
//
//   store   the main supplier's store is picked (held to the stores the restock names) and not sent — the parcel
//           keeps the supplier alone
export type PendingId = "store";

const PARTS: PendingPart<PendingId>[] = [{ id: "store", kind: "dropped" }];

/** What the marks and the summary on this screen read; its copy is `restockResolution.form.pending.<id>`. */
export const RESHIPPING_PENDING: PendingList<PendingId> = { ns: "restockResolution.form", parts: PARTS };
