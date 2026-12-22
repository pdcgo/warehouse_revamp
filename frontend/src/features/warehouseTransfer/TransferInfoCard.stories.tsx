import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { TransferInfoCard } from "./TransferInfoCard";
import { storyTransfer } from "./storyTransfer";

// WHICH TRANSFER THIS IS — the card a warehouse's act opens with: the other end, whose goods, the parcel once shipped.

const meta = {
  title: "Features/WarehouseTransfer/TransferInfoCard",
  component: TransferInfoCard,
  parameters: { signedIn: true },
  args: { transfer: storyTransfer(603n), side: "incoming", testId: "info" },
} satisfies Meta<typeof TransferInfoCard>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shipped, as its receiver reads it: where it comes from, its courier and number. */
export const Shipped: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("info-other")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("info-owner")).toHaveTextContent("Toko Melati");
    await waitFor(() => expect(canvas.getByTestId("info-courier")).toHaveTextContent("JNE"));
    await expect(canvas.getByTestId("info-receipt")).toHaveTextContent("JNE7788990011");
  },
};

/** Before it ships, as its sender reads it: where it goes, and no parcel. */
export const NotShipped: Story = {
  name: "Not shipped",
  args: { transfer: storyTransfer(601n), side: "outgoing" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("info-other")).toHaveTextContent("Gudang Cabang"));
    await expect(canvas.queryByTestId("info-courier")).toBeNull();
    await expect(canvas.queryByTestId("info-receipt")).toBeNull();
  },
};
