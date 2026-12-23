import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { userEvent } from "../../../lib/userEventStory";
import { DETAIL_META, routedAt } from "./kit";

const At604 = routedAt(604n);

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Detail/Header",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// BACK GOES TO ITS TAB (the-warehouses-transfers-are-one-line-with-two-tabs) — B's Back lands on Masuk,
// `?direction=incoming`; A's on Keluar, the list's own path.
export const BackGoesToItsTab: Story = {
  name: "Back goes to its tab",
  render: () => <At604 />,
  beforeEach: () => {
    asTeam(14n)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("transfer-detail-side")).toHaveTextContent(/incoming/i);
    await userEvent.click(canvas.getAllByTestId("transfer-detail-back")[0]!);
    await canvas.findByTestId("at-transfer-list");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent("?direction=incoming");
  },
};
