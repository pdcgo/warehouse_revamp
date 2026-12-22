import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE SELLING TRANSFER LIST DOES THE LONG WAY ROUND (features/pending).
//
// sellingStat — the Statistik panel's figures are counted from the rows on the page shown (transferSummaryOf), as the
// owner asked: true for that page, not for the whole filter. The panel needs a statistics read of its own, counting per
// status in one answer (an-interim-read-is-marked, the-transfer-statistics-count-this-page).

/** One part done the long way. The id is also its i18n key (`warehouseTransfer.pending.<id>`). */
export type PendingId = "sellingStat";

const PARTS: PendingPart<PendingId>[] = [{ id: "sellingStat", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const WAREHOUSE_TRANSFER_SELLING_PENDING: PendingList<PendingId> = { ns: "warehouseTransfer", parts: PARTS };
