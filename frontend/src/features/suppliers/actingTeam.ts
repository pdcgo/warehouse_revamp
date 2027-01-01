import type { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import type { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { managesEveryTeamsSuppliers } from "../../lib/roles";

// WHICH TEAM A SUPPLIER'S READ OR WRITE IS SENT AS (the-admin-team-manages-every-teams-suppliers, *the server* row and
// #569's ⚠ *one helper picks the acting team for every read and write on a record*; the precedent is the orders'
// `actingTeamFor`, features/orders/actingTeam.ts).
//
// For whoever manages every selling team's suppliers — the admin team's Owner and Admin, the root team's Root and
// Administrator (managesEveryTeamsSuppliers): the team that KEEPS the supplier. The admin team's roles pass the supplier
// writes on a SELLING team's scope only, and one supplier's reads are refused when sent with the admin team's own id;
// Root and the Administrator pass anywhere (their bypass), and the supplier's own team is still the one its rows live in.
// For everybody else: the reader's own team, as every supplier screen has always sent it.
//
// The admin team's pages (pages/admin-suppliers) route every read of one supplier and every write through this — the
// list's row menu, Tambah Pemasok's picked team, Kelola Toko, and the supplier page (whose `?team=` is that team).

/** The reader, as the team context holds it — its id, its type and its role there. */
export interface SupplierReader {
  teamId: bigint;
  teamType: TeamType;
  role?: Role;
}

/** The team a supplier's read or write is sent as: the supplier's own team for its managers, else the reader's. */
export function supplierActingTeam(
  current: SupplierReader | null | undefined,
  supplier: { teamId: bigint },
): bigint | undefined {
  if (!current) {
    return undefined;
  }

  return managesEveryTeamsSuppliers(current.teamType, current.role) ? supplier.teamId : current.teamId;
}
