import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { orderDetailFor } from "../../../.storybook/fixtures";
import { OrderIdentityCard } from "./OrderIdentityCard";

// WHICH ORDER a dialog is about (an-act-names-its-record-and-its-status-move) — the resi to copy, the courier's badge, the
// order's status. 101 is Toko Melati's pending order, with a resi.
const ORDER = orderDetailFor(101n)!;

const meta = {
  title: "Features/Orders/OrderIdentityCard",
  component: OrderIdentityCard,
  args: { order: ORDER, testId: "order-identity" },
  render: (args) => (
    <Box maxW="md">
      <OrderIdentityCard {...args} />
    </Box>
  ),
} satisfies Meta<typeof OrderIdentityCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order-identity-receipt")).toHaveTextContent(ORDER.receiptCode);
    await waitFor(() => expect(canvasElement.querySelector('[data-testid^="shipment-channel-badge-"]')).toBeVisible());
    await expect(canvas.getByTestId("order-identity-status-badge")).toBeVisible();
  },
};

/** NO RESI YET — said, never an empty line. */
export const NoReceiptYet: Story = {
  args: { order: { ...ORDER, receiptCode: "" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("order-identity-receipt")).toBeNull();
    await expect(canvas.getByTestId("order-identity-title")).toHaveTextContent(/\S/);
  },
};
