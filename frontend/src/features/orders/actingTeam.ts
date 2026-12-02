import { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// WHICH TEAM AN ORDER'S SELLING ACTION IS SENT AS (root-manages-every-teams-orders-from-the-root-team).
//
// Inside a selling or a warehouse team: the reader's own team, as every order write has always sent it. From the ROOT
// team: the ORDER's own selling team — Root and the Administrator manage any team's orders the way that team does,
// without switching into it. The server already lets them write in every team (root-can-do-anything) and stamps each
// such write as an override (an-override-is-stamped-in-every-service), so the record reads *by Root team*. The root
// team's own id would find no order: a write's order lookup is scoped to the order's two ends (`loadScopedOrder`).
//
// ⚠ THE SELLING SIDE ONLY. From the root team the acting team is the order's SELLING team, never its warehouse — so the
// order's actions are the selling team's (`rowActionsFor(…, "selling")`), and the warehouse's side of an order (pick,
// pack, accept a return) stays with the warehouse, reached through the switcher (the decision's build default).

/** The reader, as the team context holds it — its id and its type. */
export interface ReaderTeam {
  teamId: bigint;
  teamType: TeamType;
}

/** Whether the reader is the root team — every team's orders are managed from it, and New Order / Import pick the team. */
export function inRootTeam(current: ReaderTeam | null | undefined): boolean {
  return current?.teamType === TeamType.ROOT;
}

/** The team an order's action is sent as: from the root team the order's selling team, anywhere else the reader's own. */
export function actingTeamFor(
  current: ReaderTeam | null | undefined,
  order: { teamId: bigint },
): bigint | undefined {
  if (!current) {
    return undefined;
  }

  return inRootTeam(current) ? order.teamId : current.teamId;
}
