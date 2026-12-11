import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { Sidebar } from "../Sidebar";
import { AtDiscover, SELLING, SIDEBAR_META } from "./kit";

// THE SIDEBAR — MENU: what the team gets, by its type, and how it is laid out.

const meta = {
  title: "Layouts/Desktop/Sidebar/Menu",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// A section's own lines, in order: a top-level link by its route, a group by its name.
const linesOf = (root: HTMLElement, testId: string) =>
  Array.from(within(root).getByTestId(testId).querySelectorAll("a[href], [data-testid^='nav-group-nav.']"))
    .filter((el) => el.tagName !== "A" || !el.closest("[data-testid^='nav-group-nav.']"))
    .map((el) => el.getAttribute("href") ?? el.getAttribute("data-testid"));

// THE MENU IS THE TEAM'S JOB, not a fixed list with things greyed out. A warehouse holds racks and
// batches and never types an order; offering it Shops would be offering it somebody else's work.
export const AWarehouseGetsTheWarehousesMenu: Story = {
  name: "Warehouse menu",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Its things (the-warehouse-menu-is-three-groups). Products is a plain child here — the My Product / Discover Product
    // split is a selling team's.
    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.inventories", {}, { timeout: 4000 }));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Products" })).toBeVisible());
    // Batch above Rak (owner).
    const things = [...canvas.getByTestId("nav-group-nav.inventories").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    await expect(things).toEqual(["/inventories/products", "/inventories/batches", "/inventories/racks"]);
    // What comes in: a restock, a return, a transfer from another warehouse.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inbound"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Restock" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Returns" })).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Incoming Transfer" })).toHaveAttribute("href", "/inbound/transfer");
    // What goes out: the orders — shipping from this building — a transfer, and a custom shipment right after it.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.outbound"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Orders" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/outbound/warehouse-orders");
    await expect(canvas.getByRole("link", { name: "Outgoing Transfer" })).toHaveAttribute("href", "/outbound/transfer");
    await expect(canvas.getByRole("link", { name: "Custom Shipments" })).toBeVisible();
    // The count and what it finds — Found Stock's name may carry its count
    // (found-stock-sits-after-stock-opname-with-its-count).
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.adjustmentAudit"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Stock Opname" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: /^Found Stock/ })).toBeVisible();

    // …and none of the selling side's.
    await expect(canvas.queryByRole("link", { name: "Shops" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "My Supplier" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Discover Supplier" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Supplier Report" })).toBeNull();
    await expect(canvas.queryByTestId("nav-group-toggle-nav.suppliers")).toBeNull();
  },
};

// The mirror of it. Both menus say "Orders" and both say "Products" on purpose — it is the same
// subject read from the other end (nav.ts) — so the difference is the ROUTE and the CHILDREN, which
// is exactly what a story has to check rather than the words.
export const ASellingTeamGetsTheSellingMenu: Story = {
  name: "Selling menu",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());

    // What goes out: the orders, their drafts — each under its full name, the heading no longer says Orders
    // (the-selling-menu-has-barang-masuk-and-barang-keluar) — and the parcel it asks a warehouse to send.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.outbound"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Orders" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Orders" })).toHaveAttribute("href", "/outbound/orders");
    await expect(canvas.getByRole("link", { name: "Order Drafts" })).toHaveAttribute("href", "/outbound/order-drafts");
    await expect(canvas.getByRole("link", { name: "Custom Shipments" })).toBeVisible();

    // Products is a GROUP here, so there is no link by that name — its children carry the routes.
    await expect(canvas.queryByRole("link", { name: "Products" })).toBeNull();
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.products"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Product" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Discover Product" })).toBeVisible();
    // …and the team's bundles — picking recipes, a catalogue thing (docs/business/product/product_bundle.md).
    await expect(canvas.getByRole("link", { name: "Bundles" })).toHaveAttribute("href", "/products/bundles");

    // What comes in: the restock it asks for and the transfer it opens. A rack belongs to the building that holds it, not
    // to the team that raises the restock — so a selling team gets no placement screen at all
    // (the-racks-page-is-the-placement-list).
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inbound"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Restock" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Transfers" })).toHaveAttribute("href", "/inbound/transfer");
    await expect(canvas.queryByRole("link", { name: "Racks" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Placements" })).toBeNull();
    await expect(canvas.queryByTestId("nav-group-toggle-nav.inventories")).toBeNull();

    // Suppliers is a group of its own, shaped like Products: My Supplier, Discover Supplier, Supplier Report.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.suppliers"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Supplier" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Discover Supplier" })).toHaveAttribute(
      "href",
      "/suppliers/discover",
    );
    // …and the report that ranks them (the-figures-are-a-statistics-tab-and-a-supplier-report).
    await expect(canvas.getByRole("link", { name: "Supplier Report" })).toHaveAttribute(
      "href",
      "/suppliers/report",
    );
  },
};

// THE MENU IS IN SECTIONS (owner, `the-sidebar-is-in-sections`) — Home leads with no heading, Notifications right under it
// (`notifications-open-from-a-menu-item-and-their-page`), then Analytic (`the-analytic-entry-follows-home`), then the
// team's work, its money and its people, each under a small heading. Profile is the person's, so it is in the user card
// instead.
export const TheMenuIsInSections: Story = {
  name: "In sections",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());

    const sections = Array.from(canvasElement.querySelectorAll("[data-testid^='nav-section-']"));
    await expect(sections.map((s) => s.getAttribute("data-testid"))).toEqual([
      "nav-section-lead",
      "nav-section-nav.sectionOperations",
      "nav-section-nav.sectionFinance",
      "nav-section-nav.sectionTeam",
      // Aplikasi — the last line, a headless section of its own (apps-prototype-is-accepted).
      "nav-section-apps",
    ]);

    const lead = within(canvas.getByTestId("nav-section-lead"));
    await expect(lead.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual(["/", "/notifications", "/analytic"]);

    const operations = within(canvas.getByTestId("nav-section-nav.sectionOperations"));
    await expect(operations.getByText("Operations")).toBeVisible();
    await expect(operations.queryByRole("link", { name: "Analytic" })).toBeNull();
    await expect(operations.getByRole("link", { name: "Shops" })).toBeInTheDocument();
    // The money section is groups now (the-accounts-hold-what-moves-them) — the accounts, then settlement.
    const finance = within(canvas.getByTestId("nav-section-nav.sectionFinance"));
    await expect(finance.getByTestId("nav-group-toggle-nav.financialAccounts")).toBeInTheDocument();
    const team = within(canvas.getByTestId("nav-section-nav.sectionTeam"));
    await expect(team.getByRole("link", { name: "Users" })).toBeInTheDocument();

    await expect(canvas.queryByRole("link", { name: "Profile" })).toBeNull();
  },
};

// THE WAREHOUSE MENU IS GROUPS (owner, the-warehouse-menu-is-three-groups, opname-and-found-stock-are-adjustment-and-audit):
// Inventaris, Barang Masuk, Barang Keluar, Penyesuaian & Audit — its things, what arrives, what leaves, the count and
// what it finds — all in Operasional.
export const AWarehousesWorkIsFourGroups: Story = {
  name: "Warehouse: four groups",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("nav-group-toggle-nav.inventories", {}, { timeout: 4000 });

    const sections = Array.from(canvasElement.querySelectorAll("[data-testid^='nav-section-']"));
    await expect(sections.map((s) => s.getAttribute("data-testid"))).toEqual([
      "nav-section-lead",
      "nav-section-nav.sectionOperations",
      "nav-section-nav.sectionFinance",
      "nav-section-nav.sectionTeam",
      // Aplikasi — the last line, a headless section of its own (apps-prototype-is-accepted).
      "nav-section-apps",
    ]);

    await expect(linesOf(canvasElement, "nav-section-nav.sectionOperations")).toEqual([
      "nav-group-nav.inventories",
      "nav-group-nav.inbound",
      "nav-group-nav.outbound",
      "nav-group-nav.adjustmentAudit",
    ]);
  },
};

// THE SELLING MENU HAS BARANG MASUK AND BARANG KELUAR (owner, the-selling-menu-has-barang-masuk-and-barang-keluar) — the
// warehouse's shape: what the team keeps — Produk, Pemasok, Toko — then what comes in and what goes out. No Inventaris.
export const ASellingTeamsWorkIsThingsThenInAndOut: Story = {
  name: "Selling: things, then in and out",
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("nav-group-toggle-nav.inbound", {}, { timeout: 4000 });

    await expect(linesOf(canvasElement, "nav-section-nav.sectionOperations")).toEqual([
      "nav-group-nav.products",
      "nav-group-nav.suppliers",
      "/shops",
      "nav-group-nav.inbound",
      "nav-group-nav.outbound",
    ]);
  },
};

// A SUB-MENU ITEM HAS NO ICON (owner, provisional, `a-submenu-item-has-no-icon`) — the icon is the front level's: the
// group header keeps its own, and a top-level item keeps its own. Under the rail a child is its name alone.
export const ASubmenuItemHasNoIcon: Story = {
  name: "Sub-menu item has no icon",
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const discover = await canvas.findByRole("link", { name: "Discover Product" });
    await waitFor(() => expect(discover).toBeVisible());
    await expect(discover.querySelector("svg")).toBeNull();
    await expect(canvas.getByRole("link", { name: "My Product" }).querySelector("svg")).toBeNull();

    await expect(canvas.getByTestId("nav-group-toggle-nav.products").querySelector("svg")).not.toBeNull();
    await expect(canvas.getByRole("link", { name: "Shops" }).querySelector("svg")).not.toBeNull();
  },
};
