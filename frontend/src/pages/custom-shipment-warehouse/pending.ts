import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S PARCEL LIST CANNOT DO YET.
//
//   teamFilter   the list read takes no owner team, so a pick narrows nothing
//   stats        no read counts the parcels still to process — each card counts one status's rows, a call per card
export type PendingId = "teamFilter" | "stats";

const PARTS: PendingPart<PendingId>[] = [
  { id: "teamFilter", kind: "dropped" },
  { id: "stats", kind: "interim" },
];

/** What the badges and the summary on this screen read; its copy is `customShipment.pending.<id>`. */
export const CUSTOM_SHIPMENT_WAREHOUSE_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
