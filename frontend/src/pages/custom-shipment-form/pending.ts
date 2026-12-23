import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT PAKET BARU CANNOT KEEP YET:
//
//   noFreight   *Tanpa ongkir* has no word of its own on the wire — the parcel is saved as the warehouse's to pay. It also
//               goes against the written rule that a parcel's courier is paid one of two ways
//               ⚠ OPEN: it is a parcel whose freight is 0, so it has no account to name. Whether one can be created without an
//               account is still to be asked; if the account stays required, this choice leaves the form
export type PendingId = "noFreight";

const PARTS: PendingPart<PendingId>[] = [{ id: "noFreight", kind: "dropped", conflict: true }];

/** What the mark and the summary on this screen read; its copy is `customShipment.pending.<id>`. */
export const CUSTOM_SHIPMENT_FORM_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
