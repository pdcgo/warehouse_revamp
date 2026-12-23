import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT CETAK LABEL DOES THE LONG WAY ROUND — one entry, and only for the reshippings on the print: the restocks are one read
// together, a reshipping is asked by its own CustomShipmentDetail, its racks' codes by the warehouse's list
// (an-interim-read-is-marked).
export type PendingId = "oneByOne";

const PARTS: PendingPart<PendingId>[] = [{ id: "oneByOne", kind: "interim" }];

/** Its copy is `restock.labels.pending.<id>`; drawn only while a reshipping is on the print. */
export const RESTOCK_LABELS_PENDING: PendingList<PendingId> = { ns: "restock.labels", parts: PARTS };
