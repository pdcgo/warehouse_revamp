import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, screen, waitFor, within } from "storybook/test";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { TeamPill, description } from "./TeamPill";

// A TEAM IN A LIST ROW (the selling restock list's warehouse column) — a pill with an icon and the name; a click opens the
// team's card in a popover, and never the row it sits on.

const meta = {
  title: "Components/Entity/TeamPill",
  component: TeamPill,
  parameters: {
    docs: { description: { component: description } },
  },
  args: {
    name: "Gudang Pusat",
    team: { teamId: 11n, teamName: "Gudang Pusat", teamType: TeamType.WAREHOUSE },
    testId: "team",
  },
} satisfies Meta<typeof TeamPill>;

export default meta;
type Story = StoryObj<typeof meta>;

let rowClicks = 0;

/** A CLICK OPENS THE TEAM'S CARD — its name and type — and the row under it hears nothing. */
export const Default: Story = {
  render: (args) => (
    <Box
      p="2"
      onClick={() => {
        rowClicks += 1;
      }}
    >
      <TeamPill {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    rowClicks = 0;

    await expect(canvas.getByTestId("team")).toHaveTextContent(/^Gudang Pusat$/);
    await userEvent.click(canvas.getByTestId("team"));
    const card = await screen.findByTestId("team-card", {}, { timeout: 3000 });
    await waitFor(() => expect(card).toBeVisible());
    await expect(card).toHaveTextContent("Gudang Pusat");
    await expect(card).toHaveTextContent("Warehouse");
    await userEvent.click(card);
    await expect(rowClicks).toBe(0);
  },
};

/** NOT KNOWN YET — the pill and its card carry the stand-in name. */
export const NotKnown: Story = {
  args: { name: "Gudang #14", team: undefined },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("team"));
    const card = await screen.findByTestId("team-card", {}, { timeout: 3000 });
    await expect(card).toHaveTextContent("Gudang #14");
  },
};

/** A LONG NAME IS CUT inside the column, never wrapped onto a second line. */
export const ALongName: Story = {
  args: { name: "Gudang Cabang Surabaya Timur Rungkut Industri Blok C" },
  render: (args) => (
    <Box w="40">
      <TeamPill {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const pill = within(canvasElement).getByTestId("team");
    await expect(pill.getBoundingClientRect().width).toBeLessThanOrEqual(160);
    await expect(pill.getBoundingClientRect().height).toBe(24);
  },
};
