import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { foundRequestsNoneWaiting } from "../../../.storybook/foundRequestStub";
import { asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { teams } from "../../../.storybook/fixtures";
import { Sidebar } from "./Sidebar";

// THE SIDEBAR — the half of the shell that THINKS.
//
// Everything it draws is computed, and every one of those computations can go wrong while the
// sidebar still looks perfectly normal:
//
//   | it reads             | and decides                                                        |
//   | -------------------- | ------------------------------------------------------------------ |
//   | the team's TYPE      | which menu — a warehouse's Racks/Batches vs a seller's Shops        |
//   | the caller's ROLE    | whether the money and membership items are offered at all           |
//   | the current ROUTE    | which single item is lit, and which group opens itself              |
//
// ⚠ HIDING A MENU ITEM IS UX, NOT SECURITY. Every rule here is about what a person is shown; the
// server's access interceptor is the only thing that stops a call. Nothing below may ever be read as
// a permission check.
//
// The team is chosen by planting the current-team key before the providers mount (`asTeam`) — the
// same thing the team switcher does. The sidebar has no prop for it, and should not: the whole app is
// scoped by that one selection.

const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLING = teams[1]!; // Toko Melati (12)

// A SPLAT route, rather than the parent/child pair a page story uses: the sidebar renders no
// <Outlet/>, so nothing would ever show under it. This way every link in the menu lands somewhere,
// the sidebar re-renders with the new location, and its active item moves for real.
const at = (path: string) => {
  const route: RouteObject = { path: "*", element: <Sidebar /> };

  return routedPage([route], path);
};

const AtHome = at("/");
const AtDiscover = at("/products/discover");
const AtDrafts = at("/order-drafts");

// A nav link found by its ROUTE rather than by its role.
//
// ⚠ THIS IS THE ONLY WAY TO ASSERT A GROUP IS SHUT. A closed group keeps its children MOUNTED (an
// unmounted list has no height for the drawer to animate from) and hides them with `visibility`,
// which takes them out of the accessibility tree — so `getByRole("link", { name: "Restock" })` cannot
// find them, and neither can `{ hidden: true }`, because a hidden subtree contributes no accessible
// name to match on. The anchor is still in the DOM, and it is the same node the visible assertions
// used, so `not.toBeVisible()` on it says exactly what it means.
const linkTo = (canvasElement: HTMLElement, to: string) =>
  canvasElement.querySelector<HTMLAnchorElement>(`a[href="${to}"]`)!;

const meta = {
  title: "Layouts/Desktop/Sidebar",
  component: Sidebar,
  parameters: {
    // It reads BOTH contexts — `useAuth()` for the identity in the user card, `useTeam()` for the
    // scope the entire menu is built from (and `useTeam()` throws without it).
    signedIn: true,
    // It builds its own data router (see pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <AtHome />,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

// A warehouse crew's sidebar: a flat Products list, Orders meaning "shipping from this building", and
// an Inventories group holding the shelves, the batches and the count.
export const WarehouseTeam: Story = {};

// The same component for a selling team — a different menu entirely.
export const SellingTeam: Story = {
  beforeEach: asTeam(SELLING.id),
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// THE MENU IS THE TEAM'S JOB, not a fixed list with things greyed out. A warehouse holds racks and
// batches and never types an order; offering it Shops would be offering it somebody else's work.
export const AWarehouseGetsTheWarehousesMenu: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Products is a plain LINK here — the My Product / Discover Product split is a selling team's.
    await waitFor(() => expect(canvas.getByRole("link", { name: "Products" })).toBeInTheDocument());
    await expect(canvas.getByRole("link", { name: "Orders" })).toHaveAttribute(
      "href",
      "/warehouse-orders",
    );

    // A warehouse's own Inventories children.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    for (const label of ["Racks", "Batches", "Stock Opname", "Returns"]) {
      await waitFor(() => expect(canvas.getByRole("link", { name: label })).toBeVisible());
    }
    // Found Stock's name may carry its count (found-stock-sits-after-stock-opname-with-its-count).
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
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());

    // Orders is a GROUP with its drafts — Pesanan ▸ Daftar · Draf (the-drafts-are-a-list-of-their-own).
    await expect(canvas.queryByRole("link", { name: "Orders" })).toBeNull();
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.orders"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Drafts" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Drafts" })).toHaveAttribute("href", "/order-drafts");
    await expect(canvas.getAllByRole("link", { name: "List" }).some((link) => link.getAttribute("href") === "/orders")).toBe(true);

    // Products is a GROUP here, so there is no link by that name — its children carry the routes.
    await expect(canvas.queryByRole("link", { name: "Products" })).toBeNull();
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.products"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Product" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Discover Product" })).toBeVisible();
    // …and the team's bundles — picking recipes, a catalogue thing (docs/business/product/product_bundle.md).
    await expect(canvas.getByRole("link", { name: "Bundles" })).toHaveAttribute("href", "/products/bundles");

    // A rack belongs to the building that holds it, not to the team that raises the restock — so a
    // selling team gets no placement screen at all (the-racks-page-is-the-placement-list).
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Restock" })).toBeVisible());
    await expect(canvas.queryByRole("link", { name: "Racks" })).toBeNull();
    await expect(canvas.queryByRole("link", { name: "Placements" })).toBeNull();

    // Suppliers is a group of its own, shaped like Products: My Supplier, Discover Supplier, Supplier Report.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.suppliers"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Supplier" })).toBeVisible());
    await expect(canvas.getByRole("link", { name: "Discover Supplier" })).toHaveAttribute(
      "href",
      "/inventories/suppliers/discover",
    );
    // …and the report that ranks them (the-figures-are-a-statistics-tab-and-a-supplier-report).
    await expect(canvas.getByRole("link", { name: "Supplier Report" })).toHaveAttribute(
      "href",
      "/inventories/suppliers/report",
    );
  },
};

// ⚠ ONE WINNER, and it is the LONGEST matching prefix (#119). "/products" is a prefix of
// "/products/discover", so a naive match lights both and the sidebar stops telling you where you
// are — while a detail route like /products/123 must still light its parent.
export const OnlyTheLongestMatchingRouteIsActive: Story = {
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const discover = await canvas.findByRole("link", { name: "Discover Product" });
    await waitFor(() => expect(discover).toHaveAttribute("aria-current", "page"));
    await expect(canvas.getByRole("link", { name: "My Product" })).not.toHaveAttribute(
      "aria-current",
    );
  },
};

// THE DRAFTS LIGHT THEIR OWN ITEM — a list of their own under Orders (the-drafts-are-a-list-of-their-own), so standing on
// them lights Drafts, and the Orders group opens itself to show it.
export const TheDraftsLightTheirOwnItem: Story = {
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDrafts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const drafts = await canvas.findByRole("link", { name: "Drafts" });
    await waitFor(() => expect(drafts).toHaveAttribute("aria-current", "page"));
    await expect(drafts).toBeVisible();
  },
};

// …and the group holding the winner OPENS ITSELF. With only one group allowed open (#123), landing
// on a sub-menu route with every group shut would hide the very item that is highlighted — the app
// would be telling you where you are somewhere you cannot see.
export const TheGroupHoldingTheActiveRouteOpensItself: Story = {
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDiscover />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // No click anywhere: the group is open because of where we are standing.
    await waitFor(() => expect(canvas.getByRole("link", { name: "Discover Product" })).toBeVisible());
    // The other group is still shut — opening the owning one is not opening everything.
    await expect(linkTo(canvasElement, "/inventories/restock")).not.toBeVisible();
  },
};

// THE GROUPS ARE AN ACCORDION (#123): at most one open, so the sidebar never becomes a wall of links
// that pushes the item you were reaching for off the bottom.
export const OpeningAGroupClosesTheOther: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.products"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "My Product" })).toBeVisible());

    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Restock" })).toBeVisible());
    // The drawer transitions `visibility`, so the hidden state arrives a beat after the click.
    await waitFor(() => expect(linkTo(canvasElement, "/products")).not.toBeVisible());

    // Clicking the open one shuts it, leaving nothing open.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(linkTo(canvasElement, "/inventories/restock")).not.toBeVisible());
  },
};

// The user card is the identity AND the scope's role — "Warehouse Admin here", not "Warehouse Admin"
// as a property of the person. Its menu opens UPWARD (it sits at the sidebar foot, with nowhere below
// to go) and carries the two app-wide preferences plus the way out.
export const TheAccountMenuCarriesThemeLanguageAndSignOut: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("current-user")).toHaveTextContent("ani"));
    await expect(canvas.getByText("Warehouse Admin")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId("user-menu"));

    // The menu is PORTALLED, so it is on `screen` rather than in the canvas.
    const theme = await screen.findByTestId("theme-switch");
    await waitFor(() => expect(theme).toBeVisible());
    await expect(screen.getByTestId("lang-switch")).toHaveTextContent("EN");
    await expect(screen.getByTestId("sign-out")).toBeInTheDocument();

    // Theme is ONE class on <html> (lib/colorMode.ts) — the same single line the toolbar switch runs. The ROW is the
    // control (the-account-menu-switches-theme-and-language), and the menu stays open to show the change.
    await userEvent.click(theme);
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    await expect(screen.getByTestId("theme-switch")).toBeVisible();
    await userEvent.click(screen.getByTestId("theme-switch"));
    await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));
  },
};

// THE CURRENT TEAM IS THE SCOPE, so the switcher is the highest-consequence control in the shell: it
// re-scopes every screen at once. It lists every membership, searchable, with the current one ticked.
//
// ⚠ NOTHING HERE CLICKS ANOTHER TEAM. `selectTeam` deliberately hard-reloads to "/" (TeamContext:
// correctness by construction, nothing from the previous team survives) — in a story that would
// navigate the whole test runner out of the page it is running.
export const TheTeamSwitcherListsEveryTeamAndMarksTheCurrentOne: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher"));

    // A panel under the card, portalled out of the sidebar (the-workspace-opens-under-its-card).
    const panel = await screen.findByTestId("team-switcher-panel");
    await waitFor(() => expect(panel).toBeVisible());
    for (const team of teams) {
      await expect(screen.getByTestId(`team-option-${team.id}`)).toBeInTheDocument();
    }

    // Searched from the heading's icon, the field opening under it (the-workspace-search-opens-under-its-heading).
    await userEvent.click(screen.getByTestId("team-search-mine"));
    const search = await screen.findByTestId("team-search");
    await userEvent.type(search, SELLING.name, { delay: 40 });
    await waitFor(() => expect(screen.queryByTestId(`team-option-${WAREHOUSE.id}`)).toBeNull());
    await expect(screen.getByTestId(`team-option-${SELLING.id}`)).toBeInTheDocument();
  },
};

// THE MENU IS IN SECTIONS (owner, `the-sidebar-is-in-sections`) — Home leads with no heading, Analytic right after it
// (`the-analytic-entry-follows-home`), then the team's work, its money and its people, each under a small heading. Profile is the
// person's, so it is in the user card instead.
export const TheMenuIsInSections: Story = {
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
    await expect(lead.getAllByRole("link").map((link) => link.textContent)).toEqual(["Home", "Analytic"]);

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

// A WAREHOUSE's Inventories is in its operations, beside its orders — it sat under the money while the menu was one
// column, where stock read as a footnote to the books rather than the job.
export const AWarehousesInventoriesIsInItsOperations: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const operations = within(await canvas.findByTestId("nav-section-nav.sectionOperations"));

    await expect(operations.getByTestId("nav-group-nav.inventories")).toBeInTheDocument();
    await expect(operations.getByRole("link", { name: "Orders" })).toBeInTheDocument();
  },
};

// THE COUNT ON KEWAJIBAN — payments waiting for this team to confirm. Gudang Pusat has one: Toko Melati's transfer
// of 2.000.000, recorded and not yet confirmed (fixtures, liabilityPayments 602). No found stock waits here, so
// Kewajiban's is the only count.
export const LiabilityCountsWhatAwaitsConfirmation: Story = {
  beforeEach: () => {
    foundRequestsNoneWaiting();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Kewajiban sits in the accounts group (the-accounts-hold-what-moves-them): shut, the GROUP carries the count…
    const groupCount = await canvas.findByTestId("nav-group-count-nav.financialAccounts", {}, { timeout: 4000 });
    await expect(groupCount).toHaveTextContent("1");
    await expect(groupCount).toBeVisible();

    // …open, Kewajiban says it itself and the group's goes.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(canvas.getByTestId("nav-count-/liability")).toBeVisible());
    await expect(canvas.getByTestId("nav-count-/liability")).toHaveTextContent("1");
    await expect(canvas.queryByTestId("nav-group-count-nav.financialAccounts")).toBeNull();
    // Nothing else counts — a 0 is never drawn.
    await expect(canvasElement.querySelectorAll("[data-testid^='nav-count-']")).toHaveLength(1);
  },
};

// THE COUNT ON FOUND STOCK (owner, `found-stock-sits-after-stock-opname-with-its-count`) — the warehouse's found requests
// waiting for approval. Gudang Pusat has three (foundRequestFixtures.ts: #301, #302, #303). Found Stock sits right after
// Stock Opname; shut, the Inventories group carries the count, as the accounts group carries Kewajiban's.
export const FoundStockCountsWhatWaits: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const groupCount = await canvas.findByTestId("nav-group-count-nav.inventories", {}, { timeout: 4000 });
    await expect(groupCount).toHaveTextContent("3");

    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByTestId("nav-count-/inventories/found-stock")).toBeVisible());
    await expect(canvas.getByTestId("nav-count-/inventories/found-stock")).toHaveTextContent("3");
    await expect(canvas.queryByTestId("nav-group-count-nav.inventories")).toBeNull();

    // Right after Stock Opname.
    const links = [...canvas.getByTestId("nav-group-nav.inventories").querySelectorAll("a")].map((a) => a.getAttribute("href"));
    await expect(links.indexOf("/inventories/found-stock")).toBe(links.indexOf("/inventories/opname/sessions") + 1);
    await expect(linkTo(canvasElement, "/inventories/found-stock")).toHaveTextContent("Found Stock");
  },
};

// Asked again on every navigation — the sidebar never remounts. The three are decided elsewhere; the next screen's
// sidebar says so, and a 0 is never drawn.
export const TheFoundCountIsAskedAgainOnNavigation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("nav-group-count-nav.inventories", {}, { timeout: 4000 })).toHaveTextContent("3");

    foundRequestsNoneWaiting();
    await userEvent.click(canvas.getByRole("link", { name: "Products" }));

    await waitFor(() => expect(canvas.queryByTestId("nav-group-count-nav.inventories")).toBeNull());
  },
};

// Nothing waiting: Found Stock is offered with no number — never a 0.
export const NothingWaitingCarriesNoFoundCount: Story = {
  beforeEach: () => {
    foundRequestsNoneWaiting();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Found Stock" })).toBeVisible());
    // Kewajiban's count still arrives — so the reads have answered — and Found Stock's never does.
    await canvas.findByTestId("nav-group-count-nav.financialAccounts", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("nav-count-/inventories/found-stock")).toBeNull();
    await expect(canvas.queryByTestId("nav-group-count-nav.inventories")).toBeNull();
  },
};

// STAFF see Found Stock — their own reports — with NO number: the warehouse-wide figure is the deciders', and staff
// approve nothing (the-reporter-may-withdraw-their-found).
export const StaffSeeFoundStockWithoutACount: Story = {
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.inventories"));
    await waitFor(() => expect(canvas.getByRole("link", { name: "Found Stock" })).toBeVisible());
    await new Promise((r) => setTimeout(r, 300));
    await expect(canvas.queryByTestId("nav-count-/inventories/found-stock")).toBeNull();
    await expect(canvas.queryByTestId("nav-group-count-nav.inventories")).toBeNull();
  },
};

// A selling team has no Found Stock — a found at the shelf is the warehouse's.
export const ASellingTeamHasNoFoundStock: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());
    await expect(linkTo(canvasElement, "/inventories/found-stock")).toBeNull();
  },
};

// Profile from the user card — the person's page, beside their theme and language.
export const ProfileIsInTheUserCard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("user-menu"));
    const profile = await screen.findByTestId("user-menu-profile");
    await waitFor(() => expect(profile).toBeVisible());
    await expect(profile).toHaveTextContent("Profile");
    await userEvent.click(profile);
    await waitFor(() => expect(screen.queryByTestId("user-menu-profile")).toBeNull());
  },
};

// A SUB-MENU ITEM HAS NO ICON (owner, provisional, `a-submenu-item-has-no-icon`) — the icon is the front level's: the
// group header keeps its own, and a top-level item keeps its own. Under the rail a child is its name alone.
export const ASubmenuItemHasNoIcon: Story = {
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

// ── Collapsed (`the-sidebar-collapses-to-its-icons`) ────────────────────────────────────────────

const sidebarWidth = (canvas: ReturnType<typeof within>) =>
  Math.round(canvas.getByTestId("sidebar").getBoundingClientRect().width);

// THE SIDEBAR COLLAPSES TO ITS ICONS (owner) — the « in the logo row takes it to 64px: a section's heading becomes a
// line, an item its icon (its name kept for a screen reader and shown in a tooltip). The choice is remembered.
export const TheSidebarCollapsesToItsIcons: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeVisible());
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));

    await userEvent.click(canvas.getByTestId("sidebar-toggle"));
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(64));
    await expect(canvas.getByTestId("sidebar-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByText("Operations")).toBeNull();
    const shops = canvas.getByRole("link", { name: "Shops" });
    await expect(shops).not.toHaveTextContent("Shops");
    await expect(localStorage.getItem("wh-sidebar-collapsed")).toBe("1");

    // A tooltip names the icon.
    await userEvent.hover(shops);
    await waitFor(() => expect(screen.getByText("Shops")).toBeVisible());

    await userEvent.click(canvas.getByTestId("sidebar-toggle"));
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));
    await expect(localStorage.getItem("wh-sidebar-collapsed")).toBe("0");
  },
};

// …remembered: a browser that collapsed it opens collapsed.
export const ACollapsedSidebarStaysCollapsed: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeInTheDocument());
    await expect(sidebarWidth(canvas)).toBe(64);
  },
};

// Ctrl+B toggles it — but not while somebody is typing in a field.
export const CtrlBTogglesTheSidebar: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("link", { name: "Shops" })).toBeVisible());

    await userEvent.keyboard("{Control>}b{/Control}");
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(64));
    await userEvent.keyboard("{Control>}b{/Control}");
    await waitFor(() => expect(sidebarWidth(canvas)).toBe(258));

    // In the team switcher's search box, Ctrl+B is the field's.
    await userEvent.click(canvas.getByTestId("team-switcher"));
    await userEvent.click(await screen.findByTestId("team-search-mine"));
    const search = await screen.findByTestId("team-search");
    await userEvent.click(search);
    await userEvent.keyboard("{Control>}b{/Control}");
    await expect(sidebarWidth(canvas)).toBe(258);
  },
};

// COLLAPSED, A GROUP OPENS A FLYOUT — on a click, never a hover: its name and its children, by name and without
// icons (`a-submenu-item-has-no-icon`). Escape shuts it; so does going somewhere.
export const ACollapsedGroupOpensAFlyout: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("nav-group-toggle-nav.products"));
    const flyout = await screen.findByTestId("nav-flyout-nav.products");
    await waitFor(() => expect(flyout).toBeVisible());
    await expect(flyout).toHaveTextContent("Products");
    const mine = within(flyout).getByRole("link", { name: "My Product" });
    await expect(mine.querySelector("svg")).toBeNull();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("nav-flyout-nav.products")).toBeNull());

    // Going somewhere from it closes it.
    await userEvent.click(canvas.getByTestId("nav-group-toggle-nav.products"));
    const reopened = await screen.findByTestId("nav-flyout-nav.products");
    await userEvent.click(await within(reopened).findByRole("link", { name: "Discover Product" }));
    await waitFor(() => expect(screen.queryByTestId("nav-flyout-nav.products")).toBeNull());
  },
};

// Collapsed, Kewajiban's count rides its icon's corner — Gudang Pusat's one payment awaiting confirmation.
export const ACollapsedCountRidesTheIcon: Story = {
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // Kewajiban is a child of the accounts group, so the count rides the GROUP's icon (the-accounts-hold-what-moves-them).
    const count = await canvas.findByTestId("nav-group-count-nav.financialAccounts", {}, { timeout: 4000 });
    await expect(count).toHaveTextContent("1");
    await expect(canvas.getByTestId("nav-group-toggle-nav.financialAccounts")).toContainElement(count);
  },
};

// THE WORKSPACE OPENS UNDER ITS CARD (owner: *"workspace, di panel aja langsung di bawahnya"*,
// `the-workspace-opens-under-its-card`) — a panel straight below the switcher, as wide as it; not a dialog in the
// middle of the screen.
export const TheWorkspaceOpensUnderItsCard: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const card = await canvas.findByTestId("team-switcher", {}, { timeout: 4000 });
    await userEvent.click(card);
    const panel = await screen.findByTestId("team-switcher-panel");
    await waitFor(() => expect(panel).toBeVisible());
    // Not the centred dialog — no backdrop dims the page.
    await expect(document.querySelector("[data-scope='dialog'][data-part='backdrop']")).toBeNull();

    const c = card.getBoundingClientRect();
    // Measured once the panel has finished growing in — it opens with a scale.
    await waitFor(() => {
      const p = panel.getBoundingClientRect();
      expect(Math.round(p.top - c.bottom)).toBe(6);
      expect(Math.round(p.left)).toBe(Math.round(c.left));
      expect(Math.round(p.width)).toBe(Math.round(c.width));
    });

    // ⚠ Not by picking a team — a pick hard-reloads the app (switching re-scopes everything), which a story
    // cannot survive. Escape closes it, as an outside click does.
    await expect(within(panel).getByTestId(`team-option-${SELLING.id}`)).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("team-switcher-panel")).toBeNull());
  },
};

// …and collapsed, beside the avatar, to the right of the rail.
export const ACollapsedWorkspaceOpensBesideTheRail: Story = {
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const panel = await screen.findByTestId("team-switcher-panel");
    await waitFor(() => expect(panel).toBeVisible());
    await waitFor(() =>
      expect(panel.getBoundingClientRect().left).toBeGreaterThanOrEqual(canvas.getByTestId("sidebar").getBoundingClientRect().right),
    );
  },
};

// SETTLEMENT IS ONE SUB-MENU (settlement-is-one-sub-menu) — the payouts, their report and their imports were three
// siblings each saying "Settlement"; under one heading the children say only which screen: List · Report · Import. The
// routes are the same.
export const SettlementIsOneSubMenu: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await expect(finance.queryByRole("link", { name: "Settlement Report" })).toBeNull();
    await expect(finance.queryByRole("link", { name: "Settlement Imports" })).toBeNull();
    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.settlement"));
    await waitFor(() => expect(finance.getByRole("link", { name: "List" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "List" })).toHaveAttribute("href", "/settlement");
    await expect(finance.getByRole("link", { name: "Report" })).toHaveAttribute("href", "/settlement/report");
    await expect(finance.getByRole("link", { name: "Import" })).toHaveAttribute("href", "/settlement/imports");
  },
};

// …and a CS, who only imports, gets that one link flat under its full name — a group of one is a heading over a link.
export const ACsGetsTheImportFlat: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await expect(finance.getByRole("link", { name: "Settlement Imports" })).toHaveAttribute("href", "/settlement/imports");
    await expect(finance.queryByTestId("nav-group-toggle-nav.settlement")).toBeNull();
  },
};

// THE ACCOUNTS HOLD WHAT MOVES THEM (the-accounts-hold-what-moves-them) — one group: the accounts, their report, and the
// two flows that move them, Biaya and Kewajiban; settlement stays its own group after it.
export const TheAccountsHoldWhatMovesThem: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    const groups = Array.from(
      canvas.getByTestId("nav-section-nav.sectionFinance").querySelectorAll("[data-testid^='nav-group-toggle-']"),
    ).map((g) => g.getAttribute("data-testid"));
    await expect(groups).toEqual(["nav-group-toggle-nav.financialAccounts", "nav-group-toggle-nav.settlement"]);

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "Accounts" })).toHaveAttribute("href", "/financial-accounts");
    await expect(finance.getByRole("link", { name: "Account Report" })).toHaveAttribute("href", "/financial-accounts/report");
    await expect(finance.getByRole("link", { name: "Expenses" })).toHaveAttribute("href", "/expenses");
    await expect(finance.getByRole("link", { name: "Liability" })).toHaveAttribute("href", "/liability");
  },
};

// …and someone who is not a manager sees the accounts and their report alone — Biaya and Kewajiban keep their gate.
export const AMemberSeesTheAccountsAlone: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_CS)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    await expect(finance.getByRole("link", { name: "Account Report" })).toBeVisible();
    await expect(finance.queryByRole("link", { name: "Expenses" })).toBeNull();
    await expect(finance.queryByRole("link", { name: "Liability" })).toBeNull();
  },
};

/**
 * docs/acceptances/balance/position.md 9 — `warehouse:staff` wants to see what is owed → cannot see liability: a
 * warehouse's staff finds the accounts and their report, and no Liability (Kewajiban) — as a selling CS does
 * (`A Member Sees The Accounts Alone` above, the given's `selling:cs`).
 */
export const AWarehouseStaffSeesNoLiability: Story = {
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const finance = within(await canvas.findByTestId("nav-section-nav.sectionFinance"));

    await userEvent.click(finance.getByTestId("nav-group-toggle-nav.financialAccounts"));
    await waitFor(() => expect(finance.getByRole("link", { name: "Accounts" })).toBeVisible());
    // By its address, not its name: a warehouse's Liability carries its waiting count in its name ("Liability 1").
    await expect(canvasElement.querySelector('a[href="/liability"]')).toBeNull();
  },
};
