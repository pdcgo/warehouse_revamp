import { LABELS_MAX_SOURCES } from "../labels/labelSet";

// WHERE CETAK LABEL PRINTS THESE RESTOCKS — the labels' one address, for one restock or several
// (the-labels-have-one-address, labels-print-several-restocks): `/inventories/restock/labels?ids=503,502`, read back by
// the page as its list. Every way in builds it here — a restock's Cetak, the list's ticked restocks
// (the-list-prints-the-ticked-restocks), the page itself as restocks go on and off, and the old `/:id/labels` redirect.
// The page drops an id that is not a whole number, so a string from a URL is passed as it is.
//
// A SUPPLIER'S RESHIPPING PRINTS WITH THEM — it stands in the same list and is ticked the same, and has a number of its own
// that a restock may have too: `?ids=503,in-902`.
export function labelsPath(ids: (bigint | string)[]): string {
  return `/inventories/restock/labels?ids=${ids.join(",")}`;
}

/** AT MOST 50 RESTOCKS A PRINT (at-most-fifty-restocks-a-print) — the page and the list both stop here. */
export const LABELS_MAX_RESTOCKS = LABELS_MAX_SOURCES;

/** What a reshipping's id starts with on the print. */
export const INBOUND_LABEL_PREFIX = "in-";

/** A reshipping, as the print names it. */
export const inboundLabelId = (parcelId: bigint): string => `${INBOUND_LABEL_PREFIX}${parcelId}`;

/** The reshipping a print's id names — null for a restock's. */
export const inboundOfLabel = (id: string): bigint | null =>
  id.startsWith(INBOUND_LABEL_PREFIX) ? BigInt(id.slice(INBOUND_LABEL_PREFIX.length)) : null;
