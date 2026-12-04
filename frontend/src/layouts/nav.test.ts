import { describe, expect, it } from "vitest";

import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { activeRoute, bottomBarFor, flattenMenu, isMenuGroup, menuFor, menuSectionsFor } from "./nav";

// CUSTOM SHIPMENTS SIT IN INVENTORIES, RIGHT AFTER TRANSFER, ON BOTH SIDES (owner,
// custom-shipments-sit-in-inventories-after-transfer). nav.ts builds both shells' menus (the sidebar and the phone's
// menu sheet), so the one place to pin the line's place is here.

function inventoriesOf(teamType: TeamType, role: Role) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === "nav.inventories");
  if (!group || !isMenuGroup(group)) throw new Error("no Inventories group");

  return group.children.map((item) => item.to);
}

describe("the custom shipments menu line", () => {
  it.each([
    ["a selling team", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
  ])("sits right after Transfer for %s", (_who, teamType, role) => {
    const links = inventoriesOf(teamType, role);

    expect(links).toContain("/inventories/custom-shipments");
    expect(links.indexOf("/inventories/custom-shipments")).toBe(links.indexOf("/inventories/transfer") + 1);
  });

  it("stays lit on a parcel's page and on the create form (the longest prefix)", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/inventories/custom-shipments/new")).toBe("/inventories/custom-shipments");
    expect(activeRoute(menu, "/inventories/custom-shipments/804")).toBe("/inventories/custom-shipments");
    expect(activeRoute(menu, "/inventories/transfer/3101")).toBe("/inventories/transfer");
  });
});

// BIAYA IS A TEAM MANAGER'S, ON BOTH SIDES (a-warehouse-records-its-expenses): a warehouse's owner and admin find it in the
// accounts group, in the same place as a selling team's — after the account report, before Kewajiban; its staff do not,
// as a selling team's CS does not.
function accountsOf(teamType: TeamType, role: Role) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === "nav.financialAccounts");
  if (!group || !isMenuGroup(group)) throw new Error("no accounts group");

  return group.children.map((item) => item.to);
}

describe("the Expenses (Biaya) menu line", () => {
  it.each([
    ["a warehouse's owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["a warehouse's admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a selling team's owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's admin", TeamType.SELLING, Role.SELLING_ADMIN],
  ])("is offered to %s, after the account report and before Liability", (_who, teamType, role) => {
    expect(accountsOf(teamType, role)).toEqual([
      "/financial-accounts",
      "/financial-accounts/report",
      "/expenses",
      "/liability",
    ]);
  });

  it.each([
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
  ])("is not offered to %s", (_who, teamType, role) => {
    expect(accountsOf(teamType, role)).not.toContain("/expenses");
  });

  it("stays lit on the Expenses page for a warehouse's owner", () => {
    expect(activeRoute(menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER), "/expenses")).toBe("/expenses");
  });
});

// THE ROOT TEAM HOLDS ITS OWN MONEY (the-root-team-manages-its-own-and-every-teams-money, its first row): its two roles,
// Root and the Administrator, find the accounts group — Daftar Akun, Laporan Akun, Biaya — in the root team's menu, in
// the Finance section after its operations; no Kewajiban (no liability names the root team). The admin team is not named
// by the decision and keeps no accounts group.
function financeOf(teamType: TeamType, role: Role) {
  return menuSectionsFor(teamType, role).find((section) => section.label === "nav.sectionFinance");
}

describe("the root team's own accounts and Biaya", () => {
  it.each([
    ["Root", Role.ROOT],
    ["the Administrator", Role.ADMINISTRATOR],
  ])("are offered to %s in the root team, without Liability", (_who, role) => {
    expect(accountsOf(TeamType.ROOT, role)).toEqual(["/financial-accounts", "/financial-accounts/report", "/expenses"]);
    expect(financeOf(TeamType.ROOT, role)?.entries).toHaveLength(1);
  });

  it("stays lit on the Expenses page and the account report in the root team", () => {
    const menu = menuFor(TeamType.ROOT, Role.ROOT);

    expect(activeRoute(menu, "/expenses")).toBe("/expenses");
    expect(activeRoute(menu, "/financial-accounts/report")).toBe("/financial-accounts/report");
    expect(activeRoute(menu, "/financial-accounts/1301")).toBe("/financial-accounts");
  });

  it("keeps the root team's operations and its phone bar as they were", () => {
    const operations = menuSectionsFor(TeamType.ROOT, Role.ROOT).find((section) => section.label === "nav.sectionOperations");

    expect(operations?.entries.map((entry) => ("to" in entry ? entry.to : entry.label))).toEqual([
      "/teams",
      "/categories",
      "/shipping",
      // The root team's Produk (#179, the-root-team-picks-a-selling-team-to-manage-its-products) — pinned below.
      "/products",
      "/inventory",
    ]);
    expect(bottomBarFor(TeamType.ROOT, Role.ROOT).map((item) => item.to)).toEqual(["/", "/teams", "/inventory"]);
  });

  it.each([
    ["the admin team's owner", Role.ADMIN_OWNER],
    ["the admin team's administrator", Role.ADMIN_ADMINISTRATOR],
  ])("are not offered to %s — the admin team is unchanged", (_who, role) => {
    expect(financeOf(TeamType.ADMIN, role)).toBeUndefined();
    expect(flattenMenu(menuFor(TeamType.ADMIN, role)).map((item) => item.to)).not.toContain("/expenses");
  });
});

// THE ROOT TEAM'S PRODUK (backlog #179, the-root-team-picks-a-selling-team-to-manage-its-products, as
// the-root-team-products-prototype-is-accepted drew it): Root and the System Administrator, in the root team, find Produk
// directly above Inventory — on a phone in the More sheet, which draws this same list, between Pengiriman and Inventaris;
// the bottom bar keeps its three. The admin team (TEAM_TYPE_ADMIN) and every other team type are unchanged.
const routesOf = (teamType: TeamType, role: Role) => flattenMenu(menuFor(teamType, role)).map((item) => item.to);
const operationsOf = (teamType: TeamType, role: Role) =>
  flattenMenu(menuSectionsFor(teamType, role).find((s) => s.label === "nav.sectionOperations")?.entries ?? []).map((i) => i.to);

describe("the root team's Produk", () => {
  it("sits directly above Inventory for Root and the Administrator", () => {
    expect(operationsOf(TeamType.ROOT, Role.ROOT)).toEqual(["/teams", "/categories", "/shipping", "/products", "/inventory"]);
    expect(operationsOf(TeamType.ROOT, Role.ADMINISTRATOR)).toEqual(["/teams", "/categories", "/products", "/inventory"]);
  });

  it("is the flat Products item, lit on every screen of the scope", () => {
    const menu = menuFor(TeamType.ROOT, Role.ROOT);
    const produk = flattenMenu(menu).find((item) => item.to === "/products");

    expect(produk?.label).toBe("nav.products");
    expect(menu.some((entry) => isMenuGroup(entry) && entry.label === "nav.products")).toBe(false);
    for (const path of ["/products", "/products/archived", "/products/new", "/products/9171", "/products/9171/edit"]) {
      expect(activeRoute(menu, path)).toBe("/products");
    }
  });

  it("leaves the root team's bottom bar as it is — Produk is in the More sheet", () => {
    expect(bottomBarFor(TeamType.ROOT, Role.ROOT).map((item) => item.to)).toEqual(["/", "/teams", "/inventory"]);
    expect(bottomBarFor(TeamType.ROOT, Role.ADMINISTRATOR).map((item) => item.to)).toEqual(["/", "/teams", "/inventory"]);
  });

  it.each([
    ["the admin team's Owner", TeamType.ADMIN, Role.ADMIN_OWNER],
    ["the admin team's Admin", TeamType.ADMIN, Role.ADMIN_ADMINISTRATOR],
  ])("is not offered to %s — the admin team is unchanged", (_who, teamType, role) => {
    expect(routesOf(teamType, role)).not.toContain("/products");
    expect(operationsOf(teamType, role)).toEqual(["/teams", "/categories", "/inventory"]);
  });

  it.each([
    ["a selling owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["Root inside a selling team", TeamType.SELLING, Role.ROOT],
    ["a warehouse admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
  ])("is each team's own Products for %s — no second entry", (_who, teamType, role) => {
    expect(routesOf(teamType, role).filter((to) => to === "/products")).toHaveLength(1);
  });
});

// APLIKASI IS THE LAST LINE (root-publishes-apps-and-the-teams-download-them, apps-prototype-is-accepted): a section of
// its own with no heading, after Tim — the sidebar draws its small gap, the phone's More sheet draws `menuFor`'s order —
// for the root, selling and warehouse teams; never the admin team. Lit on `/apps`, as every line is on its screen.
describe("the Aplikasi menu line", () => {
  it.each([
    ["the root team's Root", TeamType.ROOT, Role.ROOT],
    ["the root team's Administrator", TeamType.ROOT, Role.ADMINISTRATOR],
    ["a selling team's owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse's admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
  ])("is the last section, headless, for %s", (_who, teamType, role) => {
    const sections = menuSectionsFor(teamType, role);
    const last = sections.at(-1)!;

    expect(last.label).toBeUndefined();
    expect(last.id).toBe("apps");
    expect(last.entries.map((entry) => ("to" in entry ? entry.to : entry.label))).toEqual(["/apps"]);
    // After the last headed section — Tim where the role has one (a CS or a warehouse's staff has none).
    expect(sections.at(-2)?.label).toMatch(/^nav\.section/);
    expect(sections.filter((section) => section.id === "apps")).toHaveLength(1);
    // The phone's More sheet: the last line before Profile, which the sheet leaves out.
    expect(menuFor(teamType, role).map((entry) => ("to" in entry ? entry.to : entry.label)).slice(-2)).toEqual(["/apps", "/profile"]);
    expect(activeRoute(menuFor(teamType, role), "/apps")).toBe("/apps");
  });

  it.each([
    ["the admin team's owner", Role.ADMIN_OWNER],
    ["the admin team's administrator", Role.ADMIN_ADMINISTRATOR],
  ])("is not offered to %s", (_who, role) => {
    expect(flattenMenu(menuFor(TeamType.ADMIN, role)).map((item) => item.to)).not.toContain("/apps");
    expect(menuSectionsFor(TeamType.ADMIN, role).some((section) => section.id === "apps")).toBe(false);
  });

  it("leaves every bottom bar as it is — Aplikasi is in the More sheet", () => {
    expect(bottomBarFor(TeamType.ROOT, Role.ROOT).map((item) => item.to)).toEqual(["/", "/teams", "/inventory"]);
    expect(bottomBarFor(TeamType.SELLING, Role.SELLING_OWNER).map((item) => item.to)).not.toContain("/apps");
    expect(bottomBarFor(TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF).map((item) => item.to)).not.toContain("/apps");
  });
});
