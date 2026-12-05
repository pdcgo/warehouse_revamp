import { describe, expect, it } from "vitest";

import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { actsForEveryTeam, teamPickIn, withTeamPick } from "./rootTeamReach";

// THE PICK TRAVELS (the-root-team-picks-a-selling-team-to-manage-its-products): every link of the root team's scope goes
// through withTeamPick — the list's rows, Arsip and Produk Baru, a page's back arrow, the form's way back and its "opened
// from the product's page" check — so the pick is written ONE way, and a team that is not the root team's scope (no
// pick) gets its links exactly as written.

describe("withTeamPick", () => {
  it("adds the pick to a bare path", () => {
    expect(withTeamPick("/products/9171", 12n)).toBe("/products/9171?team=12");
  });

  it("merges it into a query the path already has, never doubling it", () => {
    expect(withTeamPick("/outbound/orders/new?product=74&warehouse=11", 12n)).toBe("/outbound/orders/new?product=74&warehouse=11&team=12");
    expect(withTeamPick("/products?team=13&q=gula", 12n)).toBe("/products?team=12&q=gula");
  });

  it("leaves every path as written with no pick", () => {
    expect(withTeamPick("/products/new", 0n)).toBe("/products/new");
    expect(withTeamPick("/products?q=gula", 0n)).toBe("/products?q=gula");
  });

  it("is what the form compares its origin with — the product page's own address under the pick", () => {
    const opened = "/products/9171" + "?team=12";

    expect(withTeamPick("/products/9171", 12n)).toBe(opened);
  });
});

describe("teamPickIn", () => {
  it("reads the team id", () => {
    expect(teamPickIn("?team=12")).toBe(12n);
    expect(teamPickIn("?q=x&team=15")).toBe(15n);
  });

  it("reads nothing as no pick — no key, an empty one, or not an id", () => {
    expect(teamPickIn("")).toBe(0n);
    expect(teamPickIn("?team=")).toBe(0n);
    expect(teamPickIn("?team=abc")).toBe(0n);
    expect(teamPickIn("?team=-3")).toBe(0n);
  });
});

describe("actsForEveryTeam", () => {
  it.each([
    [TeamType.ROOT, Role.ROOT, true],
    [TeamType.ROOT, Role.ADMINISTRATOR, true],
    [TeamType.ADMIN, Role.ADMIN_OWNER, false],
    [TeamType.ADMIN, Role.ADMIN_ADMINISTRATOR, false],
    [TeamType.SELLING, Role.ROOT, false],
    [TeamType.SELLING, Role.SELLING_OWNER, false],
    [TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER, false],
    [undefined, undefined, false],
  ])("team type %s, role %s → %s", (teamType, role, want) => {
    expect(actsForEveryTeam(teamType, role)).toBe(want);
  });
});
