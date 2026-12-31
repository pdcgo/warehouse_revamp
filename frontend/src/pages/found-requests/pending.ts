import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE FOUND STOCK LIST READS THE LONG WAY.
//
//   stats   no read counts the waiting founds by where they came from — the waiting ones are read, up to 200, and counted here
export type PendingId = "stats";

const PARTS: PendingPart<PendingId>[] = [{ id: "stats", kind: "interim" }];

/** What the badge and the summary on this screen read; its copy is `foundRequest.pending.<id>`. */
export const FOUND_PENDING: PendingList<PendingId> = { ns: "foundRequest", parts: PARTS };
