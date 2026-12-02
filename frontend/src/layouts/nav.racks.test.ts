import { describe, expect, it } from "vitest";

import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { bottomBarFor, flattenMenu, menuFor } from "./nav";

// placement.md 14 — `selling:owner` wants to see the racks (Product 1 of Selling 1 on Rack 1 of Warehouse 1), opens racks
// → cannot see racks. A rack belongs to the building that holds it (the-racks-page-is-the-placement-list): neither of the
// selling team's menus — the sidebar / menu sheet (menuFor) nor the phone's bar (bottomBarFor) — carries the Racks
// address, so there is nothing to open; RackList's request_policy refuses a selling role on the server. Pinned both ways:
// the warehouse's owner does get it.

function addresses(teamType: TeamType, role: Role): string[] {
  return [...flattenMenu(menuFor(teamType, role)), ...bottomBarFor(teamType, role)].map((item) => item.to);
}

describe("placement.md 14 — the racks are the warehouse's", () => {
  it("a selling owner's menus carry no Racks address", () => {
    expect(addresses(TeamType.SELLING, Role.SELLING_OWNER)).not.toContain("/inventories/racks");
  });

  it("a warehouse owner's do", () => {
    expect(addresses(TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER)).toContain("/inventories/racks");
  });
});
