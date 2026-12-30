import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { teams } from "../../../.storybook/fixtures";
import { manySuppliers } from "../../../.storybook/supplierFixtures";
import { addSupplierRows } from "../../../.storybook/supplierStub";
import { asAdminTeam, asPlatformOnly, asRole, withExtraTeams } from "../../../.storybook/sessionScenario";
import { layerHears } from "../../components/chrome/layerStory";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { A_HUNDRED_MORE_TEAMS, more, NINETEEN_MORE_TEAMS, pickedLast } from "../teamSwitcherStory";
import { DesktopLayout } from "./DesktopLayout";
import { SUPPLIER_ROUTES } from "../../../.storybook/supplierRoutes";

// THE DESKTOP APP SHELL — the sidebar beside the routed page, nothing above it (`the-desktop-shell-has-no-top-bar`).
// (The phone's shell is a different component with its own stories: Layouts/Mobile.)
//
// The menu's own rules live in Sidebar.stories.tsx, beside the component that owns them. What is left
// here is what only exists once the halves are ASSEMBLED:
//
//   | the seam            | what goes wrong if it slips                                         |
//   | ------------------- | ------------------------------------------------------------------- |
//   | no top bar          | a header creeps back over every page                                 |
//   | route → canvas      | a page paints its own background and two screens drift apart          |
//   | the non-member strip| a Root override reads as ordinary membership                          |
//
// The team is chosen by planting the current-team key before the providers mount (`asTeam`) — the
// same thing the team switcher does. The shell has no prop for it, and should not: the whole app is
// scoped by that one selection.

const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLING = teams[1]!; // Toko Melati (12)

// The shell is a PARENT ROUTE with an <Outlet/>, so a story has to mount it as one — rendering
// <DesktopLayout/> bare would give it no page and no location to derive anything from. The children are
// markers rather than the real pages: this file is about the frame, and mounting a real screen here
// would report that screen's failures against the shell.
const SHELL: RouteObject = {
  path: "/",
  element: <DesktopLayout />,
  children: [
    { index: true, element: <Text data-testid="at-home">at-home</Text> },
    marker("products", "at-products"),
    marker("order-drafts", "at-order-drafts"),
    marker("inventories/batches/:batchId", "at-batch-detail"),
    // Every OTHER menu link needs somewhere to land: an <a> to a route the router does not know
    // throws a 404 element in place of the whole shell, which would read as the nav having broken.
    marker("*", "at-elsewhere"),
  ],
};

const at = (path: string) => routedPage([SHELL], path);

// …and ONE REAL SCREEN, for looking at a page in its frame (owner: *"di appshell desktop aku mau ada story untuk contoh
// pagenya"*): the team's supplier list. It is the screen that carries every rule a page owes the shell — a title with
// its subtitle, the shared FilterBar, a banded table, labelled actions, the growing pager — so it is the one
// to judge the frame against. Only the stories that NAME it mount it; the rule stories above stay on markers.
const WITH_A_PAGE: RouteObject = {
  ...SHELL,
  // The list and everything it opens — a supplier's page, Discover, the report — the app's own paths.
  children: [...SUPPLIER_ROUTES, marker("*", "at-elsewhere")],
};
const AtTheSupplierList = routedPage([WITH_A_PAGE], "/inventories/suppliers");

const AtHome = at("/");
const AtDrafts = at("/order-drafts");
const AtBatchDetail = at("/inventories/batches/301");

const meta = {
  title: "Layouts/Desktop/AppShell",
  component: DesktopLayout,
  parameters: {
    // The shell reads BOTH contexts on every path — `useAuth()` for the identity in the user card,
    // `useTeam()` for the scope the entire menu is built from (and `useTeam()` throws without it).
    signedIn: true,
    // It builds its own data router (see pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <AtHome />,
} satisfies Meta<typeof DesktopLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

// The whole screen a warehouse crew works in.
export const WarehouseTeam: Story = {};

// …and a selling team's, from the same component: a different sidebar, the same frame.
export const SellingTeam: Story = {
  beforeEach: asTeam(SELLING.id),
};

// AN EXAMPLE PAGE IN THE FRAME — Toko Melati's supplier list, as its owner sees it: the sidebar with *My Supplier* lit,
// the page in the page gutter beside it.
export const AnExamplePage: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    // A FULL LIST (owner: *"mobile dan desktop suppliernya full"*) — 24 more of Toko Melati's suppliers for this story
    // alone, so the page is seen full: a page of twenty and a second one in the pager.
    addSupplierRows(manySuppliers(SELLING.id, 24));
  },
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(canvas.getByRole("main"));

    await main.findByTestId("suppliers-page", {}, { timeout: 4000 });
    const table = await main.findByTestId("suppliers-table", {}, { timeout: 4000 });
    // Full: a page of twenty, and a second page waiting in the pager.
    await waitFor(() => expect(within(table).getAllByRole("row")).toHaveLength(1 + 20));
    await expect(main.getByTestId("suppliers-pager-page-2")).toBeVisible();
    await waitFor(() =>
      expect(within(canvas.getByRole("complementary")).getByRole("link", { name: "My Supplier" })).toHaveAttribute(
        "aria-current",
        "page",
      ),
    );
  },
};

// …AND IT OPENS ITS DETAIL — a supplier opens its page inside the frame, *My Supplier* still lit, and Back returns to
// the list (the shell's example page walks the app's own routes, .storybook/supplierRoutes.tsx).
export const AnExamplePageOpensItsDetail: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(canvas.getByRole("main"));

    await userEvent.click(await main.findByTestId("supplier-row-31", {}, { timeout: 4000 }));
    await main.findByTestId("supplier-detail-page", {}, { timeout: 4000 });
    await expect(main.getByTestId("supplier-detail-name")).toHaveTextContent("PT Sumber Makmur");
    await expect(within(canvas.getByRole("complementary")).getByRole("link", { name: "My Supplier" })).toHaveAttribute("aria-current", "page");

    await userEvent.click(main.getByTestId("supplier-detail-back"));
    await main.findByTestId("suppliers-page", {}, { timeout: 4000 });
  },
};

// THE WORKSPACE WINDOW OVER A PAGE (`the-workspace-is-a-window-in-the-middle`) — Toko Melati's owner, in 24 teams, opens
// *Ganti Tim* from the card: the window in the middle over the dimmed supplier list. The 1440 pictures of its accept.
const inManyTeams = () => {
  asTeam(SELLING.id)();
  asRole(Role.SELLING_OWNER)();
  withExtraTeams(NINETEEN_MORE_TEAMS)();
  pickedLast([SELLING, WAREHOUSE, more("Toko Kamboja"), more("Toko Sakura")])();
  addSupplierRows(manySuppliers(SELLING.id, 24));
};

async function openTheWorkspace(canvasElement: HTMLElement, pageTestId = "suppliers-page"): Promise<HTMLElement> {
  const canvas = within(canvasElement);

  await within(canvas.getByRole("main")).findByTestId(pageTestId, {}, { timeout: 4000 });
  // The card is drawn once the memberships are in — a marker page is there before them.
  await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
  const window = await screen.findByTestId("team-switcher-window");
  await layerHears(window);

  return window;
}

export const TheWorkspaceWindowWithManyTeams: Story = {
  beforeEach: inManyTeams,
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const window = await openTheWorkspace(canvasElement);

    await expect(within(window).getByTestId("team-recent")).toBeVisible();
    await expect(within(window).getByTestId("team-group-selling")).toHaveTextContent("Selling · 19");
    await expect(within(window).getByTestId("team-pager-selling-page-1")).toBeVisible();
  },
};

// …each type group paging on its own (follow-up 2): Selling on its second page, the 7 left of its 19, ‹ [2] › on its
// heading; the warehouse group on its one page, ‹ [1] ›.
export const TheWorkspaceWindowOnAGroupsSecondPage: Story = {
  beforeEach: inManyTeams,
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const window = await openTheWorkspace(canvasElement);

    await userEvent.click(within(window).getByTestId("team-pager-selling-next"));
    await waitFor(() => expect(within(window).getByTestId("team-pager-selling-page-2")).toBeVisible());
    await expect(within(window).getByTestId("team-pager-warehouse-page-1")).toBeVisible();
  },
};

// …typing narrows every group at once, the first hit lit for Enter.
export const TheWorkspaceWindowSearched: Story = {
  beforeEach: inManyTeams,
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const window = await openTheWorkspace(canvasElement);

    await userEvent.type(screen.getByTestId("team-search"), "ma", { delay: 30 });
    await waitFor(() => expect(within(window).queryByTestId("team-recent")).toBeNull());
    await waitFor(() => expect(window.querySelector("[data-active]")).not.toBeNull());
  },
};

// …and Root, over a hundred and more teams, on its *All teams* tab: a group per type, each on its own server page of
// 12 with its pager — Warehouse ‹ [1] › with both arrows off, Selling ‹ [1] › of 119.
export const RootsWorkspaceWindowOnAllTeams: Story = {
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asPlatformOnly(Role.ROOT, [WAREHOUSE.id])();
    withExtraTeams(A_HUNDRED_MORE_TEAMS)();
  },
  play: async ({ canvasElement }) => {
    const window = await openTheWorkspace(canvasElement, "at-home");

    await userEvent.click(within(window).getByTestId("team-tab-all"));
    await waitFor(() => expect(within(window).getByTestId("team-pager-selling")).toBeVisible(), { timeout: 4000 });
    await expect(within(window).queryByTestId("team-more")).toBeNull();
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// NO TOP BAR (owner: *"di app shell, kita tidak perlu heading yang ada breadcrumbnya"*) — the page starts at the top,
// beside the sidebar: no header landmark, no breadcrumb, no search, no bell over the page (notifications are the
// sidebar's *Notifikasi* item — notifications-open-from-a-menu-item-and-their-page), no hamburger. The team and the screen
// are the sidebar's to say — the switcher, and the lit item.
export const TheShellHasNoTopBar: Story = {
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDrafts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sidebar = within(await canvas.findByRole("complementary"));

    // Drafts is an item of its own, in Pesanan (the-drafts-are-a-list-of-their-own,
    // the-menu-is-back-to-inventaris-and-pesanan).
    await waitFor(() =>
      expect(sidebar.getByRole("link", { name: "Drafts" })).toHaveAttribute("aria-current", "page"),
    );
    await expect(canvas.queryByRole("banner")).toBeNull();
    await expect(canvas.getAllByRole("navigation")).toHaveLength(1);
    await expect(canvas.queryByTestId("sidebar-hamburger")).toBeNull();
    await expect(canvas.queryByTestId("global-search")).toBeNull();
    await expect(canvas.queryByTestId("notifications")).toBeNull();

    // The page starts at the top of the window.
    await expect(Math.round(canvas.getByRole("main").getBoundingClientRect().top)).toBe(0);
  },
};

// EVERY PAGE IS ON ONE CANVAS (every-page-is-on-one-canvas) — the shell paints no page a ground of its own. The batch
// page, the one a route once painted grey, sits on the app's own ground as every other page does.
export const EveryPageIsOnOneCanvas: Story = {
  name: "Every page on one canvas",
  render: () => <AtBatchDetail />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("at-batch-detail")).toBeInTheDocument());
    // <main> draws no background: what shows is the app's ground, the same under every route.
    await expect(window.getComputedStyle(canvas.getByRole("main")).backgroundColor).toBe("rgba(0, 0, 0, 0)");
  },
};

// a-non-member-root-acts-under-a-strip — Root, a member of the root team only, picked Toko Melati from the
// switcher's All teams. The team is restored BY ID (it is not a membership), and every page says whose reach
// this is: a write here is an override, and must never look like ordinary membership.
export const RootInATeamTheyAreNotIn: Story = {
  beforeEach: () => {
    asPlatformOnly(Role.ROOT)();
    asTeam(SELLING.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const strip = await canvas.findByTestId("not-member-strip", {}, { timeout: 4000 });
    await expect(strip).toHaveTextContent("acting as Root");
  },
};

// the-admin-team-monitors-read-only — a member of the admin team picked Gudang Pusat from All teams. It is restored BY
// ID and only READ: the strip says so, calm rather than the override's warning; the user card says *Monitoring*, never
// the Owner role the screens are drawn for (the screen role); and the menu is the warehouse type's own, Settings
// included.
export const TheAdminTeamMonitorsReadOnly: Story = {
  beforeEach: () => {
    asAdminTeam()();
    asTeam(WAREHOUSE.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const strip = await canvas.findByTestId("monitoring-strip", {}, { timeout: 4000 });
    await expect(strip).toHaveTextContent("Monitoring — read-only");
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();

    await expect(canvas.getByText("Monitoring")).toBeVisible();
    await expect(canvas.queryByText("Warehouse Owner")).toBeNull();
    await expect(canvasElement.querySelector('a[href="/settings"]')).not.toBeNull();
  },
};

// …and a member sees no strip: it is said only when it is true.
export const AMemberSeesNoStrip: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The switcher renders once the memberships have loaded — only then is "no strip" an answer.
    await canvas.findByTestId("team-switcher", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();
  },
};
