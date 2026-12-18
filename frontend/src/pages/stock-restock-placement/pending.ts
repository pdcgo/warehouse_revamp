import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE PLACEMENT PAGE CANNOT DO YET — see `features/pending` for the four kinds and why a badge's number is its
// position in this list.

/** One unwired part. The id is also its i18n key (`stock.placement.pending.<id>`). */
export type PlacementPendingId = "photo";

const PARTS: PendingPart<PlacementPendingId>[] = [
  // BrokenSlotPlacement carries an image_of_proof_url and the upload exists, but this page does not call it yet: the file
  // is picked and shown, and the request goes without a URL.
  { id: "photo", kind: "dropped" },
];

export const PLACEMENT_PENDING: PendingList<PlacementPendingId> = { ns: "stock.placement", parts: PARTS };
