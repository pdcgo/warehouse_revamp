import type { Meta, StoryObj } from "@storybook/react-vite";
import { Table } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { FromCell, description } from "./FromCell";

// A LIST ROW'S *DARI* — the team a record comes from and who made it; a click opens a card of both
// (a-from-cell-opens-the-team-and-the-person).
//
//   | story                     | the rule it pins                                                    |
//   | ------------------------- | ------------------------------------------------------------------- |
//   | Default                   | the team's name, the person under it                                |
//   | OpensTheTeamAndThePerson  | a click opens their two cards — and never reaches the row it sits on |
//   | NoPersonKnown             | no second line, and the card holds the team alone                   |

const onRow = fn();

const meta = {
  title: "Components/Entity/FromCell",
  component: FromCell,
  parameters: { docs: { description: { component: description } } },
  args: {
    team: { teamName: "Toko Melati", teamType: TeamType.SELLING, teamId: 12n },
    teamName: "Toko Melati",
    user: { name: "Eko Prasetyo", username: "eko", avatarUrl: "" },
    by: "by Eko Prasetyo",
    testId: "from",
  },
  beforeEach: () => {
    onRow.mockClear();
  },
  render: (args) => (
    <Table.Root size="sm" w="auto">
      <Table.Body>
        <Table.Row data-testid="row" onClick={onRow}>
          <Table.Cell maxW="11rem">
            <FromCell {...args} />
          </Table.Cell>
        </Table.Row>
      </Table.Body>
    </Table.Root>
  ),
} satisfies Meta<typeof FromCell>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("from")).toHaveTextContent("Toko Melatiby Eko Prasetyo");
  },
};

export const OpensTheTeamAndThePerson: Story = {
  name: "Opens the team and the person",
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("from"));
    const card = await screen.findByTestId("from-card");
    await waitFor(() => expect(card).toBeVisible());

    await expect(card).toHaveTextContent("Toko Melati");
    await expect(card).toHaveTextContent("Eko Prasetyo");
    // Neither the click that opened it nor one inside the card reaches the row.
    await userEvent.click(within(card).getByText("Eko Prasetyo"));
    await expect(onRow).not.toHaveBeenCalled();
  },
};

export const NoPersonKnown: Story = {
  name: "No person known",
  args: { user: undefined, by: "" },
  play: async ({ canvasElement }) => {
    const from = within(canvasElement).getByTestId("from");
    await expect(from).toHaveTextContent(/^Toko Melati$/);

    await userEvent.click(from);
    const card = await screen.findByTestId("from-card");
    await waitFor(() => expect(card).toBeVisible());
    await expect(card).not.toHaveTextContent("Made by");
  },
};
