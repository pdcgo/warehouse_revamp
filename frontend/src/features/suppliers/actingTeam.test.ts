import { describe, expect, it } from "vitest";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { adminSupplierPath, supplierTeamOf } from "../../pages/admin-suppliers/paths";
import { supplierActingTeam } from "./actingTeam";

// WHICH TEAM A SUPPLIER'S READ OR WRITE IS SENT AS (the-admin-team-manages-every-teams-suppliers, *the server*): the
// supplier's own team for whoever manages every team's suppliers — never the admin team's or the root team's id — and the
// reader's own team for everybody else.
describe("supplierActingTeam", () => {
  const melatis = { teamId: 12n };

  it.each([
    ["the admin team's Owner", TeamType.ADMIN, Role.ADMIN_OWNER, 9n],
    ["the admin team's Admin", TeamType.ADMIN, Role.ADMIN_ADMINISTRATOR, 9n],
    ["Root", TeamType.ROOT, Role.ROOT, 1n],
    ["the Administrator", TeamType.ROOT, Role.ADMINISTRATOR, 1n],
  ])("sends %s's write as the team that keeps the supplier", (_who, teamType, role, own) => {
    expect(supplierActingTeam({ teamId: own, teamType, role }, melatis)).toBe(12n);
  });

  it.each([
    ["a selling team's Owner", TeamType.SELLING, Role.SELLING_OWNER, 13n],
    ["a warehouse's Admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, 20n],
    ["Root inside a selling team", TeamType.SELLING, Role.ROOT, 13n],
  ])("sends %s's as its own team", (_who, teamType, role, own) => {
    expect(supplierActingTeam({ teamId: own, teamType, role }, melatis)).toBe(own);
  });

  it("answers nothing with no team", () => {
    expect(supplierActingTeam(undefined, melatis)).toBeUndefined();
    expect(supplierActingTeam(null, melatis)).toBeUndefined();
  });
});

// A supplier page's address carries the keeping team — written by one helper, read back by one.
describe("the admin supplier page's address", () => {
  it("names the keeping team", () => {
    expect(adminSupplierPath({ id: 31n, teamId: 12n })).toBe("/admin-suppliers/31?team=12");
    expect(supplierTeamOf(new URLSearchParams("team=12"))).toBe(12n);
  });

  it.each(["", "team=", "team=abc", "team=-3", "team=1.5"])("reads no team from %j", (search) => {
    expect(supplierTeamOf(new URLSearchParams(search))).toBe(0n);
  });
});
