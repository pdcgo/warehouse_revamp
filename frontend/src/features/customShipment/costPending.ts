import type { PendingList, PendingPart } from "../pending/registry";

// UBAH ONGKIR ASKS WHO PAYS, AND A CHANGED PAYER CANNOT BE SAVED YET — only the team's own account and cost can. So Simpan
// waits while the payer differs: money that did not move is never reported as moved. The written rule has the team pick the
// way when it creates the parcel.
export type PendingId = "payerChange";

const PARTS: PendingPart<PendingId>[] = [{ id: "payerChange", kind: "dropped", conflict: true }];

/** The dialog's one mark; its copy is `customShipment.pending.payerChange`. */
export const COST_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
