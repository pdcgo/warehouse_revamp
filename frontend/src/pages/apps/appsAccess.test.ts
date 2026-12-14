import { describe, expect, it } from "vitest";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canManageApps } from "./appsAccess";

// WHO MANAGES (root-publishes-apps-and-the-teams-download-them, *who manages*, ⚠ my spec): Root in the root team only —
// the root team's Administrator does not, nor Root acting inside another team, nor the admin team.
describe("canManageApps", () => {
  it("lets the root team's Root manage", () => {
    expect(canManageApps(TeamType.ROOT, Role.ROOT)).toBe(true);
  });

  it.each([
    ["the root team's Administrator", TeamType.ROOT, Role.ADMINISTRATOR],
    ["Root acting inside a selling team", TeamType.SELLING, Role.ROOT],
    ["Root acting inside a warehouse", TeamType.WAREHOUSE, Role.ROOT],
    ["a selling team's owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a warehouse's owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["the admin team's owner", TeamType.ADMIN, Role.ADMIN_OWNER],
    ["no team yet", undefined, undefined],
  ])("refuses %s", (_who, teamType, role) => {
    expect(canManageApps(teamType, role)).toBe(false);
  });
});
