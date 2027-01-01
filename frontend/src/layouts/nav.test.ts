import { Factory, FileChartColumn, Receipt } from "lucide-react";
import { describe, expect, it } from "vitest";

import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../gen/warehouse/team/v1/team_pb";
import { activeRoute, activeTitle, bottomBarFor, flattenMenu, isMenuGroup, menuFor, menuSectionsFor, owningGroupLabel } from "./nav";

// THE MENU IS BACK TO INVENTARIS AND PESANAN (owner, the-menu-is-back-to-inventaris-and-pesanan) — as it was before
// Barang Masuk and Barang Keluar, and every path with it (the-routes-are-back-under-inventories).
// nav.ts builds both shells' menus (the sidebar and the phone's menu sheet), so the one place to pin it is here.

function groupOf(teamType: TeamType, role: Role, label: string) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === label);
  if (!group || !isMenuGroup(group)) throw new Error(`no ${label} group`);

  return group.children.map((item) => item.to);
}

// KIRIM PAKET RIGHT AFTER TRANSFER, ON BOTH SIDES (owner, custom-shipments-sit-in-inventories-after-transfer) — a
// warehouse's Transfer Stok opens its outgoing tab, a selling team's its one list.
describe("the custom shipments menu line", () => {
  it.each([
    ["a selling team", TeamType.SELLING, Role.SELLING_OWNER, "/inventories/transfer"],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS, "/inventories/transfer"],
    ["a warehouse", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/inventories/transfer"],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF, "/inventories/transfer"],
  ])("sits in Inventaris right after the transfers for %s", (_who, teamType, role, before) => {
    const links = groupOf(teamType, role, "nav.inventories");
    const at = links.indexOf("/inventories/custom-shipments");

    expect(at).toBeGreaterThan(0);
    expect(links[at - 1]).toBe(before);
  });

  it("stays lit on a parcel's page and on the create form (the longest prefix)", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/inventories/custom-shipments/new")).toBe("/inventories/custom-shipments");
    expect(activeRoute(menu, "/inventories/custom-shipments/804")).toBe("/inventories/custom-shipments");
  });
});

const sectionOf = (teamType: TeamType, role: Role, label: string) =>
  menuSectionsFor(teamType, role)
    .find((section) => section.label === label)
    ?.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to));

describe("a warehouse's menu", () => {
  it("is Produk, Pesanan and Inventaris, in Operasional", () => {
    expect(menuSectionsFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN).map((section) => section.label)).toEqual([
      undefined,
      "nav.sectionOperations",
      "nav.sectionFinance",
      "nav.sectionTeam",
      // Aplikasi — the last line, headless (apps-prototype-is-accepted; pinned in "the Aplikasi menu line").
      undefined,
    ]);
    expect(sectionOf(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "nav.sectionOperations")).toEqual([
      "/products",
      "/warehouse-orders",
      "nav.inventories",
    ]);
  });

  it("keeps every stock job in Inventaris, Stok Ditemukan right after Stok Opname, for whoever may see it", () => {
    const lines = [
      "/inventories/restock",
      "/inventories/transfer",
      "/inventories/custom-shipments",
      "/inventories/returns",
      "/inventories/batches",
      "/inventories/racks",
      "/inventories/opname/sessions",
    ];

    expect(groupOf(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "nav.inventories")).toEqual([...lines, "/inventories/found-stock"]);
    expect(groupOf(TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF, "nav.inventories")).toEqual([...lines, "/inventories/found-stock"]);
  });

  it("has no Barang Masuk, Barang Keluar or Penyesuaian & Audit group", () => {
    const groups = menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN)
      .filter(isMenuGroup)
      .map((group) => group.label);

    expect(groups).not.toContain("nav.inbound");
    expect(groups).not.toContain("nav.outbound");
    expect(groups).not.toContain("nav.adjustmentAudit");
  });

  // ONE TRANSFER LINE, ITS DIRECTIONS TABS (the-warehouses-transfers-are-one-line-with-two-tabs) — both tabs, a transfer
  // and its accept page are under the line's path (the-routes-are-back-under-inventories), so it is lit on every one.
  it("lights Transfer Stok on both tabs — the list, a transfer, its accept page", () => {
    const menu = menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN);

    for (const path of [
      "/inventories/transfer",
      "/inventories/transfer/601",
      "/inventories/transfer/608",
      "/inventories/transfer/608/accept",
    ]) {
      expect(activeRoute(menu, path)).toBe("/inventories/transfer");
    }
    expect(flattenMenu(menu).filter((item) => item.label === "nav.warehouseTransfer")).toHaveLength(1);
  });

  it("lights Produk on a product's own page, /inventories/products/:id", () => {
    expect(activeRoute(menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN), "/inventories/products/7")).toBe("/products");
  });

  it("keeps its phone bar — Orders and Restock", () => {
    expect(bottomBarFor(TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF).map((item) => item.to)).toEqual([
      "/",
      "/warehouse-orders",
      "/inventories/restock",
    ]);
  });
});

describe("a selling team's menu", () => {
  it("is Produk, Inventaris, Pemasok, Toko and Pesanan, in Operasional", () => {
    expect(sectionOf(TeamType.SELLING, Role.SELLING_OWNER, "nav.sectionOperations")).toEqual([
      "nav.products",
      "nav.inventories",
      "nav.suppliers",
      "/shops",
      "nav.orders",
    ]);
  });

  it.each([
    ["an owner", Role.SELLING_OWNER],
    ["a CS", Role.SELLING_CS],
  ])("keeps its stock jobs in Inventaris and its orders with their drafts, for %s", (_who, role) => {
    expect(groupOf(TeamType.SELLING, role, "nav.inventories")).toEqual([
      "/inventories/restock",
      "/inventories/transfer",
      "/inventories/custom-shipments",
    ]);
    expect(groupOf(TeamType.SELLING, role, "nav.orders")).toEqual(["/orders", "/order-drafts"]);
  });

  it("names the orders' two lines by their screen only — Daftar · Draf", () => {
    const group = menuFor(TeamType.SELLING, Role.SELLING_OWNER).find((entry) => isMenuGroup(entry) && entry.label === "nav.orders");

    expect(group && isMenuGroup(group) ? group.children.map((item) => item.label) : []).toEqual([
      "nav.ordersList",
      "nav.orderDraftsShort",
    ]);
  });

  it("lights the drafts on their own list, and the transfer line on a transfer's page", () => {
    const menu = menuFor(TeamType.SELLING, Role.SELLING_OWNER);

    expect(activeRoute(menu, "/order-drafts")).toBe("/order-drafts");
    expect(activeRoute(menu, "/orders/41")).toBe("/orders");
    expect(activeRoute(menu, "/inventories/transfer/3101")).toBe("/inventories/transfer");
    expect(activeRoute(menu, "/inventories/suppliers/31")).toBe("/inventories/suppliers");
    // My Supplier's archive keeps *Pemasok Saya* lit (a-supplier-and-its-store-can-be-archived).
    expect(activeRoute(menu, "/inventories/suppliers/archived")).toBe("/inventories/suppliers");
    expect(activeRoute(menu, "/inventories/suppliers/discover/7")).toBe("/inventories/suppliers/discover");
  });

  it("keeps its phone bar — Orders and Products", () => {
    expect(bottomBarFor(TeamType.SELLING, Role.SELLING_CS).map((item) => item.to)).toEqual(["/", "/orders", "/products"]);
  });
});

// BIAYA IS A MENU LINE OF ITS OWN (owner, his own instruction: *"make expense in parent menu"* — biaya-is-a-menu-of-its-own):
// no longer a child of Akun Keuangan but a line of Keuangan RIGHT AFTER it, where it sat as the group's last child, for
// the same people as before — a selling or warehouse team's managers (a-warehouse-records-its-expenses) and the root
// team's Root and Administrator (pinned below); a selling CS, a warehouse's staff and the admin team: none. Akun Keuangan
// keeps Daftar Akun · Laporan Akun. nav.ts builds both shells' menus, so the sidebar and the phone's sheet follow.
function accountsOf(teamType: TeamType, role: Role) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === "nav.financialAccounts");
  if (!group || !isMenuGroup(group)) throw new Error("no accounts group");

  return group.children.map((item) => item.to);
}

/** Keuangan's entries in order — a group by its label, a line by its address. */
const keuanganOf = (teamType: TeamType, role: Role) =>
  menuSectionsFor(teamType, role)
    .find((section) => section.label === "nav.sectionFinance")
    ?.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to));

describe("the Biaya menu line", () => {
  const offered = [
    ["a selling team's owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's admin", TeamType.SELLING, Role.SELLING_ADMIN],
    ["a warehouse's owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["a warehouse's admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["the root team's Root", TeamType.ROOT, Role.ROOT],
    ["the root team's Administrator", TeamType.ROOT, Role.ADMINISTRATOR],
  ] as const;

  it.each(offered)("is a line of Keuangan right after Akun Keuangan for %s — no longer in that group", (_who, teamType, role) => {
    const entries = keuanganOf(teamType, role) ?? [];
    const at = entries.indexOf("/expenses");

    expect(at).toBeGreaterThan(0);
    expect(entries[at - 1]).toBe("nav.financialAccounts");
    expect(accountsOf(teamType, role)).toEqual(["/financial-accounts", "/financial-accounts/report"]);
    // One Biaya in the whole menu — its label, icon and address unchanged.
    const lines = flattenMenu(menuFor(teamType, role)).filter((item) => item.to === "/expenses");
    expect(lines.map((item) => [item.label, item.icon])).toEqual([["nav.expenses", Receipt]]);
  });

  it("comes before a selling team's Penyelesaian and a warehouse's Laporan — the section in full", () => {
    expect(keuanganOf(TeamType.SELLING, Role.SELLING_OWNER)).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "nav.settlement",
    ]);
    expect(keuanganOf(TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER)).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "/statement",
    ]);
  });

  it.each([
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
  ])("is not offered to %s — the accounts group keeps its two", (_who, teamType, role) => {
    expect(flattenMenu(menuFor(teamType, role)).map((item) => item.to)).not.toContain("/expenses");
    expect(keuanganOf(teamType, role)).toContain("nav.financialAccounts");
    expect(accountsOf(teamType, role)).toEqual(["/financial-accounts", "/financial-accounts/report"]);
  });

  it.each([
    ["the admin team's owner", Role.ADMIN_OWNER],
    ["the admin team's administrator", Role.ADMIN_ADMINISTRATOR],
  ])("is not offered to %s", (_who, role) => {
    expect(flattenMenu(menuFor(TeamType.ADMIN, role)).map((item) => item.to)).not.toContain("/expenses");
  });

  // On its page the line itself is lit and NO group opens for it — the sidebar opens the group owning the active route.
  it.each(offered)("lights its own line on the Biaya page and no group, for %s", (_who, teamType, role) => {
    const menu = menuFor(teamType, role);

    expect(activeRoute(menu, "/expenses")).toBe("/expenses");
    expect(owningGroupLabel(menu, activeRoute(menu, "/expenses"))).toBeUndefined();
    expect(activeTitle(menu, "/expenses")).toBe("nav.expenses");
    // …while the accounts' own pages still open their group.
    expect(owningGroupLabel(menu, activeRoute(menu, "/financial-accounts/report"))).toBe("nav.financialAccounts");
  });
});

// THE ROOT TEAM HOLDS ITS OWN MONEY (the-root-team-manages-its-own-and-every-teams-money, its first row): its two roles,
// Root and the Administrator, find the accounts group — Daftar Akun, Laporan Akun — and Biaya, a line of its own right
// after it (biaya-is-a-menu-of-its-own), in the root team's menu, in the Finance section after its operations, under the
// Laporan Keuangan line (pinned below); no Kewajiban (no liability names the root team). The admin team is not named by
// the decision and keeps no accounts group.
function financeOf(teamType: TeamType, role: Role) {
  return menuSectionsFor(teamType, role).find((section) => section.label === "nav.sectionFinance");
}

describe("the root team's own accounts and Biaya", () => {
  it.each([
    ["Root", Role.ROOT],
    ["the Administrator", Role.ADMINISTRATOR],
  ])("are offered to %s in the root team, without Liability", (_who, role) => {
    expect(accountsOf(TeamType.ROOT, role)).toEqual(["/financial-accounts", "/financial-accounts/report"]);
    expect(financeOf(TeamType.ROOT, role)?.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to))).toEqual([
      "/financial-report",
      "nav.financialAccounts",
      "/expenses",
    ]);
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
      // The admin team's Pemasok (the-admin-team-manages-every-teams-suppliers) — pinned below.
      "/admin-suppliers",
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

// KEWAJIBAN IS ITS OWN GROUP OF THREE (owner B, liability-is-its-own-menu-of-three; the prototype accepted): the FIRST group
// of the Finance section — under its one line, Laporan Keuangan — above Akun Keuangan, for both team types' managers — Pembayaran · Piutang & Hutang · Batas &
// Ketentuan, in the owner's order. A member sees none; the root team and the admin team none.
function liabilityGroupOf(teamType: TeamType, role: Role) {
  const group = menuFor(teamType, role).find((entry) => isMenuGroup(entry) && entry.label === "nav.liability");

  return group && isMenuGroup(group) ? group.children.map((item) => [item.to, item.label]) : undefined;
}

describe("the Kewajiban group", () => {
  it.each([
    ["a warehouse's owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["a warehouse's admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a selling team's owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's admin", TeamType.SELLING, Role.SELLING_ADMIN],
  ])("is offered to %s — its three pages, the first group in Finance, above the accounts", (_who, teamType, role) => {
    expect(liabilityGroupOf(teamType, role)).toEqual([
      ["/liability/payments", "nav.liabilityPayments"],
      ["/liability", "nav.liabilityBalances"],
      ["/liability/limits", "nav.liabilityLimits"],
    ]);
    expect(financeOf(teamType, role)?.entries.slice(0, 3).map((entry) => (isMenuGroup(entry) ? entry.label : entry.to))).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
    ]);
  });

  it.each([
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["Root in the root team", TeamType.ROOT, Role.ROOT],
    ["the admin team's owner", TeamType.ADMIN, Role.ADMIN_OWNER],
  ])("is not offered to %s", (_who, teamType, role) => {
    expect(liabilityGroupOf(teamType, role)).toBeUndefined();
    expect(flattenMenu(menuFor(teamType, role)).map((item) => item.to)).not.toContain("/liability");
  });

  it("lights each page on its own address, and Piutang & Hutang on a team's page", () => {
    const menu = menuFor(TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER);

    expect(activeRoute(menu, "/liability/payments")).toBe("/liability/payments");
    expect(activeRoute(menu, "/liability/limits")).toBe("/liability/limits");
    expect(activeRoute(menu, "/liability")).toBe("/liability");
    expect(activeRoute(menu, "/liability/12")).toBe("/liability");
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
    expect(operationsOf(TeamType.ROOT, Role.ROOT)).toEqual(["/teams", "/categories", "/shipping", "/products", "/inventory", "/admin-suppliers"]);
    expect(operationsOf(TeamType.ROOT, Role.ADMINISTRATOR)).toEqual(["/teams", "/categories", "/products", "/inventory", "/admin-suppliers"]);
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
    expect(operationsOf(teamType, role)).toEqual(["/teams", "/categories", "/inventory", "/admin-suppliers"]);
  });

  it.each([
    ["a selling owner", TeamType.SELLING, Role.SELLING_OWNER, "/products"],
    ["Root inside a selling team", TeamType.SELLING, Role.ROOT, "/products"],
    // A warehouse's Produk is /products too (the-routes-are-back-under-inventories).
    ["a warehouse admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN, "/products"],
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

// THE LAPORAN KEUANGAN LINE (the-financial-report-prototype-is-accepted, *As drawn* 1–3; backlog #451): one flat line,
// FIRST in Keuangan — above Kewajiban — for the Biaya audience: a selling or warehouse team's managers and the root
// team's Root and Administrator. A member or the warehouse's staff sees none; it takes no bottom-bar tab.
describe("the Laporan Keuangan line", () => {
  const managers = [
    ["a selling owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling admin", TeamType.SELLING, Role.SELLING_ADMIN],
    ["a warehouse owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["a warehouse admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
  ] as const;
  const financeEntries = (teamType: TeamType, role: Role) =>
    financeOf(teamType, role)?.entries.map((entry) => (isMenuGroup(entry) ? entry.label : entry.to));

  it.each(managers)("leads Keuangan for %s, one flat line above Kewajiban", (_who, teamType, role) => {
    const entries = financeEntries(teamType, role);

    expect(entries?.slice(0, 2)).toEqual(["/financial-report", "nav.liability"]);
    const line = financeOf(teamType, role)?.entries[0];
    expect(line && !isMenuGroup(line) ? [line.label, line.icon] : undefined).toEqual(["nav.financialReport", FileChartColumn]);
    expect(activeRoute(menuFor(teamType, role), "/financial-report")).toBe("/financial-report");
  });

  it.each([
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
  ])("is not offered to %s", (_who, teamType, role) => {
    expect(flattenMenu(menuFor(teamType, role)).map((item) => item.to)).not.toContain("/financial-report");
  });

  it.each([
    ["Root", Role.ROOT],
    ["the Administrator", Role.ADMINISTRATOR],
  ])("is offered to the root team's %s — its own money, and a team it picks", (_who, role) => {
    expect(financeEntries(TeamType.ROOT, role)?.[0]).toBe("/financial-report");
  });

  it.each([
    ["the admin team's owner", Role.ADMIN_OWNER],
    ["the admin team's administrator", Role.ADMIN_ADMINISTRATOR],
  ])("is not offered to %s", (_who, role) => {
    expect(flattenMenu(menuFor(TeamType.ADMIN, role)).map((item) => item.to)).not.toContain("/financial-report");
  });

  it("takes no bottom-bar tab", () => {
    for (const [, teamType, role] of managers) {
      expect(bottomBarFor(teamType, role).map((item) => item.to)).not.toContain("/financial-report");
    }
  });
});

// THE ADMIN TEAM'S PEMASOK (the-admin-team-manages-every-teams-suppliers; the-admin-team-suppliers-prototype-is-accepted,
// pictures 01, 03 and 19): a flat line right after Inventaris for whoever managesEveryTeamsSuppliers — the admin team's
// Owner and Admin, the root team's Root and Administrator — lit on its archive and on a supplier's page; never a tab.
describe("the admin team's Pemasok line", () => {
  const managers = [
    ["the admin team's Owner", TeamType.ADMIN, Role.ADMIN_OWNER],
    ["the admin team's Admin", TeamType.ADMIN, Role.ADMIN_ADMINISTRATOR],
    ["Root", TeamType.ROOT, Role.ROOT],
    ["the Administrator", TeamType.ROOT, Role.ADMINISTRATOR],
  ] as const;

  it.each(managers)("sits right after Inventaris for %s", (_who, teamType, role) => {
    const operations = operationsOf(teamType, role);
    const line = flattenMenu(menuFor(teamType, role)).find((item) => item.to === "/admin-suppliers");

    expect(operations.indexOf("/admin-suppliers")).toBe(operations.indexOf("/inventory") + 1);
    expect(operations.at(-1)).toBe("/admin-suppliers");
    expect(line?.label).toBe("nav.suppliers");
    expect(line?.icon).toBe(Factory);
  });

  it.each(managers)("keeps the bottom bar as it was for %s — the line is in the More sheet", (_who, teamType, role) => {
    expect(bottomBarFor(teamType, role).map((item) => item.to)).toEqual(["/", "/teams", "/inventory"]);
  });

  it.each(managers)("is lit on the list, its archive and a supplier's page for %s", (_who, teamType, role) => {
    const menu = menuFor(teamType, role);
    for (const path of ["/admin-suppliers", "/admin-suppliers/archived", "/admin-suppliers/31"]) {
      expect(activeRoute(menu, path)).toBe("/admin-suppliers");
    }
  });

  it.each([
    ["a selling team's Owner", TeamType.SELLING, Role.SELLING_OWNER],
    ["a selling team's Admin", TeamType.SELLING, Role.SELLING_ADMIN],
    ["a selling team's CS", TeamType.SELLING, Role.SELLING_CS],
    ["a warehouse's Owner", TeamType.WAREHOUSE, Role.WAREHOUSE_OWNER],
    ["a warehouse's Admin", TeamType.WAREHOUSE, Role.WAREHOUSE_ADMIN],
    ["a warehouse's staff", TeamType.WAREHOUSE, Role.WAREHOUSE_STAFF],
    ["Root inside a selling team", TeamType.SELLING, Role.ROOT],
    ["the root team's System role", TeamType.ROOT, Role.SYSTEM],
    ["the root team, no role", TeamType.ROOT, Role.UNSPECIFIED],
    ["the admin team's System role", TeamType.ADMIN, Role.SYSTEM],
    ["the admin team, no role", TeamType.ADMIN, Role.UNSPECIFIED],
    ["a selling role in the admin team", TeamType.ADMIN, Role.SELLING_OWNER],
  ])("is not offered to %s", (_who, teamType, role) => {
    expect(routesOf(teamType, role)).not.toContain("/admin-suppliers");
  });

  it("leaves a selling team's own Pemasok group as it was", () => {
    expect(groupOf(TeamType.SELLING, Role.SELLING_OWNER, "nav.suppliers")).toEqual([
      "/inventories/suppliers",
      "/inventories/suppliers/discover",
      "/inventories/suppliers/report",
    ]);
  });
});
