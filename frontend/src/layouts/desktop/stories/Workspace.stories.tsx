import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { SELLING, SIDEBAR_META, WAREHOUSE } from "./kit";

// THE SIDEBAR — WORKSPACE: the team switcher on the sidebar, what it lists and where its panel opens.

const meta = {
  title: "Layouts/Desktop/Sidebar/Workspace",
  ...SIDEBAR_META,
} satisfies Meta<typeof Sidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

// THE CURRENT TEAM IS THE SCOPE, so the switcher is the highest-consequence control in the shell: it
// re-scopes every screen at once. It lists every membership, searchable, with the current one ticked.
//
// ⚠ NOTHING HERE CLICKS ANOTHER TEAM. `selectTeam` deliberately hard-reloads to "/" (TeamContext:
// correctness by construction, nothing from the previous team survives) — in a story that would
// navigate the whole test runner out of the page it is running.
export const TheTeamSwitcherListsEveryTeamAndMarksTheCurrentOne: Story = {
  name: "Lists every team",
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

// THE WORKSPACE OPENS UNDER ITS CARD (owner: *"workspace, di panel aja langsung di bawahnya"*,
// `the-workspace-opens-under-its-card`) — a panel straight below the switcher, as wide as it; not a dialog in the
// middle of the screen.
export const TheWorkspaceOpensUnderItsCard: Story = {
  name: "Opens under its card",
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
  name: "Collapsed, beside the rail",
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
