import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, spyOn, waitFor, within } from "storybook/test";

import { callsOf } from "../../../.storybook/holdRpc";
import { teams } from "../../../.storybook/fixtures";
import { teamClient } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { TeamSelect } from "./TeamSelect";

// LOAD ON OPEN (#446, a-slice-fixes-the-speed-regression-it-caused): a filter most loads never touch — the warehouse's
// product list's and root/admin Inventory's owner team — reads the team list only once it is opened, or once a team is
// picked (its name is drawn). The field looks the same either way. Every other TeamSelect reads on mount, as before.
// (Beside TeamSelect.stories.tsx, which holds 17 stories already.)

const meta = {
  title: "Components/Teams/TeamSelect/LoadOnOpen",
  component: TeamSelect,
  args: { onChange: fn(), teamType: TeamType.SELLING, loadOnOpen: true, showType: false, placeholder: "All owners" },
  beforeEach: () => {
    const teamList = spyOn(teamClient, "teamList");
    return () => teamList.mockRestore();
  },
} satisfies Meta<typeof TeamSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nothing asked on mount; a click opens the list and asks it once — the selling teams offered. */
export const AskedOnlyWhenOpened: Story = {
  name: "Asked only when opened",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole("combobox");

    await new Promise((r) => setTimeout(r, 400));
    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
    await expect(input).toHaveAttribute("placeholder", "All owners");

    await userEvent.click(input);
    await waitFor(() => expect(callsOf(teamClient.teamList)).toHaveLength(1), { timeout: 5000 });
    const option = await screen.findByTestId("team-select-option-SL-01", {}, { timeout: 5000 });
    await waitFor(() => expect(option).toBeVisible(), { timeout: 5000 });
  },
};

/** A team already picked (`?owner=` in the address) is read at once — its name is what the field shows. */
export const APickedTeamIsReadAtOnce: Story = {
  name: "A picked team is read at once",
  args: { value: teams[1]!.id },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByDisplayValue(teams[1]!.name, {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(callsOf(teamClient.teamList)).toHaveLength(1);
  },
};
