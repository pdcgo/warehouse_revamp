import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE SELLING TEAM'S PARCEL LIST DOES THE LONG WAY ROUND (features/pending).
//
// sellingStat — the Statistik panel's figures are counted from the rows on the page shown (parcelSummaryOf): true for that
// page, not for the whole filter. The panel needs a statistics read of its own (an-interim-read-is-marked).

/** One part done the long way. The id is also its i18n key (`customShipment.pending.<id>`). */
export type PendingId = "sellingStat";

const PARTS: PendingPart<PendingId>[] = [{ id: "sellingStat", kind: "interim" }];

/** What the mark and the summary on this screen read. `ns` is where its copy lives. */
export const CUSTOM_SHIPMENT_SELLING_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
