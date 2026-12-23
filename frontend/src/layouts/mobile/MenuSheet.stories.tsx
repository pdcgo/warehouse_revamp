import type { Meta, StoryObj } from "@storybook/react-vite";
import type { RouteObject } from "react-router-dom";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { teams } from "../../../.storybook/fixtures";
import { asPlatformOnly, asRole } from "../../../.storybook/sessionScenario";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { MenuSheet } from "./MenuSheet";

// THE MORE SHEET — the mobile half that THINKS, and the desktop [Sidebar]'s opposite number.
//
// It draws the SAME menu from the same nav.ts, so what is worth pinning here is not "does the menu
// exist" (Sidebar's stories cover the menu's rules) but the three things this sheet does DIFFERENTLY,
// each of which is a deliberate trade the desktop refused:
//
//   | the sidebar does              | the sheet does                        | because                     |
//   | ----------------------------- | ------------------------------------- | --------------------------- |
//   | one group open at a time      | every group open, nested under the    | a full screen has the room; |
//   |                               | sidebar's own section headings        | collapsing costs a tap each |
//   | theme/lang/sign-out in a Menu | the sheet's PROFILE view, flat        | a popup on the layer that IS |
//   |                               |                                       | the dismissal               |
//   | closes on the ROUTE changing  | closes on the TAP                     | re-tapping the screen you    |
//   |                               |                                       | are on changes no route      |
//
// ⚠ EVERYTHING IS PORTALLED. A Drawer renders at the end of <body>, so every query below is on
// `screen`, never `within(canvasElement)` — the canvas is empty by design.
const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLING = teams[1]!; // Toko Melati (12)

const onClose = fn();

// A SPLAT route: the sheet renders no <Outlet/>, so this is what gives its links somewhere to land
// and lets the highlight move for real.
const at = (path: string, open = true) => {
  const route: RouteObject = { path: "*", element: <MenuSheet open={open} onClose={onClose} /> };

  return routedPage([route], path);
};

const AtHome = at("/");
const AtRestock = at("/inventories/restock");
const AtExpenses = at("/expenses");
const ROOT_TEAM_ID = 1n;

const meta = {
  title: "Layouts/Mobile/MenuSheet",
  component: MenuSheet,
  parameters: {
    // It reads BOTH contexts — `useAuth()` for the identity in the account block, `useTeam()` for the
    // scope the whole menu is built from (and `useTeam()` throws without it).
    signedIn: true,
    // It builds its own data router (see pageStory.tsx), so the shared MemoryRouter stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  globals: { viewport: { value: "mobile2" } },
  beforeEach: asTeam(WAREHOUSE.id),
  args: { open: true, onClose },
  render: () => <AtHome />,
} satisfies Meta<typeof MenuSheet>;

export default meta;
type Story = StoryObj<typeof meta>;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const WarehouseTeam: Story = {};

export const SellingTeam: Story = {
  beforeEach: asTeam(SELLING.id),
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// THE SUB-MENUS ARE ALWAYS OPEN, NOT AN ACCORDION — each group nested under its section's heading. The sidebar collapses
// them because a 258px column has no room; a full-screen sheet does, and there collapsing charges a tap for every single
// navigation — the opposite of the trade the accordion was making.
export const EveryGroupIsOpenAtOnce: Story = {
  play: async () => {
    // The children of both of a warehouse's groups — its Inventaris, its accounts — are reachable with no click anywhere…
    await waitFor(() => expect(screen.getByRole("link", { name: "Returns" })).toBeVisible());
    await expect(screen.getByRole("link", { name: "Transfers" })).toBeVisible();
    await expect(screen.getByRole("link", { name: "Account Report" })).toBeVisible();
    // …and so is a top-level item that is not in any group, on the same screen.
    await expect(screen.getByRole("link", { name: "Home" })).toBeVisible();
    // Profile is not a line of the menu any more — Edit Profile in the profile view is its door
    // (the-more-sheet-is-a-menu-and-a-profile).
    await expect(screen.queryByRole("link", { name: "Profile" })).toBeNull();
  },
};

// ⚠ IT CLOSES ON THE TAP, NOT ON THE ROUTE. The desktop drawer closes from an effect keyed on the
// pathname, which does nothing when you tap the screen you are already standing on — and a menu that
// stays up after a deliberate tap reads as the tap not having registered.
export const TappingTheCurrentScreenStillClosesIt: Story = {
  render: () => <AtRestock />,
  play: async () => {
    const restock = await screen.findByRole("link", { name: "Restock" });
    // It is the current screen: the route will not change when this is clicked.
    await waitFor(() => expect(restock).toHaveAttribute("aria-current", "page"));

    const before = onClose.mock.calls.length;
    await userEvent.click(restock);
    await waitFor(() => expect(onClose.mock.calls.length).toBe(before + 1));
  },
};

async function openProfile() {
  await userEvent.click(await screen.findByTestId("menu-sheet-switch"));
  await waitFor(() => expect(screen.getByTestId("menu-sheet")).toHaveAttribute("data-view", "profile"));
}

// THE PROFILE VIEW IS FLAT — the person, the two app-wide preferences and the way out, each one tap (the-more-sheet-is-
// a-menu-and-a-profile). The desktop hides them behind a popup on the user card; inside a sheet that is a layer to
// dismiss on the layer that IS the dismissal.
export const ThemeLanguageAndSignOutAreOneTapEach: Story = {
  play: async () => {
    await openProfile();
    await waitFor(() => expect(screen.getByTestId("current-user")).toHaveTextContent("ani"));
    // The role is scoped — "Warehouse Admin HERE", not a property of the person.
    await expect(screen.getByText(/Warehouse Admin/)).toBeInTheDocument();

    await expect(screen.getByTestId("sign-out")).toBeInTheDocument();

    // TWO SWITCHES (the-more-sheet-switches-theme-and-language). Theme is ONE class on <html> (lib/colorMode.ts) —
    // the same single line the desktop menu runs; the thumb carries the sun, then the moon.
    const theme = screen.getByTestId("theme-switch");
    await expect(theme).not.toHaveAttribute("data-state", "checked");
    await userEvent.click(theme);
    await waitFor(() => expect(document.documentElement).toHaveClass("dark"));
    await userEvent.click(theme);
    await waitFor(() => expect(document.documentElement).not.toHaveClass("dark"));

    // The language switch reads EN while the app is in English; one tap and it is ID.
    const language = screen.getByTestId("lang-switch");
    await expect(language).toHaveTextContent("EN");
    await userEvent.click(language);
    await waitFor(() => expect(document.documentElement).toHaveAttribute("lang", "id"));
    await expect(screen.getByTestId("lang-switch")).toHaveTextContent("ID");
  },
};

// THE MENU AND THE PROFILE, ONE SWITCH AT THE FOOT (the-more-sheet-is-a-menu-and-a-profile) — the sheet opens on the
// menu, its search at the foot beside the switch; the switch turns it to the profile — the person and their team, Edit
// Profile (Profile's door now), the preferences, the way out — where the search becomes Open Menu, and the switch is lit.
// The workspace is not in it: the bottom bar's bubble is where a phone switches team.
export const TheSheetIsAMenuAndAProfile: Story = {
  play: async () => {
    const sheet = await screen.findByTestId("menu-sheet");
    await expect(sheet).toHaveAttribute("data-view", "menu");
    await expect(within(sheet).getByTestId("menu-sheet-search")).toBeVisible();
    await expect(within(sheet).getByTestId("menu-sheet-switch")).toHaveAttribute("aria-pressed", "false");

    await openProfile();
    const account = within(sheet).getByTestId("menu-sheet-account");
    await waitFor(() => expect(within(account).getByTestId("current-user")).toHaveTextContent("ani"));
    await expect(within(account).getByText("Warehouse Admin · Gudang Pusat")).toBeInTheDocument();
    await expect(within(sheet).getByTestId("menu-sheet-edit-profile")).toHaveAttribute("href", "/profile");
    await expect(within(sheet).queryByTestId("menu-sheet-search")).toBeNull();
    await expect(within(sheet).getByTestId("menu-sheet-switch")).toHaveAttribute("aria-pressed", "true");
    await expect(within(sheet).queryByTestId("team-switcher")).toBeNull();

    // Open Menu goes back, with the search.
    await userEvent.click(within(sheet).getByTestId("menu-sheet-open-menu"));
    await waitFor(() => expect(sheet).toHaveAttribute("data-view", "menu"));
    await expect(within(sheet).getByTestId("menu-sheet-search")).toBeVisible();
  },
};

// THE SEARCH FINDS A SCREEN BY ITS NAME OR ITS GROUP'S — a result says where it lives (a top-level line its section, a
// child its group), and the group's name finds all of it; nothing matching says so.
export const TheSearchFindsAScreenByItsGroup: Story = {
  play: async () => {
    const search = await screen.findByTestId("menu-sheet-search");

    await userEvent.type(search, "batch", { delay: 30 });
    const results = await screen.findByTestId("menu-sheet-results");
    const batches = within(results).getByRole("link", { name: /Batches/ });
    await expect(batches).toHaveTextContent("Inventories");
    await expect(within(results).getAllByRole("link")).toHaveLength(1);

    await userEvent.clear(search);
    await userEvent.type(search, "inventor", { delay: 30 });
    await waitFor(() => expect(within(screen.getByTestId("menu-sheet-results")).getAllByRole("link").length).toBeGreaterThan(2));

    await userEvent.clear(search);
    await userEvent.type(search, "zzz", { delay: 30 });
    await waitFor(() => expect(screen.getByTestId("menu-sheet-no-match")).toBeVisible(), { timeout: 5000 });
  },
};

// BIAYA IS A LINE OF ITS OWN (owner, his own instruction — biaya-is-a-menu-of-its-own): on the sheet, as in the sidebar,
// a line of Keuangan RIGHT AFTER the Akun Keuangan group — outside the group's rail and flush with its heading, so it
// reads as Keuangan's own line and not as the group's last row (#462, the-sidebar-is-in-sections' 2026-12-15 line). The
// warehouse's admin (a manager) is the sheet's default person.
const biayaFollowsTheAccounts = async () => {
  const finance = await screen.findByTestId("menu-sheet-section-nav.sectionFinance");
  await waitFor(() => expect(within(finance).getByTestId("menu-sheet-heading-nav.sectionFinance")).toBeVisible());
  const accounts = within(finance).getByTestId("sheet-section-nav.financialAccounts");
  const biaya = await screen.findByRole("link", { name: "Expenses" });
  await waitFor(() => expect(biaya).toBeVisible());
  await expect(biaya).toHaveAttribute("href", "/expenses");
  await expect(within(accounts).queryByRole("link", { name: "Expenses" })).toBeNull();
  await expect(accounts.nextElementSibling).toBe(biaya);
  // A line of the section itself, not of a group inside it.
  await expect(biaya.parentElement).toBe(finance);
  // Flush: Biaya's icon starts where the group heading's icon starts; the group's children start further right.
  const headingIcon = within(accounts).getByTestId("sheet-group-heading-nav.financialAccounts").querySelector("svg")!;
  const childIcon = within(accounts).getByTestId("sheet-group-children-nav.financialAccounts").querySelector("a svg")!;
  const biayaIcon = biaya.querySelector("svg")!;
  await expect(Math.round(biayaIcon.getBoundingClientRect().left)).toBe(Math.round(headingIcon.getBoundingClientRect().left));
  await expect(childIcon.getBoundingClientRect().left).toBeGreaterThan(headingIcon.getBoundingClientRect().left + 8);
};

export const BiayaIsARowAfterTheAccounts: Story = {
  play: biayaFollowsTheAccounts,
};

// …a selling team's manager the same.
export const ASellingManagersBiayaIsARowAfterTheAccounts: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: biayaFollowsTheAccounts,
};

// …lit on its own page, as a line of Keuangan, with no group around it.
export const BiayaIsLitAsKeuangansOwnLine: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  render: () => <AtExpenses />,
  play: async () => {
    await biayaFollowsTheAccounts();
    const finance = screen.getByTestId("menu-sheet-section-nav.sectionFinance");
    await waitFor(() =>
      expect(finance.querySelector(":scope > a[href='/expenses']")).toHaveAttribute("aria-current", "page"),
    );
  },
};

// THE SHEET IS IN THE SIDEBAR'S SECTIONS (the-sidebar-is-in-sections, its 2026-12-15 line — owner A on #462's mock): the
// same headings in the same order — the lead and Aplikasi headless, Operasional · Keuangan · Tim between — and each
// group nested under a rail. Read by test id and address only, so the check holds in either language.

/** The sections drawn, in order, by their test ids. */
const sectionIds = () =>
  Array.from(screen.getByTestId("menu-sheet").querySelectorAll("[data-testid^='menu-sheet-section-']")).map((s) =>
    s.getAttribute("data-testid")!.replace("menu-sheet-section-", ""),
  );

/** A section's entries in order — a group by its label, a line by its address. */
const entriesOf = (sectionId: string) =>
  Array.from(
    screen
      .getByTestId(`menu-sheet-section-${sectionId}`)
      .querySelectorAll(":scope > [data-testid^='sheet-section-'], :scope > a"),
  ).map((el) => el.getAttribute("data-testid")?.replace("sheet-section-", "") ?? el.getAttribute("href"));

/** Only the named sections carry a heading; the lead and Aplikasi have none. */
const theHeadingsAreTheSidebars = async (headed: string[]) => {
  for (const id of headed) {
    await expect(within(screen.getByTestId(`menu-sheet-section-${id}`)).getByTestId(`menu-sheet-heading-${id}`)).toBeVisible();
  }
  for (const id of ["lead", "apps"]) {
    await expect(within(screen.getByTestId(`menu-sheet-section-${id}`)).queryByTestId(/^menu-sheet-heading-/)).toBeNull();
  }
};

const EVERY_SECTION = ["lead", "nav.sectionOperations", "nav.sectionFinance", "nav.sectionTeam", "apps"];
const HEADED = ["nav.sectionOperations", "nav.sectionFinance", "nav.sectionTeam"];

export const ASellingOwnersSheetIsInTheSidebarsSections: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async () => {
    await waitFor(() => expect(screen.getByTestId("menu-sheet-heading-nav.sectionOperations")).toBeVisible());
    await expect(sectionIds()).toEqual(EVERY_SECTION);
    await theHeadingsAreTheSidebars(HEADED);
    await expect(entriesOf("nav.sectionFinance")).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "nav.settlement",
    ]);
    // A group's children sit inside its rail, not beside it.
    await expect(
      within(screen.getByTestId("sheet-group-children-nav.financialAccounts")).getByRole("link", { name: "Account Report" }),
    ).toBeVisible();
    await biayaFollowsTheAccounts();
  },
};

export const AWarehouseOwnersSheetIsInTheSidebarsSections: Story = {
  beforeEach: () => {
    asTeam(WAREHOUSE.id)();
    asRole(Role.WAREHOUSE_OWNER)();
  },
  play: async () => {
    await waitFor(() => expect(screen.getByTestId("menu-sheet-heading-nav.sectionFinance")).toBeVisible());
    await expect(sectionIds()).toEqual(EVERY_SECTION);
    await theHeadingsAreTheSidebars(HEADED);
    await expect(entriesOf("nav.sectionFinance")).toEqual([
      "/financial-report",
      "nav.liability",
      "nav.financialAccounts",
      "/expenses",
      "/statement",
    ]);
    await biayaFollowsTheAccounts();
  },
};

export const TheRootTeamsSheetIsInTheSidebarsSections: Story = {
  beforeEach: () => {
    asTeam(ROOT_TEAM_ID)();
    asPlatformOnly(Role.ROOT)();
  },
  play: async () => {
    await waitFor(() => expect(screen.getByTestId("menu-sheet-heading-nav.sectionFinance")).toBeVisible());
    await expect(entriesOf("nav.sectionFinance")).toEqual(["/financial-report", "nav.financialAccounts", "/expenses"]);
    await biayaFollowsTheAccounts();
  },
};

// …and the search says it lives in Keuangan, its section, not in the accounts group.
export const TheSearchNamesBiayaUnderKeuangan: Story = {
  play: async () => {
    await userEvent.type(await screen.findByTestId("menu-sheet-search"), "expens", { delay: 30 });
    const results = await screen.findByTestId("menu-sheet-results");
    await waitFor(() => expect(within(results).getByRole("link", { name: /Expenses/ })).toHaveTextContent("Finance"));
    await expect(within(results).getByRole("link", { name: /Expenses/ })).not.toHaveTextContent("Accounts");
  },
};

// The mirror of the warehouse story: same component, a different team's job. Shops and the supplier
// are the selling side's; the racks and the batches are not.
export const ASellingTeamGetsTheSellingMenu: Story = {
  beforeEach: asTeam(SELLING.id),
  play: async () => {
    await waitFor(() => expect(screen.getByRole("link", { name: "Shops" })).toBeVisible());
    await expect(screen.getByRole("link", { name: "My Supplier" })).toBeVisible();
    await expect(screen.getByRole("link", { name: "Discover Supplier" })).toBeVisible();
    await expect(screen.getByRole("link", { name: "Supplier Report" })).toBeVisible();
    await expect(screen.queryByRole("link", { name: "Racks" })).toBeNull();
  },
};
