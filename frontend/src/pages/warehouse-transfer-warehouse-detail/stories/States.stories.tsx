import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { DETAIL_META, routedAt } from "./kit";

const At605 = routedAt(605n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail/States",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// B's view once accepted: where the good units went, and what was broken or missing.
export const ReceiverAfterTheCount: Story = {
  name: "Accepted, the receiver's",
  render: () => <At605 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("transfer-line-6051-put-away")).toHaveTextContent(/C-01-1.*4/));
    await expect(canvas.getByTestId("transfer-detail-on-site")).toHaveTextContent("5.000");
    // The courier's charge B paid at its door: the figure, its note, then that the selling team is billed — the
    // restock's warehouse page's words (the-warehouse-detail-says-its-cod-short); the team's page says it owes it (#543).
    await expect(canvas.getByTestId("transfer-detail-on-site")).toHaveTextContent(
      /5\.000Biaya bongkar kurirTo be billed to the selling team$/,
    );
  },
};

// A, the sender, reads no courier's charge: it was asked at B's door, between B and the selling team.
export const SenderAfterTheCount: Story = {
  name: "Accepted, the sender's",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("transfer-detail-status")).toBeInTheDocument());
    await expect(canvas.queryByTestId("transfer-detail-on-site")).toBeNull();
  },
};
