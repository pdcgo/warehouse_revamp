import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// THE ROOT TEAM REACHES EVERY TEAM FROM ITS OWN SCREENS — the pure half of the scope (./RootTeamScope.tsx), kept free of
// React so the menu (layouts/nav.ts) and a unit test read the same answer.
//
// WHO — Root and the System Administrator, standing in the ROOT team: the two roles that pass every team's scope on the
// server (root-can-do-anything). The admin team (TEAM_TYPE_ADMIN) only monitors, and is not one of them
// (the-root-team-picks-a-selling-team-to-manage-its-products, its *who* row, settled by the accept).
//
// THE PICK — the team the root team acts in — rides the address as `?team=<id>` (a-lists-filters-live-in-the-url), on
// every screen of the scope: the list, the archive, a record's page, its form. `withTeamPick` is how a link keeps it.

/** The query-string key the picked team rides in — the Inventory page's warehouse pick is `warehouse`, this is `team`. */
export const TEAM_PICK_KEY = "team";

/** Root or the System Administrator, standing in the root team — who manages another team's records from there. */
export function actsForEveryTeam(teamType: TeamType | undefined, role: Role | undefined): boolean {
  return teamType === TeamType.ROOT && (role === Role.ROOT || role === Role.ADMINISTRATOR);
}

/** The pick in a query string — a team id, or 0n when there is none (or it is not one: idCodec reads digits only). */
export function teamPickIn(search: string): bigint {
  const raw = new URLSearchParams(search).get(TEAM_PICK_KEY);

  return raw !== null && /^\d+$/.test(raw) ? BigInt(raw) : 0n;
}

/**
 * `path` with the pick in its query — merged into a query it already has, never doubled — or `path` itself when there
 * is no pick (0n): every team but the root team, and the root team before a pick, get their links exactly as written.
 */
export function withTeamPick(path: string, teamId: bigint): string {
  if (teamId <= 0n) {
    return path;
  }

  const at = path.indexOf("?");
  const pathname = at < 0 ? path : path.slice(0, at);
  const params = new URLSearchParams(at < 0 ? "" : path.slice(at + 1));
  params.set(TEAM_PICK_KEY, teamId.toString());

  return `${pathname}?${params.toString()}`;
}
