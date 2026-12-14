import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE PRINT PAGE DOES THE LONG WAY ROUND — one entry, the mark on the preview (features/pending).
//
// Every label on the preview is the seller's own file, read through OrderLabels with that one order — the order page's
// viewer read, which records nothing — and drawn here (labelFile.ts). There is no read of many orders' files at once,
// so a print of fifty orders is fifty reads, three at a time. What is shown is true; it arrives slower than it will
// (an-interim-read-is-marked).

/** One part read the long way. The id is also its i18n key (`printReceipts.pending.<id>`). */
export type PendingId = "labelRead";

const PARTS: PendingPart<PendingId>[] = [{ id: "labelRead", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const PRINT_RECEIPTS_PENDING: PendingList<PendingId> = { ns: "printReceipts", parts: PARTS };
