import { describe, expect, it } from "vitest";

import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { defaultGrant, grantableRoles, managesEveryTeamsSuppliers, roleLabel } from "./roles";

// WHO GIVES WHICH ROLE — docs/acceptances/user/member.md, givens 29–32 (`frontend`): the Add Member popup's role picker,
// for a person found and not in the team. The popup offers `grantableRoles(team type, caller)` and starts on
// `defaultGrant(team type, offered)` (features/users/AddMemberDialog.tsx `pick`), so the table drives the same two calls.
//
// The rules: only below your own (an-owner-never-makes-another-owner, no-admin-makes-another-admin), and a form starts on
// the lowest role outside the root team (a-root-team-form-starts-with-no-role). The picker's words are the labels the
// screen shows — the then's *Admin* is the team's Admin, *Team Admin* in a selling team.
//
// The popup itself draws the same: AddMemberDialog.stories.tsx, the *who gives which role* stories.
describe("the Add Member role picker (member.md, who gives which role)", () => {
  it.each([
    // given, caller, team, what the picker offers (in its order), what it starts on
    [29, Role.SELLING_OWNER, TeamType.SELLING, ["Team Admin", "Customer Service"], "Customer Service"],
    [30, Role.SELLING_ADMIN, TeamType.SELLING, ["Customer Service"], "Customer Service"],
    [31, Role.WAREHOUSE_OWNER, TeamType.WAREHOUSE, ["Warehouse Admin", "Warehouse Staff"], "Warehouse Staff"],
    [32, Role.WAREHOUSE_ADMIN, TeamType.WAREHOUSE, ["Warehouse Staff"], "Warehouse Staff"],
  ])("given %i: %s offers what is below them and starts on the lowest", (_given, caller, teamType, offers, startsOn) => {
    const offered = grantableRoles(teamType, caller);

    expect(offered.map((role) => roleLabel(role, teamType))).toEqual(offers);
    expect(roleLabel(defaultGrant(teamType, offered), teamType)).toBe(startsOn);
  });
});

// WHO LOOKS AFTER EVERY SELLING TEAM'S SUPPLIERS — and so who sees the *Pemasok* line right after Inventaris
// (the-admin-team-manages-every-teams-suppliers, its *who* row): every team type × every role, so a role added to the
// enum later is decided here, not by accident.
describe("managesEveryTeamsSuppliers", () => {
  const roles = Object.values(Role).filter((r): r is Role => typeof r === "number");
  const types = Object.values(TeamType).filter((t): t is TeamType => typeof t === "number");

  const yes = new Set([
    `${TeamType.ADMIN}:${Role.ADMIN_OWNER}`,
    `${TeamType.ADMIN}:${Role.ADMIN_ADMINISTRATOR}`,
    `${TeamType.ROOT}:${Role.ROOT}`,
    `${TeamType.ROOT}:${Role.ADMINISTRATOR}`,
  ]);

  for (const teamType of types) {
    for (const role of roles) {
      const expected = yes.has(`${teamType}:${role}`);
      it(`${TeamType[teamType]} × ${Role[role]} → ${expected}`, () => {
        expect(managesEveryTeamsSuppliers(teamType, role)).toBe(expected);
      });
    }
  }

  it("no team or no role → no line", () => {
    expect(managesEveryTeamsSuppliers(undefined, Role.ADMIN_OWNER)).toBe(false);
    expect(managesEveryTeamsSuppliers(TeamType.ADMIN, undefined)).toBe(false);
  });
});
