import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT TERIMA OF AN INBOUND PARCEL CANNOT KEEP YET — the page is the restock's and the transfer's count
// (features/receiving), and the parcel's receive takes less than that page asks:
//
//   racks    one rack per line — good units put on a second rack all go to the first
//   notes    the broken and the missing units' notes are typed and not sent
//   photos   the door's photos are shown and not kept
export type PendingId = "racks" | "notes" | "photos";

const PARTS: PendingPart<PendingId>[] = [
  { id: "racks", kind: "dropped" },
  { id: "notes", kind: "dropped" },
  { id: "photos", kind: "dropped" },
];

/** What the marks and the summary on this screen read; its copy is `customShipment.accept.pending.<id>`. */
export const CUSTOM_SHIPMENT_ACCEPT_PENDING: PendingList<PendingId> = { ns: "customShipment.accept", parts: PARTS };
