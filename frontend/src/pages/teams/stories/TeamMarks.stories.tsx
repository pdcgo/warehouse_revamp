import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code, ConnectError } from "@connectrpc/connect";
import { expect, screen, spyOn, userEvent, waitFor, within } from "storybook/test";

import { asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { teamMarkScenario } from "../../../../.storybook/teamMarkStub";
import { rpcError, teamClient } from "../../../api/clients";
import { escapeFrom } from "../../../components/chrome/layerStory";
import { toaster } from "../../../components/feedback/Toaster";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { TeamsPage } from "../index";

// TEAMS → PRIORITAS AND RISET (backlog #343 part A; an-administrator-marks-a-team-prioritas,
// a-research-team-marks-its-research-products). Root and the Administrator mark a SELLING team from its row's ⋯ — after
// Edit, before Delete: *Jadikan Prioritas* / *Hapus Prioritas* by the team's priority mark, *Jadikan Tim Riset* / *Hapus
// Tim Riset* by its research mark — and every row shows the marks it has as the Discover badges beside the team. No
// confirm: the same item undoes it. The server is .storybook/teamMarkStub.ts — it writes the fixture team, so the list
// re-reads it.
//
// The fixtures: Toko Melati (SL-01) has neither mark, Toko Kenanga (SL-02) both, Toko Anggrek (SL-03) only Riset;
// Gudang Pusat (WH-01) and Gudang Cabang (WH-02) are warehouses.

const meta = {
  title: "Pages/Root/Teams/List/TeamMarks",
  component: TeamsPage,
  parameters: { signedIn: true },
  beforeEach: () => {
    asPlatformOnly(Role.ROOT)();
  },
} satisfies Meta<typeof TeamsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const t = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

/** Open a row's ⋯ — its menu, found on the screen (it portals). `detail-team-<code>` is on it for every role. */
async function openMenu(canvasElement: HTMLElement, code: string) {
  const canvas = within(canvasElement);
  await userEvent.click(await canvas.findByTestId(`row-actions-team-${code}`, {}, { timeout: 5000 }));
  await waitFor(() => expect(screen.getByTestId(`detail-team-${code}`)).toBeVisible());
}

async function closeMenu(code: string) {
  // Esc once the menu hears it (escapeFrom): pressed before its layer armed, the Esc went to the page and the menu
  // stayed open — red under the batched late-frame probe (#409).
  await escapeFrom(screen.getByTestId(`detail-team-${code}`));
  await waitFor(() => expect(screen.queryByTestId(`detail-team-${code}`)).toBeNull());
}

/** The open menu's items, by test id, in reading order. */
function itemsOf(code: string): string[] {
  const menu = screen.getByTestId(`detail-team-${code}`).closest("[role=menu]")!;
  return Array.from(menu.querySelectorAll("[role=menuitem]")).map((item) => item.getAttribute("data-testid") ?? "");
}

/** Pick a mark item from a row's ⋯. */
async function pick(canvasElement: HTMLElement, code: string, item: string) {
  await openMenu(canvasElement, code);
  await userEvent.click(screen.getByTestId(`${item}-team-${code}`));
}

// ── The menu ─────────────────────────────────────────────────────────────────────────────────────

/** EACH ITEM READS ITS MARK — a team with neither offers both *Jadikan*, a team with both both *Hapus*, a research team
 * *Jadikan Prioritas* and *Hapus Tim Riset*; each carries the state it SETS (`data-on`), between Edit and Delete. Ends on
 * Toko Kenanga's menu open. */
export const EachItemReadsTheTeamsMark: Story = {
  name: "Each item reads the team's mark",
  play: async ({ canvasElement }) => {
    await openMenu(canvasElement, "SL-01");
    await expect(itemsOf("SL-01")).toEqual([
      "detail-team-SL-01",
      "info-team-SL-01",
      "edit-team-SL-01",
      "priority-team-SL-01",
      "research-team-SL-01",
      "delete-team-SL-01",
    ]);
    await expect(screen.getByTestId("priority-team-SL-01")).toHaveTextContent(t("teams.marks.makePriority"));
    await expect(screen.getByTestId("priority-team-SL-01")).toHaveAttribute("data-on", "true");
    await expect(screen.getByTestId("research-team-SL-01")).toHaveTextContent(t("teams.marks.makeResearch"));
    await expect(screen.getByTestId("research-team-SL-01")).toHaveAttribute("data-on", "true");
    await closeMenu("SL-01");

    await openMenu(canvasElement, "SL-03");
    await expect(screen.getByTestId("priority-team-SL-03")).toHaveTextContent(t("teams.marks.makePriority"));
    await expect(screen.getByTestId("priority-team-SL-03")).toHaveAttribute("data-on", "true");
    await expect(screen.getByTestId("research-team-SL-03")).toHaveTextContent(t("teams.marks.removeResearch"));
    await expect(screen.getByTestId("research-team-SL-03")).toHaveAttribute("data-on", "false");
    await closeMenu("SL-03");

    await openMenu(canvasElement, "SL-02");
    await expect(screen.getByTestId("priority-team-SL-02")).toHaveTextContent(t("teams.marks.removePriority"));
    await expect(screen.getByTestId("priority-team-SL-02")).toHaveAttribute("data-on", "false");
    await expect(screen.getByTestId("research-team-SL-02")).toHaveTextContent(t("teams.marks.removeResearch"));
    await expect(screen.getByTestId("research-team-SL-02")).toHaveAttribute("data-on", "false");
    await expect(teamMarkScenario.calls).toHaveLength(0);
  },
};

/** NONE ON A WAREHOUSE ROW — a warehouse owns no product to mark (the server refuses it): its ⋯ keeps Edit and Delete,
 * and offers no mark. */
export const NoneOnAWarehouseRow: Story = {
  name: "None on a warehouse row",
  play: async ({ canvasElement }) => {
    await openMenu(canvasElement, "WH-01");

    await expect(screen.getByTestId("edit-team-WH-01")).toBeVisible();
    await expect(screen.getByTestId("delete-team-WH-01")).toBeVisible();
    await expect(screen.queryByTestId("priority-team-WH-01")).toBeNull();
    await expect(screen.queryByTestId("research-team-WH-01")).toBeNull();
  },
};

/** THE ADMINISTRATOR MARKS TOO — the platform's other administrator, the same items. */
export const TheAdministratorMarksToo: Story = {
  name: "The Administrator marks too",
  beforeEach: () => {
    asPlatformOnly(Role.ADMINISTRATOR)();
  },
  play: async ({ canvasElement }) => {
    await openMenu(canvasElement, "SL-01");

    await expect(screen.getByTestId("priority-team-SL-01")).toBeVisible();
    await expect(screen.getByTestId("research-team-SL-01")).toBeVisible();
  },
};

/** NOT FOR A TEAM'S OWN PEOPLE — a team could grant itself the feature, so a Selling Owner's ⋯ offers neither mark (nor
 * Edit); the badges still read, as the row's other facts do. */
export const NotForATeamsOwnPeople: Story = {
  name: "Not for a team's own people",
  beforeEach: asRole(Role.SELLING_OWNER),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("team-priority-badge-SL-02")).toBeVisible(), { timeout: 5000 });

    await openMenu(canvasElement, "SL-01");
    await expect(screen.queryByTestId("priority-team-SL-01")).toBeNull();
    await expect(screen.queryByTestId("research-team-SL-01")).toBeNull();
    await expect(screen.queryByTestId("edit-team-SL-01")).toBeNull();
  },
};

// ── The badges ───────────────────────────────────────────────────────────────────────────────────

/** THE BADGES BESIDE THE TEAM — Prioritas, then Riset, the Discover chips' words; before the no-return-warehouse mark; a
 * team with neither carries none, and a warehouse none. */
export const TheBadgesSitBesideTheTeam: Story = {
  name: "The badges beside the team",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const priority = await canvas.findByTestId("team-priority-badge-SL-02", {}, { timeout: 5000 });
    const research = canvas.getByTestId("team-research-badge-SL-02");

    await expect(priority).toHaveTextContent(t("discover.division.priority"));
    await expect(research).toHaveTextContent(t("discover.division.research"));
    // Marks first: Prioritas, Riset, then the no-return-warehouse badge — all in the team's cell.
    await waitFor(() => expect(canvas.getByTestId("team-no-return-SL-02")).toBeVisible(), { timeout: 5000 });
    const order = (a: Element, b: Element) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING;
    await expect(order(priority, research)).toBeTruthy();
    await expect(order(research, canvas.getByTestId("team-no-return-SL-02"))).toBeTruthy();
    // Beside the team, not at the cell's far end: the gap after the name is the row's own.
    const nameRight = canvas.getByTestId("open-team-SL-02").getBoundingClientRect().right;
    await expect(priority.getBoundingClientRect().left).toBeGreaterThan(nameRight);
    await expect(priority.getBoundingClientRect().left - nameRight).toBeLessThan(24);

    await expect(canvas.getByTestId("team-research-badge-SL-03")).toBeVisible();
    await expect(canvas.queryByTestId("team-priority-badge-SL-03")).toBeNull();
    for (const code of ["SL-01", "WH-01", "WH-02"]) {
      await expect(canvas.queryByTestId(`team-priority-badge-${code}`)).toBeNull();
      await expect(canvas.queryByTestId(`team-research-badge-${code}`)).toBeNull();
    }
  },
};

// ── The writes ───────────────────────────────────────────────────────────────────────────────────

/** WRITES — *Jadikan Prioritas* on Toko Melati sends TeamPrioritySet {12, on}; the list re-reads, the badge appears and
 * the toast names the team; the item now reads *Hapus Prioritas*. */
export const MakePriorityMarksTheTeam: Story = {
  name: "Make Priority (writes)",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    await pick(canvasElement, "SL-01", "priority");

    await waitFor(() => expect(canvas.getByTestId("team-priority-badge-SL-01")).toBeVisible(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamPrioritySet", teamId: 12n, on: true }]);
    await waitFor(() => expect(screen.getByText(t("teams.marks.priorityOn", { name: "Toko Melati" }))).toBeVisible(), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("team-research-badge-SL-01")).toBeNull();

    await openMenu(canvasElement, "SL-01");
    await expect(screen.getByTestId("priority-team-SL-01")).toHaveTextContent(t("teams.marks.removePriority"));
    await expect(screen.getByTestId("priority-team-SL-01")).toHaveAttribute("data-on", "false");
  },
};

/** WRITES — *Hapus Prioritas* on Toko Kenanga sends {13, off}; its Prioritas badge goes, its Riset badge stays. */
export const RemovePriorityTakesTheBadge: Story = {
  name: "Remove Priority (writes)",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    await canvas.findByTestId("team-priority-badge-SL-02", {}, { timeout: 5000 });
    await pick(canvasElement, "SL-02", "priority");

    await waitFor(() => expect(canvas.queryByTestId("team-priority-badge-SL-02")).toBeNull(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamPrioritySet", teamId: 13n, on: false }]);
    await expect(canvas.getByTestId("team-research-badge-SL-02")).toBeVisible();
    await waitFor(() => expect(screen.getByText(t("teams.marks.priorityOff", { name: "Toko Kenanga" }))).toBeVisible(), {
      timeout: 5000,
    });
  },
};

/** WRITES — *Jadikan Tim Riset* on Toko Melati sends TeamResearchSet {12, on}; the Riset badge appears. */
export const MakeResearchTeamMarksTheTeam: Story = {
  name: "Make Research Team (writes)",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    await pick(canvasElement, "SL-01", "research");

    await waitFor(() => expect(canvas.getByTestId("team-research-badge-SL-01")).toBeVisible(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamResearchSet", teamId: 12n, on: true }]);
    await waitFor(() => expect(screen.getByText(t("teams.marks.researchOn", { name: "Toko Melati" }))).toBeVisible(), {
      timeout: 5000,
    });
    await expect(canvas.queryByTestId("team-priority-badge-SL-01")).toBeNull();
  },
};

/** WRITES — *Hapus Tim Riset* on Toko Anggrek sends {15, off}; the Riset badge goes, and the item reads *Jadikan* again. */
export const RemoveResearchTeamTakesTheBadge: Story = {
  name: "Remove Research Team (writes)",
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    await canvas.findByTestId("team-research-badge-SL-03", {}, { timeout: 5000 });
    await pick(canvasElement, "SL-03", "research");

    await waitFor(() => expect(canvas.queryByTestId("team-research-badge-SL-03")).toBeNull(), { timeout: 5000 });
    await expect(teamMarkScenario.calls).toEqual([{ rpc: "TeamResearchSet", teamId: 15n, on: false }]);
    await waitFor(() => expect(screen.getByText(t("teams.marks.researchOff", { name: "Toko Anggrek" }))).toBeVisible(), {
      timeout: 5000,
    });

    await openMenu(canvasElement, "SL-03");
    await expect(screen.getByTestId("research-team-SL-03")).toHaveTextContent(t("teams.marks.makeResearch"));
  },
};

/** A REFUSED MARK SAYS WHY — the server's refusal is an error toast with its words; no badge is drawn. */
const REFUSAL = new ConnectError("only a selling team can be marked", Code.FailedPrecondition);

export const ARefusedMarkSaysWhy: Story = {
  name: "A refused mark says why",
  beforeEach: () => {
    const write = spyOn(teamClient, "teamPrioritySet").mockRejectedValue(REFUSAL);
    return () => write.mockRestore();
  },
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = within(canvasElement);
    await pick(canvasElement, "SL-01", "priority");

    await waitFor(() => expect(screen.getByText(t("teams.marks.failed"))).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByText(rpcError(REFUSAL))).toBeVisible();
    await expect(teamClient.teamPrioritySet).toHaveBeenCalledWith(expect.objectContaining({ teamId: 12n, priority: true }));
    await expect(canvas.queryByTestId("team-priority-badge-SL-01")).toBeNull();
  },
};

/** ON A PHONE — the same items in the row's ⋯, the badges beside the team, wrapping there: the page never scrolls
 * sideways (bare, the two marks pushed the table to 516 px). Ends on Toko Kenanga's menu open. */
export const OnAPhone: Story = {
  name: "Phone",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("team-research-badge-SL-02")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("team-no-return-SL-02")).toBeVisible(), { timeout: 5000 });
    await expect(window.innerWidth).toBeLessThan(500);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    await openMenu(canvasElement, "SL-02");
    await expect(screen.getByTestId("priority-team-SL-02")).toBeVisible();
    await expect(screen.getByTestId("research-team-SL-02")).toBeVisible();
  },
};
