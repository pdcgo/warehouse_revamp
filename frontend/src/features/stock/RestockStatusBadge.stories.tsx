import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { RestockStatus } from "../../gen/warehouse/stock/v1/restock_pb";
import { RestockStatusBadge, description } from "./RestockStatusBadge";

// Shared by the restock list and the restock page — the same status in the same colour on both.

const meta = {
  title: "Features/Stock/RestockStatusBadge",
  component: RestockStatusBadge,
  args: { status: RestockStatus.ONGOING },
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof RestockStatusBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** All four, in the order a restock moves through them. */
export const EveryStatus: Story = {
  render: () => (
    <HStack>
      <RestockStatusBadge status={RestockStatus.ONGOING} testId="s-ongoing" />
      <RestockStatusBadge status={RestockStatus.ARRIVED} testId="s-arrived" />
      <RestockStatusBadge status={RestockStatus.APPROVED} testId="s-approved" />
      <RestockStatusBadge status={RestockStatus.CANCELLED} testId="s-cancelled" />
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("s-ongoing")).toHaveTextContent("On the way");
    await expect(canvas.getByTestId("s-approved")).toHaveTextContent("Received");
  },
};
