import type { Meta, StoryObj } from "@storybook/react-vite";
import { create } from "@bufbuild/protobuf";
import { expect, screen, waitFor, within } from "storybook/test";

import { teams } from "../../../.storybook/fixtures";
import { TeamSchema, TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { TeamSelect } from "./TeamSelect";

// SEVERAL TYPES AND A LEADING ENTRY (#177, the-root-team-manages-its-own-and-every-teams-money): the root team's Akun and
// Biaya offer *Root team* first — an entry not asked of the server — then every selling team and warehouse; an admin
// team, which TeamList also answers, never. `teamTypes` keeps the shared read of every team and narrows it here.
// (Beside TeamSelect.stories.tsx, which holds 15 stories already.)

const ROOT_ENTRY = create(TeamSchema, { id: 1n, type: TeamType.ROOT, name: "Root team", teamCode: "ROOT" });

const meta = {
  title: "Components/Teams/TeamSelect/SeveralTypes",
  component: TeamSelect,
  args: {
    teamTypes: [TeamType.SELLING, TeamType.WAREHOUSE],
    leadingTeams: [ROOT_ENTRY],
    value: 1n,
  },
  // An ADMIN-type team in TeamList for the story — what the type filter must leave out.
  beforeEach: () => {
    teams.push({ id: 9n, type: TeamType.ADMIN, name: "Tim Admin Pusat", teamCode: "AD-01", description: "", deleted: false, imageUrl: "", priorityProduct: false });

    return () => {
      const at = teams.findIndex((team) => team.id === 9n);
      if (at >= 0) teams.splice(at, 1);
    };
  },
} satisfies Meta<typeof TeamSelect>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The leading entry is the value's face and the list's first row; the rest are the two types, never an admin team. */
export const SeveralTypesAfterALeadingEntry: Story = {
  name: "Several types after a leading entry",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("combobox")).toHaveValue("Root team"), { timeout: 5000 });

    await userEvent.click(canvas.getByRole("combobox"));
    await waitFor(() => expect(screen.getByTestId("team-select-option-WH-02")).toBeVisible(), { timeout: 5000 });

    const codes = screen.queryAllByTestId(/^team-select-option-/).map((o) => o.dataset.testid!.replace("team-select-option-", ""));
    await expect(codes[0]).toBe("ROOT");
    await expect([...codes].sort()).toEqual(["ROOT", "SL-01", "SL-02", "SL-03", "WH-01", "WH-02"]);
  },
};
