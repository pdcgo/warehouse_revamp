import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../.storybook/fixtures";
import { asTeam } from "../../.storybook/pageStory";
import {
  ADMIN_TEAM,
  asAdminTeam,
  asPlatformOnly,
  sessionScenario,
  withExtraTeams,
  withTeamName,
} from "../../.storybook/sessionScenario";
import { layerHears } from "../components/chrome/layerStory";
import { TEAM_SEARCH_PAGE } from "../features/teams/queries";
import { Role } from "../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../lib/userEventStory";
import { TeamSwitcher } from "./TeamSwitcher";
import { A_HUNDRED_MORE_TEAMS, more, NINETEEN_MORE_TEAMS, pickedLast } from "./teamSwitcherStory";

// THE TEAM SWITCHER — the current team is the scope of the whole app, and this is where it is chosen.
//
// On the desktop the card opens *Ganti Tim*, a window in the middle (owner, the-workspace-is-a-window-in-the-middle):
// a search box on top with the cursor in it, a chip per team type with its count, the teams used last, then every team
// by type, A–Z, three to a row. Ctrl K opens it from anywhere. The phone opens the same content in its bottom drawer,
// one team to a row (Layouts/Mobile/AppShell pins its size).
//
// Root and the System Administrator also get a second tab, *All teams* — every team they are not in, searched on the
// server (the-switcher-offers-every-team); picking one acts there under a strip (a-non-member-root-acts-under-a-strip —
// pinned in the shell stories). The admin team gets it too, every warehouse and selling team, to READ
// (the-admin-team-monitors-read-only). An ordinary member gets no tabs.
//
// ⚠ NOTHING HERE PICKS A TEAM, by click or by Enter: `selectTeam` hard-reloads the app (TeamContext — switching
// re-scopes everything), which would navigate the test runner out of its page.
//
// The window portals, so its contents are queried on `screen`.

const WAREHOUSE = teams[0]!; // Gudang Pusat (11)
const SELLING = teams[1]!; // Toko Melati (12)
const KENANGA = teams[2]!; // Toko Kenanga (13)
const CABANG = teams[3]!; // Gudang Cabang (14)

const meta = {
  title: "Layouts/TeamSwitcher",
  component: TeamSwitcher,
  args: { panel: "window" },
  parameters: {
    // It reads `useTeam()`, which throws outside the provider.
    signedIn: true,
  },
  beforeEach: asTeam(WAREHOUSE.id),
} satisfies Meta<typeof TeamSwitcher>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens the window from its card and waits until it hears what comes next (its focus in, its layer armed). */
async function openWindow(canvasElement: HTMLElement): Promise<HTMLElement> {
  const canvas = within(canvasElement);

  await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
  const window = await screen.findByTestId("team-switcher-window");
  await layerHears(window);

  return window;
}

/** The team ids a box lists, in reading order. */
const idsIn = (box: HTMLElement) =>
  within(box)
    .queryAllByTestId(/^team-option-\d+$/)
    .map((el) => el.dataset.testid!.replace("team-option-", ""));

/** The teams used last a box lists, in reading order. */
const recentIdsIn = (box: HTMLElement) =>
  within(box)
    .queryAllByTestId(/^team-recent-option-\d+$/)
    .map((el) => el.dataset.testid!.replace("team-recent-option-", ""));

/** The names a box lists, in reading order — the row's name line, not its avatar's initials. */
const namesIn = (box: HTMLElement) =>
  within(box)
    .queryAllByTestId(/^team-option-\d+$/)
    .map((el) => el.querySelector("p")?.textContent ?? "");

const manyTeams = () => {
  asTeam(SELLING.id)();
  withExtraTeams(NINETEEN_MORE_TEAMS)();
  pickedLast([SELLING, WAREHOUSE, more("Toko Kamboja"), more("Toko Sakura")])();
};

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const AMember: Story = {};

// A MEMBER OF 24 TEAMS — 5 warehouse, 19 selling, the four picked last first — the case the window is for (owner:
// *"when there many team, its chaos, hard to find team"*).
export const AMemberIn24Teams: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    const window = await openWindow(canvasElement);

    await waitFor(() => expect(idsIn(window)).toHaveLength(24));
    await expect(recentIdsIn(window)).toHaveLength(4);
  },
};

// …typing: every group narrows at once, the first hit lit for Enter.
export const AMemberTyping: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.type(screen.getByTestId("team-search"), "ma", { delay: 30 });
    await waitFor(() => expect(screen.queryByTestId("team-recent")).toBeNull());
  },
};

export const Root: Story = {
  beforeEach: asPlatformOnly(Role.ROOT, [WAREHOUSE.id]),
};

// ROOT OVER A HUNDRED AND MORE TEAMS, on *All teams*: every type a group, a page of each, *Show More* under them.
export const RootOnAllTeams: Story = {
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [WAREHOUSE.id])();
    withExtraTeams(A_HUNDRED_MORE_TEAMS)();
  },
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.click(screen.getByTestId("team-tab-all"));
    await waitFor(() => expect(screen.getByTestId("team-more")).toBeVisible(), { timeout: 4000 });
  },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// THE CARD OPENS A WINDOW, THE CURSOR IN ITS SEARCH — no tabs for a member, a chip per type with its count, a group per
// type with its count; the old panel's per-heading search is gone (the-workspace-is-a-window-in-the-middle).
export const TheCardOpensAWindowWithTheCursorInItsSearch: Story = {
  play: async ({ canvasElement }) => {
    const window = await openWindow(canvasElement);

    const search = screen.getByTestId("team-search");
    await waitFor(() => expect(search).toHaveFocus());
    await expect(search).toHaveAttribute("placeholder", "Search teams…");
    await expect(within(window).getByText("Ctrl K")).toBeVisible();

    await expect(screen.queryByTestId("team-tab-mine")).toBeNull();
    await expect(screen.queryByTestId("team-tab-all")).toBeNull();
    await expect(screen.queryByTestId("team-section-mine")).toBeNull();
    await expect(screen.queryByTestId("team-search-mine")).toBeNull();

    // Every fixture team is a member's: 2 warehouse, 3 selling.
    await expect(screen.getByTestId("team-chip-all")).toHaveTextContent("All5");
    await expect(screen.getByTestId("team-chip-warehouse")).toHaveTextContent("Warehouse2");
    await expect(screen.getByTestId("team-chip-selling")).toHaveTextContent("Selling3");
    await expect(screen.getByTestId("team-chip-all")).toHaveAttribute("aria-pressed", "true");
    await expect(screen.getByTestId("team-group-warehouse")).toHaveTextContent("Warehouse · 2");
    await expect(screen.getByTestId("team-group-selling")).toHaveTextContent("Selling · 3");
    // No type badge on a row — the group says it.
    await expect(within(window).queryByTestId(/^team-type-badge-/)).toBeNull();
    // The current team is ticked, and no other.
    await expect(screen.getByTestId(`team-option-${WAREHOUSE.id}`).querySelector(".lucide-check")).not.toBeNull();
    await expect(screen.getByTestId(`team-option-${SELLING.id}`).querySelector(".lucide-check")).toBeNull();
  },
};

// EVERY TYPE A GROUP, A–Z, THREE TO A ROW — in the types' order, whatever order the teams were joined in.
export const EveryTypeIsAGroupAToZThreeToARow: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    const warehouses = await screen.findByTestId("team-group-warehouse");
    const selling = screen.getByTestId("team-group-selling");
    await expect(warehouses).toHaveTextContent("Warehouse · 5");
    await expect(selling).toHaveTextContent("Selling · 19");
    await expect(namesIn(warehouses)).toEqual(["Gudang Blitar", "Gudang Cabang", "Gudang Malang", "Gudang Pusat", "Gudang Surabaya"]);
    const names = namesIn(selling);
    await expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "id", { sensitivity: "base" })));
    // The groups follow the types' order: warehouse above selling.
    await expect(warehouses.compareDocumentPosition(selling) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    // Three to a row: the first three rows share a top, the fourth starts the next line under the first.
    const rows = within(selling).getAllByTestId(/^team-option-\d+$/).map((el) => el.getBoundingClientRect());
    await expect(Math.round(rows[0]!.top)).toBe(Math.round(rows[2]!.top));
    await expect(rows[3]!.top).toBeGreaterThan(rows[0]!.top);
    await expect(Math.round(rows[3]!.left)).toBe(Math.round(rows[0]!.left));
  },
};

// THE TEAMS USED LAST come first, newest first, the current one ticked — four at most.
export const TheTeamsUsedLastComeFirst: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    const recent = await screen.findByTestId("team-recent");
    await expect(recent).toHaveTextContent("Recently used");
    await expect(recentIdsIn(recent)).toEqual([SELLING.id, WAREHOUSE.id, more("Toko Kamboja").id, more("Toko Sakura").id].map(String));
    // The team's own row stays ONE `team-option-<id>` — its group's — so a test clicking it never finds two.
    await expect(screen.getAllByTestId(`team-option-${SELLING.id}`)).toHaveLength(1);
    await expect(within(recent).queryByTestId(`team-option-${SELLING.id}`)).toBeNull();
    await expect(within(recent).getByTestId(`team-recent-option-${SELLING.id}`).querySelector(".lucide-check")).not.toBeNull();
    await expect(recent.compareDocumentPosition(screen.getByTestId("team-group-warehouse")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

// …and step aside while a search is typed or a type chip is on.
export const TheTeamsUsedLastStepAsideForASearchOrAChip: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await screen.findByTestId("team-recent");
    await userEvent.type(screen.getByTestId("team-search"), "toko", { delay: 30 });
    await waitFor(() => expect(screen.queryByTestId("team-recent")).toBeNull());
    await userEvent.clear(screen.getByTestId("team-search"));
    await screen.findByTestId("team-recent");

    await userEvent.click(screen.getByTestId("team-chip-warehouse"));
    await waitFor(() => expect(screen.queryByTestId("team-recent")).toBeNull());
  },
};

// A SEARCH NARROWS EVERY GROUP AT ONCE, in the browser — the counts follow; the first hit is lit for Enter, and ↑ ↓ move
// the light in reading order.
export const ASearchNarrowsEveryGroupAndLightsTheFirstHit: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    const window = await openWindow(canvasElement);

    await userEvent.type(screen.getByTestId("team-search"), "ma", { delay: 30 });
    // "ma": Gudang Malang; Toko Matahari and Toko Mawar — nothing else of the 24 holds it.
    await waitFor(() => expect(screen.getByTestId("team-group-warehouse")).toHaveTextContent("Warehouse · 1"));
    await expect(namesIn(screen.getByTestId("team-group-warehouse"))).toEqual(["Gudang Malang"]);
    await expect(namesIn(screen.getByTestId("team-group-selling"))).toEqual(["Toko Matahari", "Toko Mawar"]);
    await expect(screen.getByTestId("team-chip-selling")).toHaveTextContent("Selling2");

    const lit = () => window.querySelector<HTMLElement>("[data-active]")?.dataset.testid;
    await expect(lit()).toBe(`team-option-${more("Gudang Malang").id}`);
    await userEvent.keyboard("{ArrowDown}");
    await waitFor(() => expect(lit()).toBe(`team-option-${more("Toko Matahari").id}`));
    await userEvent.keyboard("{ArrowDown}{ArrowDown}{ArrowDown}");
    // The last row holds the light.
    await waitFor(() => expect(lit()).toBe(`team-option-${more("Toko Mawar").id}`));
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(lit()).toBe(`team-option-${more("Toko Matahari").id}`));
  },
};

// …and nothing found says so, as every empty list does (an-empty-list-shows-a-hint).
export const NothingFoundSaysSo: Story = {
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.type(screen.getByTestId("team-search"), "zzz", { delay: 30 });
    await waitFor(() => expect(screen.getByText("No teams found.")).toBeVisible());
    await expect(screen.queryByTestId(/^team-group-/)).toBeNull();
  },
};

// A CHIP NARROWS THE WINDOW TO ONE TYPE — one chip at a time; the cursor goes back to the search.
export const AChipNarrowsToOneType: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.click(screen.getByTestId("team-chip-warehouse"));
    await waitFor(() => expect(screen.queryByTestId("team-group-selling")).toBeNull());
    await expect(screen.getByTestId("team-group-warehouse")).toBeVisible();
    await expect(screen.getByTestId("team-chip-warehouse")).toHaveAttribute("aria-pressed", "true");
    await expect(screen.getByTestId("team-chip-all")).toHaveAttribute("aria-pressed", "false");
    await waitFor(() => expect(screen.getByTestId("team-search")).toHaveFocus());

    await userEvent.click(screen.getByTestId("team-chip-all"));
    await waitFor(() => expect(screen.getByTestId("team-group-selling")).toBeVisible());
  },
};

// A TYPE THE PERSON HAS NO TEAM OF GETS NO CHIP — and one type alone gets no chip row: *All* and it would list the same.
export const OneTypeGetsNoChips: Story = {
  beforeEach: () => {
    asTeam(SELLING.id)();
    // A seller in two selling teams, nothing else.
    sessionScenario.role = Role.SELLING_OWNER;
    sessionScenario.memberOf = [SELLING.id, KENANGA.id];
  },
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await screen.findByTestId("team-group-selling");
    await expect(screen.queryByTestId("team-chip-all")).toBeNull();
    await expect(screen.queryByTestId("team-group-warehouse")).toBeNull();
  },
};

// ESCAPE CLEARS THE SEARCH FIRST; a second Escape closes the window.
export const EscapeClearsTheSearchFirst: Story = {
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    const search = screen.getByTestId("team-search");
    await userEvent.type(search, "melati", { delay: 30 });
    await waitFor(() => expect(screen.queryByTestId(`team-option-${WAREHOUSE.id}`)).toBeNull());

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(search).toHaveValue(""));
    await expect(screen.getByTestId("team-switcher-window")).toBeVisible();
    await waitFor(() => expect(screen.getByTestId(`team-option-${WAREHOUSE.id}`)).toBeVisible());

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByTestId("team-switcher-window")).toBeNull());
  },
};

// CTRL K OPENS IT FROM ANYWHERE, the cursor in its search.
export const CtrlKOpensIt: Story = {
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("team-switcher", {}, { timeout: 4000 });

    await userEvent.keyboard("{Control>}k{/Control}");
    const window = await screen.findByTestId("team-switcher-window");
    await layerHears(window);
    await waitFor(() => expect(screen.getByTestId("team-search")).toHaveFocus());
  },
};

// A LONG NAME IS CUT TO ONE LINE with …, in its third of the row.
const LONG_NAME = "Toko Melati Grosir Pakaian Anak Jawa Timur Cabang Blitar Utara";

export const ALongNameIsCut: Story = {
  beforeEach: withTeamName(SELLING.id, LONG_NAME),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    const row = screen.getByTestId(`team-option-${SELLING.id}`);
    const label = within(row).getByText(LONG_NAME);
    await expect(label.scrollHeight).toBeGreaterThan(label.clientHeight);
    await expect(label.getBoundingClientRect().height).toBeLessThan(24);
  },
};

// THE WINDOW KEEPS THE HEIGHT IT REACHED while open — a search narrowing the list never shrinks it under the pointer.
export const TheWindowKeepsItsHeightWhileSearched: Story = {
  beforeEach: manyTeams,
  play: async ({ canvasElement }) => {
    const window = await openWindow(canvasElement);

    await waitFor(() => expect(idsIn(window)).toHaveLength(24));
    const before = Math.round(window.getBoundingClientRect().height);
    await userEvent.type(screen.getByTestId("team-search"), "zzz", { delay: 30 });
    await waitFor(() => expect(screen.getByText("No teams found.")).toBeVisible());
    await expect(Math.round(window.getBoundingClientRect().height)).toBe(before);
  },
};

// the-switcher-offers-every-team — ROOT GETS TWO TABS, *My teams* first: one they are IN is listed there, once; *All
// teams* holds the rest, counted — and no "Not a member" badge, the tab says it.
export const RootHasTwoTabs: Story = {
  beforeEach: asPlatformOnly(Role.ROOT, [WAREHOUSE.id]),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    const mine = screen.getByTestId("team-tab-mine");
    const all = screen.getByTestId("team-tab-all");
    await expect(mine).toHaveAttribute("aria-selected", "true");
    await expect(mine).toHaveTextContent("My teams · 2");
    // Every fixture team but Gudang Pusat, which Root is in.
    await waitFor(() => expect(all).toHaveTextContent("All teams · 4"), { timeout: 4000 });
    await expect(screen.getByTestId("team-search")).toHaveAttribute("placeholder", "Search in My teams…");
    await expect(idsIn(screen.getByTestId("team-switcher-window")).sort()).toEqual(["1", String(WAREHOUSE.id)].sort());

    await userEvent.click(all);
    await waitFor(() => expect(screen.getByTestId(`team-option-${SELLING.id}`)).toBeVisible(), { timeout: 4000 });
    await expect(screen.getByTestId("team-search")).toHaveAttribute("placeholder", "Search in All teams…");
    await expect(screen.queryByTestId(`team-option-${WAREHOUSE.id}`)).toBeNull();
    await expect(screen.getByTestId("team-group-warehouse")).toHaveTextContent("Warehouse · 1");
    await expect(screen.getByTestId("team-group-selling")).toHaveTextContent("Selling · 3");
    await expect(screen.queryByText("Not a member")).toBeNull();
  },
};

// …AND *ALL TEAMS* IS SEARCHED ON THE SERVER — the open tab alone; the text stays when the tab changes.
export const RootSearchesAllTeams: Story = {
  beforeEach: asPlatformOnly(Role.ROOT, [WAREHOUSE.id]),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.click(screen.getByTestId("team-tab-all"));
    await waitFor(() => expect(screen.getByTestId(`team-option-${SELLING.id}`)).toBeVisible(), { timeout: 4000 });
    await userEvent.type(screen.getByTestId("team-search"), "kenanga", { delay: 30 });

    await waitFor(() => expect(screen.getByTestId(`team-option-${KENANGA.id}`)).toBeVisible(), { timeout: 4000 });
    await waitFor(() => expect(screen.queryByTestId(`team-option-${SELLING.id}`)).toBeNull());
    await expect(screen.queryByTestId(`team-option-${CABANG.id}`)).toBeNull();

    // Back on My teams the same text narrows Root's own teams — none is called that.
    await userEvent.click(screen.getByTestId("team-tab-mine"));
    await waitFor(() => expect(screen.getByText("No teams found.")).toBeVisible());
    await expect(screen.getByTestId("team-search")).toHaveValue("kenanga");
  },
};

// …AND GROWS BY *SHOW MORE* — a page of each type at a time, A–Z, its count the server's.
export const AllTeamsGrowsByShowMore: Story = {
  beforeEach: () => {
    asPlatformOnly(Role.ROOT, [WAREHOUSE.id])();
    withExtraTeams(A_HUNDRED_MORE_TEAMS)();
  },
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    // 3 fixture selling teams + 16 + 100 = 119; Root is in none of them.
    await waitFor(() => expect(screen.getByTestId("team-tab-all")).toHaveTextContent("All teams · 123"), { timeout: 4000 });
    await userEvent.click(screen.getByTestId("team-tab-all"));
    const selling = await screen.findByTestId("team-group-selling", {}, { timeout: 4000 });
    await expect(selling).toHaveTextContent("Selling · 119");
    await waitFor(() => expect(idsIn(selling)).toHaveLength(TEAM_SEARCH_PAGE));
    const first = namesIn(selling);
    await expect(first).toEqual([...first].sort((a, b) => a.localeCompare(b)));

    await userEvent.click(screen.getByTestId("team-more"));
    await waitFor(() => expect(idsIn(selling)).toHaveLength(2 * TEAM_SEARCH_PAGE), { timeout: 4000 });
    // The warehouse group was read whole on its first page — nothing more of it.
    await expect(idsIn(screen.getByTestId("team-group-warehouse"))).toHaveLength(4);

    // A chip narrows the tab to one type, counted.
    await userEvent.click(screen.getByTestId("team-chip-warehouse"));
    await waitFor(() => expect(screen.queryByTestId("team-group-selling")).toBeNull());
    await expect(screen.queryByTestId("team-more")).toBeNull();
  },
};

// the-switcher-offers-every-team — the admin team's two roles get *All teams* too: every warehouse and selling team, to
// READ (the-admin-team-monitors-read-only), and no other type. Their own admin team stays under *My teams*.
export const TheAdminTeamSeesEveryWarehouseAndSellingTeam: Story = {
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await expect(screen.getByTestId(`team-option-${ADMIN_TEAM.id}`)).toBeVisible();
    await userEvent.click(screen.getByTestId("team-tab-all"));
    await waitFor(() => expect(screen.getByTestId(`team-option-${WAREHOUSE.id}`)).toBeVisible(), { timeout: 4000 });
    await expect(screen.getByTestId(`team-option-${SELLING.id}`)).toBeVisible();
    await expect(screen.queryByTestId("team-group-root")).toBeNull();
    await expect(screen.queryByTestId("team-group-admin")).toBeNull();
  },
};

// …the admin team's Admin as much as its Owner — reading is the whole team's.
export const TheAdminTeamsAdminSeesEveryTeam: Story = {
  beforeEach: asAdminTeam(Role.ADMIN_ADMINISTRATOR),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await userEvent.click(screen.getByTestId("team-tab-all"));
    await waitFor(() => expect(screen.getByTestId(`team-option-${KENANGA.id}`)).toBeVisible(), { timeout: 4000 });
  },
};

// The System Administrator reaches every team too.
export const TheAdministratorSeesEveryTeam: Story = {
  beforeEach: asPlatformOnly(Role.ADMINISTRATOR),
  play: async ({ canvasElement }) => {
    await openWindow(canvasElement);

    await expect(screen.getByTestId("team-tab-all")).toBeVisible();
    await userEvent.click(screen.getByTestId("team-tab-all"));
    await waitFor(() => expect(screen.getByTestId(`team-option-${WAREHOUSE.id}`)).toBeVisible(), { timeout: 4000 });
  },
};

// THE PHONE'S DRAWER holds the window's content, one team to a row — and its search waits for a tap: a field taking the
// focus would open the keyboard over the list on every opening.
export const ThePhoneDrawerListsOneTeamToARow: Story = {
  args: { panel: "drawer" },
  beforeEach: manyTeams,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    await userEvent.click(await within(canvasElement).findByTestId("team-switcher", {}, { timeout: 4000 }));
    const drawer = await screen.findByTestId("team-switcher-drawer");
    await layerHears(drawer);

    await expect(screen.getByTestId("team-search")).not.toHaveFocus();
    await expect(screen.getByTestId("team-recent")).toBeVisible();
    await expect(screen.queryByText("Ctrl K")).toBeNull();
    const rows = within(screen.getByTestId("team-group-selling")).getAllByTestId(/^team-option-\d+$/);
    await expect(rows[1]!.getBoundingClientRect().top).toBeGreaterThan(rows[0]!.getBoundingClientRect().top);
    await expect(Math.round(rows[1]!.getBoundingClientRect().left)).toBe(Math.round(rows[0]!.getBoundingClientRect().left));
  },
};
