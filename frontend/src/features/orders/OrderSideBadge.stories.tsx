import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { OrderTimelineFrom } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderSideBadge, description } from "./OrderSideBadge";

const meta = {
  title: "Features/Orders/OrderSideBadge",
  component: OrderSideBadge,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { from: OrderTimelineFrom.WAREHOUSE },
} satisfies Meta<typeof OrderSideBadge>;

export default meta;
type Story = StoryObj<typeof meta>;

// THE TWO SIDES SIDE BY SIDE — *Warehouse* in a warehouse's colour, *Seller* in a selling team's (owner: *"gudang dan
// penjual badge"*): the words the timeline uses for a side, the colours TeamTypeBadge owns.
export const BothSides: Story = {
  name: "Both sides",
  render: () => (
    <HStack gap="2">
      <OrderSideBadge from={OrderTimelineFrom.WAREHOUSE} />
      <OrderSideBadge from={OrderTimelineFrom.SELLING} />
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const warehouse = canvas.getByTestId("order-side-warehouse");
    const seller = canvas.getByTestId("order-side-selling");

    await expect(warehouse).toHaveTextContent(/^Warehouse$/);
    await expect(seller).toHaveTextContent(/^Seller$/);
    await expect(getComputedStyle(warehouse).backgroundColor).not.toBe(getComputedStyle(seller).backgroundColor);
  },
};

// A ROW WITH NO SIDE SAYS NOTHING — no empty badge.
export const NoSide: Story = {
  name: "No side",
  args: { from: OrderTimelineFrom.UNSPECIFIED },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector("[data-testid^=\"order-side-\"]")).toBeNull();
  },
};
