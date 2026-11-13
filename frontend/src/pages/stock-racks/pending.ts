import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE RACK SCREEN CANNOT DO YET — see `features/pending` for the four kinds.

/** One unwired part. The id is also its i18n key (`stock.racks.pending.<id>`). */
export type RacksPendingId = "image";

const PARTS: PendingPart<RacksPendingId>[] = [
  // rack_flow.md lets a rack carry a picture and change it, but no upload contract exists — the file is chosen and
  // then thrown away; `image_url` stays what it was.
  { id: "image", kind: "dropped" },
];

export const RACKS_PENDING: PendingList<RacksPendingId> = { ns: "stock.racks", parts: PARTS };
