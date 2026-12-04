import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";

// WHO MANAGES THE APPS — the one rule of the Apps screen the client keeps (root-publishes-apps-and-the-teams-download-
// them, *who manages*): the root team's ROOT, and nobody else — not the root team's Administrator, not Root acting inside
// another team. It decides what the page DRAWS (Tambah Aplikasi, the ticks, the uploader column, the row's ⋯, a version's
// Hapus); the server refuses every write to anyone else on its own (app_service: each write handler refuses any role
// but Root).
//
// WHO SEES WHICH APP is the server's alone: AppList answers by the scoped team's type (docs/services/app_service/rpc.md
// *Who sees what*), so the page lists what it is given and never filters it a second time.

/** The team types an app can be shown to — the form's ticks, in this order (app.proto's `show_to`: 1, 3, 4). */
export const SHOW_TO_TYPES: readonly TeamType[] = [TeamType.ROOT, TeamType.SELLING, TeamType.WAREHOUSE];

/** Root in the root team — Root's page: the add, the ticks, the uploader, the row menu, a version's delete. */
export function canManageApps(teamType: TeamType | undefined, role: Role | undefined): boolean {
  return teamType === TeamType.ROOT && role === Role.ROOT;
}
