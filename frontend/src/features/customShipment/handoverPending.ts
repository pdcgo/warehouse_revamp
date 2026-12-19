import type { PendingList, PendingPart } from "../pending/registry";

// SERAHKAN'S COST, LEFT EMPTY, IS SENT AS 0 — what the screen was asked to do, against the written business rule that the
// warehouse's cost is typed at the handover and an empty field refused. Said on the field
// (a-conflict-with-a-business-decision-is-said-in-its-mark).
export type PendingId = "handoverCost";

const PARTS: PendingPart<PendingId>[] = [{ id: "handoverCost", kind: "derived", conflict: true }];

/** The handover dialog's one mark; its copy is `customShipment.pending.handoverCost`. */
export const HANDOVER_PENDING: PendingList<PendingId> = { ns: "customShipment", parts: PARTS };
