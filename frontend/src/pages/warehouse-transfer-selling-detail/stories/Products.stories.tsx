import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { At603, At605, DETAIL_META, opened } from "./kit";

// THE BOX — the lines with what each is worth, the goods' value over them, and once counted what did not arrive: its
// badges in the title, the loss under the value, each problem under its line.

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail/Products",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE TEAM READS THE VALUE — each line's price and total, the goods together in the summary; no pick list, that is A's.
export const PricesAndValue: Story = {
  name: "Prices and value",
  render: () => <At603 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.getByTestId("transfer-line-6031-price")).toHaveTextContent("65.600");
    await expect(page.getByTestId("transfer-line-6031-total")).toHaveTextContent("328.000");
    await expect(page.getByTestId("transfer-detail-stat-value")).toHaveTextContent("488.000");
    await expect(page.queryByTestId("transfer-detail-stat-racks")).toBeNull();
    await expect(page.queryByTestId("transfer-detail-pick-hint")).toBeNull();
  },
};

// ACCEPTED WITH PROBLEMS — one broken and one missing as badges beside the status (no icon on a badge), their worth as the
// value's loss, and each under its line.
export const AcceptedWithProblems: Story = {
  name: "Accepted with problems",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.getByTestId("transfer-detail-missing")).toHaveTextContent("1 missing");
    await expect(page.getByTestId("transfer-detail-broken")).toHaveTextContent("1 broken");
    await expect(page.getByTestId("transfer-detail-stat-value")).toHaveTextContent(/130\.000 lost/);
    await expect(page.getByTestId("transfer-line-6051-problems")).toBeInTheDocument();
    await expect(page.queryByTestId(/transfer-action-/)).toBeNull();
  },
};

// A PROBLEM CARD WITH NOTHING IN FRONT OF IT CARRIES ITS ICON — a transfer keeps no photo, so the card leads with what
// went wrong: broken in red, missing in amber.
export const ProblemCardsCarryTheirIcon: Story = {
  name: "Problem cards · icon",
  render: () => <At605 />,
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(page.getByTestId("transfer-line-6051-broken-icon")).toBeInTheDocument();
    await expect(page.getByTestId("transfer-line-6051-missing-icon")).toBeInTheDocument();
  },
};
