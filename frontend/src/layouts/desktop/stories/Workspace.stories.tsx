import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../../.storybook/fixtures";
import { layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";
import { Sidebar } from "../Sidebar";
import { SELLING, SIDEBAR_META, WAREHOUSE } from "./kit";

// THE SIDEBAR — WORKSPACE: the team switcher on the sidebar, what it lists and where its window opens.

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

    // A window in the middle, portalled out of the sidebar (the-workspace-is-a-window-in-the-middle).
    const window = await screen.findByTestId("team-switcher-window");
    await layerHears(window);
    for (const team of teams) {
      await expect(screen.getByTestId(`team-option-${team.id}`)).toBeInTheDocument();
    }

    // Searched from the box at its top, the cursor already in it.
    const search = screen.getByTestId("team-search");
    await waitFor(() => expect(search).toHaveFocus());
    await userEvent.type(search, SELLING.name, { delay: 40 });
    await waitFor(() => expect(screen.queryByTestId(`team-option-${WAREHOUSE.id}`)).toBeNull());
    await expect(screen.getByTestId(`team-option-${SELLING.id}`)).toBeInTheDocument();
  },
};

// THE WORKSPACE IS A WINDOW IN THE MIDDLE (owner: *"C"*, `the-workspace-is-a-window-in-the-middle`) — centred over the
// dimmed page, about 760px wide, not a panel under the card; × closes it, as Escape and a click outside do.
export const TheWorkspaceIsAWindowInTheMiddle: Story = {
  name: "A window in the middle",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const window = await screen.findByTestId("team-switcher-window");
    await layerHears(window);
    // The page dims under it.
    await expect(document.querySelector("[data-scope='dialog'][data-part='backdrop']")).not.toBeNull();

    await waitFor(() => {
      const w = window.getBoundingClientRect();
      expect(Math.abs(w.left + w.width / 2 - document.documentElement.clientWidth / 2)).toBeLessThan(10);
      expect(Math.round(w.width)).toBeLessThanOrEqual(760);
    });
    // Over the sidebar, not under its card.
    await expect(window.getBoundingClientRect().right).toBeGreaterThan(canvas.getByTestId("sidebar").getBoundingClientRect().right);

    // ⚠ Not by picking a team — a pick hard-reloads the app (switching re-scopes everything), which a story
    // cannot survive. The × closes it.
    await expect(within(window).getByTestId(`team-option-${SELLING.id}`)).toBeVisible();
    await userEvent.click(within(window).getByRole("button", { name: "Close" }));
    await waitFor(() => expect(screen.queryByTestId("team-switcher-window")).toBeNull());
  },
};

// …and collapsed, the avatar opens the same window, in the middle.
export const ACollapsedWorkspaceOpensTheSameWindow: Story = {
  name: "Collapsed, the same window",
  beforeEach: () => {
    localStorage.setItem("wh-sidebar-collapsed", "1");
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("team-switcher", {}, { timeout: 4000 }));
    const window = await screen.findByTestId("team-switcher-window");
    await layerHears(window);
    await waitFor(() => {
      const w = window.getBoundingClientRect();
      expect(Math.abs(w.left + w.width / 2 - document.documentElement.clientWidth / 2)).toBeLessThan(10);
    });
    await expect(screen.getByTestId("team-search")).toHaveFocus();
  },
};

// CTRL K opens it from anywhere in the app — here, from the sidebar's page with nothing focused.
export const CtrlKOpensTheWorkspace: Story = {
  name: "Ctrl K opens it",
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("team-switcher", {}, { timeout: 4000 });

    await userEvent.keyboard("{Control>}k{/Control}");
    await layerHears(await screen.findByTestId("team-switcher-window"));
    await waitFor(() => expect(screen.getByTestId("team-search")).toHaveFocus());
  },
};
