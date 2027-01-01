import type { Meta, StoryObj } from "@storybook/react-vite";
import { Link, type RouteObject } from "react-router-dom";
import { Box, Button, Flex, Text } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { teams } from "../../../.storybook/fixtures";
import { manySuppliers } from "../../../.storybook/supplierFixtures";
import { addSupplierRows } from "../../../.storybook/supplierStub";
import { asAdminTeam, asPlatformOnly, asRole, withExtraTeams, withTeamName } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { PhoneFoot } from "../../components/chrome/PhoneFoot";
import { layerHasTheFocus } from "../../components/chrome/layerStory";
import { atThePhonesFoot } from "../../components/chrome/phoneFootStory";
import { fillIn } from "../../components/inputs/fillInStory";
import { userEvent } from "../../lib/userEventStory";
import { FILLS_PHONE } from "../shell";
import { more, NINETEEN_MORE_TEAMS, pickedLast } from "../teamSwitcherStory";
import { MobileLayout } from "./MobileLayout";
import { SUPPLIER_ROUTES } from "../../../.storybook/supplierRoutes";

// THE MOBILE APP SHELL — the page and a bottom tab bar; no top bar (`the-phone-shell-has-no-top-bar`).
//
// Its halves' own rules live beside them (BottomNav.stories, MenuSheet.stories). What is left here is
// what only exists once they are ASSEMBLED — and every one of these is a seam where the halves have
// to agree:
//
//   | the seam           | what goes wrong if it slips                                          |
//   | ------------------ | -------------------------------------------------------------------- |
//   | route ↔ tab bar    | a claimed route lights no tab, and nothing else says where you are     |
//   | More tab ↔ sheet   | the bar opens a sheet only the sheet knows how to close               |
//   | route → canvas     | a page paints its own background and two screens drift apart          |
//
// ⚠ IT IS MOUNTED DIRECTLY, never through [Layout]. Layout picks a shell from a media query, and the
// story runner has ONE fixed viewport — going through the picker would test the browser's width
// rather than this component. The `viewport` global below is for the workbench, where the point is to
// LOOK at it on a phone-shaped canvas; it has no effect on the assertions.
const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLING = teams[1]!; // Toko Melati (12)

const SHELL: RouteObject = {
  path: "/",
  element: <MobileLayout />,
  children: [
    { index: true, element: <Text data-testid="at-home">at-home</Text> },
    marker("products", "at-products"),
    marker("order-drafts", "at-order-drafts"),
    marker("users", "at-users"),
    marker("inventories/batches/:batchId", "at-batch-detail"),
    // A page with something that STICKS — a detail page's title bar, in small (a-phone-sticks-at-the-screens-top).
    {
      path: "sticky-probe",
      element: (
        <Box>
          <Box position="sticky" top="0" h="12" bg="bg" borderBottomWidth="1px" data-testid="sticky-probe">
            stuck
          </Box>
          <Box h="3000px" />
        </Box>
      ),
    },
    // A page that FILLS the screen over the tab bar, something of it at the foot (a-phones-tab-button-sits-at-the-foot).
    {
      path: "fill-probe",
      element: (
        <Flex {...FILLS_PHONE} direction="column" flex="1" data-testid="fill-probe">
          <Text>short</Text>
          <Box mt="auto" data-testid="fill-probe-foot">
            foot
          </Box>
        </Flex>
      ),
    },
    // A page that keeps its act at the foot of the screen (a-foot-button-takes-the-tab-bars-place).
    {
      path: "foot-probe",
      element: (
        <Flex {...FILLS_PHONE} direction="column" flex="1">
          <Box h="1500px" flexShrink={0} />
          <Link to="/">back</Link>
          <PhoneFoot testId="foot-probe">
            <Button size="md" w="full">
              Act
            </Button>
          </PhoneFoot>
        </Flex>
      ),
    },
    // Every OTHER menu link needs somewhere to land: an <a> to a route the router does not know
    // throws a 404 element in place of the whole shell, which would read as the nav having broken.
    marker("*", "at-elsewhere"),
  ],
};

const at = (path: string) => routedPage([SHELL], path);

// …and ONE REAL SCREEN, for looking at a page in its frame (after the desktop's): the team's
// supplier list, the same page as Layouts/Desktop/AppShell's example — here as a phone reads it, a block per supplier,
// the search and a Filter button. Only the story that NAMES it mounts it; the rule stories stay on markers.
const WITH_A_PAGE: RouteObject = {
  ...SHELL,
  // The list and everything it opens — a supplier's page, Discover, the report — the app's own paths.
  children: [...SUPPLIER_ROUTES, marker("*", "at-elsewhere")],
};
const AtTheSupplierList = routedPage([WITH_A_PAGE], "/inventories/suppliers");

const AtHome = at("/");
const AtDrafts = at("/order-drafts");
const AtUsers = at("/users");
const AtBatchDetail = at("/inventories/batches/301");
const AtStickyProbe = at("/sticky-probe");
const AtFillProbe = at("/fill-probe");
const AtFootProbe = at("/foot-probe");

const meta = {
  title: "Layouts/Mobile/AppShell",
  component: MobileLayout,
  parameters: {
    // It reads BOTH contexts — `useAuth()` for the identity in the More sheet, `useTeam()` for the
    // scope both the tab bar and the menu are built from (and `useTeam()` throws without it).
    signedIn: true,
    // It builds its own data router (see pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  globals: { viewport: { value: "mobile2" } },
  beforeEach: asTeam(WAREHOUSE.id),
  render: () => <AtHome />,
} satisfies Meta<typeof MobileLayout>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

// The screen a warehouse crew actually holds: Orders and Restock a thumb away, everything else in More.
export const WarehouseTeam: Story = {};

// …and a selling team's, from the same component — a different bar, the same frame.
export const SellingTeam: Story = {
  beforeEach: asTeam(SELLING.id),
};

// AN EXAMPLE PAGE IN THE FRAME — Toko Melati's supplier list on a phone, as its owner sees it: the top bar naming the
// screen, the page in the phone's gutter, the tab bar under it.
export const AnExamplePage: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    // A FULL LIST (owner) — 24 more of Toko Melati's suppliers for this story
    // alone, so the page is seen full: a page of twenty and a second one in the pager.
    addSupplierRows(manySuppliers(SELLING.id, 24));
  },
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = within(canvas.getByRole("main"));

    await main.findByTestId("suppliers-page", {}, { timeout: 4000 });
    // A phone reads the list as blocks — no table headings.
    const list = await main.findByTestId("suppliers-table", {}, { timeout: 4000 });
    await expect(within(list).queryAllByRole("columnheader")).toHaveLength(0);
    // Full: twenty blocks on the first page.
    await waitFor(() => expect(within(list).getAllByTestId(/^supplier-row-\d+$/)).toHaveLength(20));
    // No top bar — the page's own title is the first thing on screen (the-phone-shell-has-no-top-bar).
    await expect(canvas.queryByRole("banner")).toBeNull();
    await expect(Math.round(canvas.getByRole("main").getBoundingClientRect().top)).toBe(0);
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
    await expect(canvas.queryByRole("banner")).toBeNull();

    await userEvent.click(main.getByTestId("supplier-detail-back"));
    await main.findByTestId("suppliers-page", {}, { timeout: 4000 });
  },
};

// THE PAGE'S END CLEARS THE BUBBLE (`the-phone-page-clears-the-bubble`) —
// scrolled to the bottom, the centred pager sits above the workspace bubble that rises out of the tab bar.
export const ThePageEndClearsTheBubble: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
    addSupplierRows(manySuppliers(SELLING.id, 24));
  },
  render: () => <AtTheSupplierList />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = canvas.getByRole("main");
    const pager = await within(main).findByTestId("suppliers-pager", {}, { timeout: 4000 });
    const bubble = await within(await canvas.findByTestId("bottom-nav")).findByTestId("team-switcher", {}, { timeout: 4000 });

    main.scrollTop = main.scrollHeight;
    await waitFor(() =>
      expect(pager.getBoundingClientRect().bottom).toBeLessThan((bubble.firstElementChild as HTMLElement).getBoundingClientRect().top),
    );
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// NO TOP BAR (`the-phone-shell-has-no-top-bar`) — the page
// starts at the top, its own title naming it, as on the desktop. No banner, no screen name over the page, no bell over
// it — the phone's notifications are a dot on ☰ and the More sheet's first line, opening the Notifikasi page
// (notifications-open-from-a-menu-item-and-their-page, Features/Notifications/Shell); where you are is the lit tab.
export const ThePhoneShellHasNoTopBar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("bottom-nav");

    await expect(canvas.queryByRole("banner")).toBeNull();
    await expect(canvas.queryByTestId("mobile-title")).toBeNull();
    await expect(canvas.queryByTestId("notifications")).toBeNull();
    await expect(Math.round(canvas.getByRole("main").getBoundingClientRect().top)).toBe(0);

    // WHAT STICKS, STICKS AT THE SCREEN'S TOP (a-phone-sticks-at-the-screens-top) — <main> is the scroller and carries no
    // padding: a sticky element sticks at its scroller's padding edge, so a gutter there was a gap over every sticky bar.
    // The gutter is on the box inside it.
    const main = canvas.getByRole("main");
    await expect(getComputedStyle(main).paddingTop).toBe("0px");
    await expect(getComputedStyle(main.firstElementChild as HTMLElement).paddingTop).not.toBe("0px");
  },
};

// …AND PROVED BY SCROLLING (a-phone-sticks-at-the-screens-top) — a
// page's sticky bar, scrolled under, stands at <main>'s very top edge: no gap for the page to show through.
export const WhatSticksSticksAtTheTop: Story = {
  name: "What sticks, sticks at the top",
  render: () => <AtStickyProbe />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const probe = await canvas.findByTestId("sticky-probe", {}, { timeout: 4000 });
    const main = canvas.getByRole("main");

    main.scrollTop = 600;
    await waitFor(() => expect(main.scrollTop).toBeGreaterThan(500));
    await expect(Math.round(probe.getBoundingClientRect().top)).toBe(Math.round(main.getBoundingClientRect().top));
  },
};

// A SHORT PAGE THAT ASKS TO FILLS THE SCREEN OVER THE TAB BAR (a-phones-tab-button-sits-at-the-foot) — what it puts at its
// foot stands there, clear of the raised workspace bubble, and nothing scrolls.
export const APageMayFillTheScreen: Story = {
  render: () => <AtFillProbe />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const foot = await canvas.findByTestId("fill-probe-foot", {}, { timeout: 4000 });
    const main = canvas.getByRole("main");

    await waitFor(() =>
      expect(Math.abs(main.getBoundingClientRect().bottom - foot.getBoundingClientRect().bottom - 48)).toBeLessThanOrEqual(1),
    );
    await expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight);
    const bubble = await within(canvas.getByTestId("bottom-nav")).findByTestId("team-switcher", {}, { timeout: 4000 });
    await expect(foot.getBoundingClientRect().bottom).toBeLessThanOrEqual(bubble.getBoundingClientRect().top);
  },
};

// A PAGE'S ACT AT THE FOOT TAKES THE TAB BAR'S PLACE (a-foot-button-takes-the-tab-bars-place) — no tab bar while it is on
// the page, the button in sight wherever the page is scrolled to, the page's end clear of it; leaving brings the bar back.
export const AFootButtonTakesTheTabBarsPlace: Story = {
  name: "A foot button takes the tab bar's place",
  render: () => <AtFootProbe />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("foot-probe", {}, { timeout: 4000 });
    const button = canvas.getByRole("button", { name: "Act" });
    const main = canvas.getByRole("main");

    await waitFor(() => expect(canvas.queryByTestId("bottom-nav")).toBeNull());
    await atThePhonesFoot(button);
    main.scrollTop = main.scrollHeight;
    const back = canvas.getByRole("link", { name: "back" });
    await waitFor(() => expect(back.getBoundingClientRect().bottom).toBeLessThanOrEqual(button.getBoundingClientRect().top));
    await atThePhonesFoot(button);

    await userEvent.click(back);
    await canvas.findByTestId("at-home");
    await canvas.findByTestId("bottom-nav");
  },
};

// THE WORKSPACE IS THE TAB BAR'S CENTRE (owner, `the-workspace-is-the-tab-bars-centre`) — a round bubble of the team's
// avatar in the middle column, lifted above the bar's top line, the team's name under it; the top bar holds no control.
export const TheWorkspaceIsTheTabBarsCentre: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const nav = await canvas.findByTestId("bottom-nav");
    const bubble = await within(nav).findByTestId("team-switcher", {}, { timeout: 4000 });
    // The bubble is the ONE team switcher on a phone.
    await expect(canvas.getAllByTestId("team-switcher")).toHaveLength(1);
    await expect(bubble).toHaveAccessibleName(`Switch Team: ${WAREHOUSE.name}`);
    await waitFor(() => expect(within(bubble).getByTestId("team-switcher-name")).toHaveTextContent(WAREHOUSE.name));

    // In the middle column — two tabs either side — and raised out of the bar.
    const columns = Array.from(nav.children);
    await expect(columns).toHaveLength(5);
    await expect(columns[2]).toContainElement(bubble);
    // The ROUND part rises; the button around it is the tab's column.
    const n = nav.getBoundingClientRect();
    const r = (bubble.firstElementChild as HTMLElement).getBoundingClientRect();
    await expect(Math.abs(r.left + r.width / 2 - (n.left + n.width / 2))).toBeLessThan(2);
    await expect(r.top).toBeLessThan(n.top - 8);

    await userEvent.click(bubble);
    await waitFor(() => expect(screen.getByTestId("team-switcher-drawer")).toBeVisible());
  },
};

// A LONG TEAM NAME — cut to one line under the bubble, with an ellipsis, in a column a tab's width; the bar keeps its
// height and the bubble its place. The full name is the button's name, and the drawer's row.
const LONG_NAME = "Gudang Pusat Distribusi Jawa Barat Cikarang Utara";

export const ALongTeamName: Story = {
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    withTeamName(WAREHOUSE.id, LONG_NAME)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const nav = await canvas.findByTestId("bottom-nav");
    const label = await within(nav).findByTestId("team-switcher-name", {}, { timeout: 4000 });

    await waitFor(() => expect(label).toHaveTextContent(LONG_NAME));
    // One line, cut — not wrapped, not spilling into the tabs beside it. (A line clamp cuts by LINES, so what it hides
    // is height, not width.)
    await expect(label.scrollHeight).toBeGreaterThan(label.clientHeight);
    await expect(label.getBoundingClientRect().height).toBeLessThan(20);
    const column = canvas.getByTestId("bottom-nav-center").getBoundingClientRect();
    await expect(label.getBoundingClientRect().right).toBeLessThanOrEqual(column.right + 0.5);
    await expect(Math.round(nav.getBoundingClientRect().height)).toBe(56);

    await expect(within(nav).getByTestId("team-switcher")).toHaveAccessibleName(`Switch Team: ${LONG_NAME}`);
  },
};

// THE PHONE WORKSPACE KEEPS ITS SIZE (owner, `the-phone-workspace-keeps-its-size`) — the drawer is three-quarters of the screen
// whatever it holds: a search that leaves nothing does not drop it under the thumb.
export const TheWorkspaceKeepsItsSize: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const drawer = await screen.findByTestId("team-switcher-drawer");
    await waitFor(() => expect(Math.round(drawer.getBoundingClientRect().height)).toBe(Math.round(window.innerHeight * 0.75)));
    const before = Math.round(drawer.getBoundingClientRect().height);

    // The drawer takes the focus itself (its initialFocusEl) a frame after it opens, wherever the focus is: the search,
    // typed before that frame, lost its last keys to it (#588, the late-frame probe). So the focus is in first, then the
    // search is given its word in one go and read back.
    await layerHasTheFocus(drawer);
    const search = await screen.findByTestId("team-search");
    await fillIn(search, "zzz");
    await waitFor(() => expect(search).toHaveValue("zzz"));
    await waitFor(() => expect(screen.getByText("No teams found.")).toBeVisible());
    await expect(Math.round(drawer.getBoundingClientRect().height)).toBe(before);
  },
};

// THE DRAWER HOLDS THE WINDOW'S CONTENT (`the-workspace-is-a-window-in-the-middle`, its ⚠ phone reading) — the search,
// the type chips in one sideways row, *Terakhir dipakai*, then every team by type, A–Z, one team to a row — for a member
// of 24 teams.
export const TheWorkspaceDrawerWithManyTeams: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    withExtraTeams(NINETEEN_MORE_TEAMS)();
    pickedLast([SELLING, WAREHOUSE, more("Toko Kamboja"), more("Toko Sakura")])();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const drawer = await screen.findByTestId("team-switcher-drawer");
    await waitFor(() => expect(drawer).toBeVisible());
    await expect(within(drawer).getByTestId("team-recent")).toBeVisible();
    await expect(within(drawer).getByTestId("team-chip-selling")).toBeVisible();
    await expect(within(drawer).getByTestId("team-group-warehouse")).toHaveTextContent("Warehouse · 5");
    // Each type group pages on its own on the phone too, ‹ [n] › on its heading (follow-up 2).
    await expect(within(drawer).getByTestId("team-pager-warehouse-page-1")).toBeVisible();
    await expect(within(drawer).getAllByTestId(/^team-option-\d+$/)).toHaveLength(5 + 12);
  },
};

// THE BUBBLE OPENS THE WORKSPACE FROM THE BOTTOM (`the-phone-opens-its-panels-from-the-bottom`) — a drawer at
// the screen's foot, where the thumb is, never the whole screen.
export const TheChipOpensTheWorkspaceFromTheBottom: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const drawer = await screen.findByTestId("team-switcher-drawer");
    await waitFor(() => expect(drawer).toBeVisible());
    await expect(within(drawer).getByTestId(`team-option-${WAREHOUSE.id}`)).toBeVisible();

    await waitFor(() => {
      const r = drawer.getBoundingClientRect();
      expect(Math.round(r.bottom)).toBe(window.innerHeight);
      expect(r.top).toBeGreaterThan(0);
    });
  },
};

// ⚠ A CLAIMED ROUTE LIGHTS ITS TAB (nav.ts). Drafts sits in Pesanan in the menu but has no tab of its own, so the
// bar's Orders tab CLAIMS it (`alsoMatches`) — with no top bar, the lit tab is the shell's one statement of where you are.
export const AClaimedRouteLightsItsTab: Story = {
  beforeEach: asTeam(SELLING.id),
  render: () => <AtDrafts />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = within(await canvas.findByTestId("bottom-nav"));

    await waitFor(() =>
      expect(bar.getByRole("link", { name: "Orders" })).toHaveAttribute("aria-current", "page"),
    );
  },
};

// THE MORE TAB AND THE SHEET ARE THE TWO ENDS OF ONE CONTROL, and they live in different components:
// the tab opens it, and everything that closes it — a link, the close button, the backdrop — is the
// sheet's. This is the story that proves they are wired to each other.
export const MoreOpensTheSheetAndANavigationClosesIt: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("bottom-nav-more"));

    // The sheet is PORTALLED out of the shell, so it is on `screen` rather than in the canvas.
    const sheet = await screen.findByTestId("menu-sheet");
    await waitFor(() => expect(sheet).toBeVisible());

    // A link must both navigate and get out of the way — a menu left covering the screen it just
    // opened is a menu the person has to dismiss before they can read the answer they asked for.
    await userEvent.click(within(sheet).getByRole("link", { name: "Shops" }));

    await waitFor(() => expect(canvas.getByTestId("at-elsewhere")).toBeInTheDocument());
    await waitFor(() => expect(screen.queryByTestId("menu-sheet")).toBeNull());
  },
};

// A SCREEN THE BAR DOES NOT CARRY IS "MORE"'S — so there is always exactly one lit tab. Users is
// reached from the sheet and has no tab of its own; with nothing lit, the bar would be telling you
// that you are nowhere.
export const MoreIsLitWhenNoTabOwnsTheScreen: Story = {
  render: () => <AtUsers />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = await canvas.findByTestId("bottom-nav-more");

    await waitFor(() => expect(canvas.getByTestId("at-users")).toBeInTheDocument());
    await expect(more).toHaveAttribute("data-active");
    // …and it is the ONLY one, which is the half that would break silently: a bar can highlight two
    // tabs and still look deliberate.
    const bar = within(canvas.getByTestId("bottom-nav"));
    await expect(bar.getByRole("link", { name: "Home" })).not.toHaveAttribute("data-active");
  },
};

// EVERY PAGE IS ON ONE CANVAS (every-page-is-on-one-canvas) — on a phone too: the batch page, the one a route once
// painted grey, sits on the app's own ground as every other page does.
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

// the-admin-team-monitors-read-only — on a phone too: the admin team reading Toko Melati sees the Monitoring strip over
// the page, never the override strip. The strip is ONE component both shells mount, so they cannot disagree.
export const TheAdminTeamMonitorsReadOnly: Story = {
  beforeEach: () => {
    asAdminTeam()();
    asTeam(SELLING.id)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const strip = await canvas.findByTestId("monitoring-strip", {}, { timeout: 4000 });
    await expect(strip).toHaveTextContent("Monitoring — read-only");
    await expect(canvas.queryByTestId("not-member-strip")).toBeNull();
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
