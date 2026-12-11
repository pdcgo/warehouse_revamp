import { describe, expect, it } from "vitest";

import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { activeRoute, bottomBarFor, flattenMenu, isMenuGroup, menuFor, menuSectionsFor } from "./nav";

// KIRIM PAKET IS THE LAST OF BARANG KELUAR, ON BOTH SIDES — right after a warehouse's Transfer Keluar (owner,
// custom-shipments-sit-in-inventories-after-transfer), after a selling team's order drafts
// (the-selling-menu-has-barang-masuk-and-barang-keluar). nav.ts builds both shells' menus (the sidebar and the phone's
// menu sheet), so the one place to pin the line's place is here.

function groupOf(teamType: TeamType, role: Role, label: string) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === label);
  if (!group || !isMenuGroup(group)) throw new Error(`no ${label} group`);

  return group.children.map((item) => item.to);
}

describe("the custom shipments menu line", () => {
  it.each([
    ["a selling team", TeamType.SELLING, Role.SELLING_OWNER, "/outbound/order-drafts"],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS, "/outbound/order-drafts"],
    ["a warehouse", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/outbound/transfer"],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF, "/outbound/transfer"],
  ])("is the last of Barang Keluar for %s", (_who, teamType, role, before) => {
    const links = groupOf(teamType, role, "nav.outbound");

    expect(links[links.length - 1]).toBe("/outbound/custom-shipments");
    expect(links[links.length - 2]).toBe(before);
  });

  it("stays lit on a parcel's page and on the create form (the longest prefix)", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/outbound/custom-shipments/new")).toBe("/outbound/custom-shipments");
    expect(activeRoute(menu, "/outbound/custom-shipments/804")).toBe("/outbound/custom-shipments");
  });
});

// A WAREHOUSE'S MENU IS THREE GROUPS (owner, the-warehouse-menu-is-three-groups) — its things, what arrives, what leaves —
// and its incoming transfers are a line of their own in Barang Masuk (a-warehouses-incoming-transfers-are-their-own-line).
const sectionOf = (teamType: TeamType, role: Role, label: string) =>
  menuSectionsFor(teamType, role)
    .find((section) => section.label === label)
    ?.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to));

describe("a warehouse's menu", () => {
  it("is four groups, in Operasional", () => {
    expect(menuSectionsFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN).map((section) => section.label)).toEqual([
      undefined,
      "nav.sectionOperations",
      "nav.sectionFinance",
      "nav.sectionTeam",
      // Aplikasi — the last line, headless (apps-prototype-is-accepted; pinned in "the Aplikasi menu line").
      undefined,
    ]);
    expect(sectionOf(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "nav.sectionOperations")).toEqual([
      "nav.inventories",
      "nav.inbound",
      "nav.outbound",
      "nav.adjustmentAudit",
    ]);
    expect(groupOf(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "nav.inventories")).toEqual([
      "/inventories/products",
      "/inventories/batches",
      "/inventories/racks",
    ]);
  });

  it.each([
    ["an admin", Role.WAREHOUSE_ADMIN],
    ["a staff member", Role.WAREHOUSE_STAFF],
  ])("brings in, sends out, counts and finds, for %s", (_who, role) => {
    expect(groupOf(TeamType.WAREHOUSE, role, "nav.inbound")).toEqual([
      "/inbound/restock",
      "/inbound/returns",
      "/inbound/transfer",
    ]);
    expect(groupOf(TeamType.WAREHOUSE, role, "nav.adjustmentAudit")).toEqual([
      "/adjustment/opname/sessions",
      "/adjustment/found-stock",
    ]);
    expect(groupOf(TeamType.WAREHOUSE, role, "nav.outbound")).toEqual([
      "/outbound/warehouse-orders",
      "/outbound/transfer",
      "/outbound/custom-shipments",
    ]);
  });

  // THE PATH FOLLOWS THE GROUP (a-route-follows-its-menu-group) — a transfer's own page and its accept page are under their
  // side's path, so the prefix alone lights the right line.
  it("lights Transfer Masuk under /inbound and Transfer Keluar under /outbound — the list, a transfer, its accept page", () => {
    const menu = menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN);

    expect(activeRoute(menu, "/inbound/transfer")).toBe("/inbound/transfer");
    expect(activeRoute(menu, "/inbound/transfer/608")).toBe("/inbound/transfer");
    expect(activeRoute(menu, "/inbound/transfer/608/accept")).toBe("/inbound/transfer");
    expect(activeRoute(menu, "/outbound/transfer")).toBe("/outbound/transfer");
    expect(activeRoute(menu, "/outbound/transfer/601")).toBe("/outbound/transfer");
  });

  it("puts every line of a group under the group's path", () => {
    // With no exception since an-order-and-a-warehouses-product-follow-their-group-too — the orders and a warehouse's Produk too.
    const prefix: Record<string, string> = {
      "nav.inventories": "/inventories/",
      "nav.inbound": "/inbound/",
      "nav.outbound": "/outbound/",
      "nav.adjustmentAudit": "/adjustment/",
    };
    for (const [label, start] of Object.entries(prefix)) {
      const lines = groupOf(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, label);
      expect(lines.length).toBeGreaterThan(0);
      expect(lines.filter((to) => !to.startsWith(start))).toEqual([]);
    }
    for (const label of ["nav.inbound", "nav.outbound"]) {
      const lines = groupOf(TeamType.SELLING, Role.SELLING_OWNER, label);
      expect(lines.filter((to) => !to.startsWith(label === "nav.inbound" ? "/inbound/" : "/outbound/"))).toEqual([]);
    }
  });

  it("keeps its phone bar — Orders and Restock, from inside their groups", () => {
    expect(bottomBarFor(TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF).map((item) => item.to)).toEqual([
      "/",
      "/outbound/warehouse-orders",
      "/inbound/restock",
    ]);
  });

});

// A SELLING TEAM'S MENU HAS BARANG MASUK AND BARANG KELUAR (owner, the-selling-menu-has-barang-masuk-and-barang-keluar) —
// the warehouse's shape: its things, then what comes in, then what goes out. Its Inventaris group is gone.
describe("a selling team's menu", () => {
  it("is its things, then Barang Masuk and Barang Keluar, in Operasional", () => {
    expect(sectionOf(TeamType.SELLING, Role.SELLING_OWNER, "nav.sectionOperations")).toEqual([
      "nav.products",
      "nav.suppliers",
      "/shops",
      "nav.inbound",
      "nav.outbound",
    ]);
    expect(
      menuFor(TeamType.SELLING, Role.SELLING_OWNER).some((entry) => isMenuGroup(entry) && entry.label === "nav.inventories"),
    ).toBe(false);
  });

  it.each([
    ["an owner", Role.SELLING_OWNER],
    ["a CS", Role.SELLING_CS],
  ])("brings in and sends out, for %s", (_who, role) => {
    expect(groupOf(TeamType.SELLING, role, "nav.inbound")).toEqual(["/inbound/restock", "/inbound/transfer"]);
    expect(groupOf(TeamType.SELLING, role, "nav.outbound")).toEqual([
      "/outbound/orders",
      "/outbound/order-drafts",
      "/outbound/custom-shipments",
    ]);
  });

  it("lights the drafts on their own list, and the transfer line on a transfer's page", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/outbound/order-drafts")).toBe("/outbound/order-drafts");
    expect(activeRoute(menu, "/outbound/orders/41")).toBe("/outbound/orders");
    expect(activeRoute(menu, "/inbound/transfer/3101")).toBe("/inbound/transfer");
    expect(activeRoute(menu, "/suppliers/31")).toBe("/suppliers");
    expect(activeRoute(menu, "/suppliers/discover/7")).toBe("/suppliers/discover");
  });

  it("keeps its phone bar — Orders and Products, from inside their groups", () => {
    expect(bottomBarFor(TeamType.SELLING, Role.SELLING_CS).map((item) => item.to)).toEqual(["/", "/outbound/orders", "/products"]);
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
    ["a selling owner", TeamType.SELLING, Role.SELLING_OWNER, "/products"],
    ["Root inside a selling team", TeamType.SELLING, Role.ROOT, "/products"],
    // A warehouse's Produk is a line of its Inventaris, under that group's path
    // (an-order-and-a-warehouses-product-follow-their-group-too).
    ["a warehouse admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/inventories/products"],
  ])("is each team's own Products for %s — no second entry", (_who, teamType, role, path) => {
    const routes = routesOf(teamType, role);
    expect(routes.filter((to) => to === path)).toHaveLength(1);
    expect(routes.filter((to) => to.endsWith("/products"))).toHaveLength(1);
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

// NOTIFIKASI IS RIGHT UNDER BERANDA (owner, notifications-open-from-a-menu-item-and-their-page) — the lead section, for
// every role that has the team's feed; the admin team's own roles have none. Its page lights it; it never takes a bottom
// bar tab (the phone reaches it from the More sheet's first line).
describe("the Notifikasi menu line", () => {
  it.each([
    ["a selling owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
    ["the root team's Root", TeamType.ROOT, Role.ROOT],
  ])("sits right under Beranda for %s", (_who, teamType, role) => {
    const lead = menuSectionsFor(teamType, role)[0]!.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to));

    expect(lead.slice(0, 2)).toEqual(["/", "/notifications"]);
  });

  it("is not offered to the admin team's own roles", () => {
    const links = flattenMenu(menuFor(TeamType.ADMIN, Role.ADMIN_OWNER)).map((item) => item.to);

    expect(links).not.toContain("/notifications");
  });

  it("is lit on its page, and on no other", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/notifications")).toBe("/notifications");
    expect(activeRoute(menu, "/notifications/open")).toBe("/notifications");
    expect(activeRoute(menu, "/")).toBe("/");
  });

  it("takes no bottom-bar tab", () => {
    expect(bottomBarFor(TeamType.SELLING, Role.SELLING_OWNER).map((item) => item.to)).not.toContain("/notifications");
    expect(bottomBarFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN).map((item) => item.to)).not.toContain("/notifications");
  });
});
