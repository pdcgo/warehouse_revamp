import { type RestockRequest, RestockKind } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import type { CurrentTeam } from "../team/TeamContext";

// CREATE BATCH'S TWO RULES (the-selling-owner-creates-a-batch) — who may, and what a line claims back first — each ONE pure
// function, so the screens cannot disagree and the server (#560) mirrors them line for line. No React here: the unit test
// reads them without the app around them.

/**
 * WHO MAY CREATE A BATCH — the selling team's Owner and up (owner, 2026-12-28: *"i mean selling owner and up"*): the Owner,
 * Root and the System Administrator; never the selling Admin or CS, never the warehouse, never the admin team (it holds no
 * selling policy), never a monitored team. Its cost rests on the Owner's word alone — no payment and no invoice behind it —
 * which is why only the Owner may. ⚠ UX only — the server's policy is the boundary.
 */
export function canCreateBatch(current: CurrentTeam | null | undefined): boolean {
  // A monitored team writes nothing — canWrite's own rule (TeamContext), read here without the context.
  if (!current || current.readOnly) return false;

  switch (current.role) {
    case Role.SELLING_OWNER:
    case Role.ROOT:
    case Role.ADMINISTRATOR:
      return true;

    default:
      return false;
  }
}

/**
 * IS THIS RESTOCK A CREATED BATCH — the server's kind on every restock read (`RestockRequest.kind`, #560): a created batch
 * names no paying account and has no parcel, its lines are priced per unit, and the acts the server refuses on it
 * (Tandai Tiba, Tandai Hilang, Catat Resolusi, a courier's charge at Terima) are not offered.
 */
export function isCreatedBatch(request: Pick<RestockRequest, "kind"> | null | undefined): boolean {
  return request?.kind === RestockKind.CREATE_BATCH;
}

/**
 * WHAT A CREATED BATCH'S LINE CLAIMS BACK FIRST (point 7, A) — at Terima the created units first claim the team's open lost
 * units of that product in that warehouse, oldest first, back into each loss's own batch
 * (a-surplus-claims-the-oldest-loss-first); only the units left over mint the new batch. Negative figures read as 0.
 */
export function lossClaim(count: number, lost: number): { claimed: number; rest: number } {
  const units = Math.max(count, 0);
  const claimed = Math.min(units, Math.max(lost, 0));

  return { claimed, rest: units - claimed };
}
