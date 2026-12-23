import type { PendingList, PendingPart } from "../pending/registry";

// TANDAI TIBA OF A RESHIPPING ASKS WHAT A RESTOCK'S DOES, and the parcel keeps the courier's charge and its note — not the
// slip's photo, which has nowhere to go yet.
export type PendingId = "arrivePhoto";

const PARTS: PendingPart<PendingId>[] = [{ id: "arrivePhoto", kind: "dropped" }];

/** The dialog's one mark; its copy is `customShipment.pending.arrivePhoto`. */
export const ARRIVE_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
