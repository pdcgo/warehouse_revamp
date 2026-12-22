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
  },
};
