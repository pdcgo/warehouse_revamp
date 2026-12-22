import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { TransferProductList } from "./TransferProducts";
import { storyTransfer } from "./storyTransfer";

// A TRANSFER'S PRODUCTS, WITH THEIR RACKS — which racks depends on who reads it: the sender where to take the units from,
// the receiver where the good ones were put, once it has counted the box.

const meta = {
  title: "Features/WarehouseTransfer/TransferProducts",
  component: TransferProductList,
  parameters: { signedIn: true },
  args: { teamId: 11n, transfer: storyTransfer(601n), testId: "products" },
} satisfies Meta<typeof TransferProductList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The sender: a blue pill per rack to take from, its units in a circle. */
export const TheSender: Story = {
  name: "The sender — where to take them from",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const racks = within(canvas.getByTestId("products-6011-racks"));
    await waitFor(() => expect(racks.getAllByTestId("products-6011-rack")[0]).toHaveTextContent(/^A-01-1.* 4$/));
    await expect(racks.getAllByTestId("products-6011-rack-count").map((el) => el.textContent)).toEqual(["4", "6"]);
    await expect(canvas.getByTestId("products-6011-sent")).toHaveTextContent(/^10$/);
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

/** The receiver before its count: no racks — the sender's are another warehouse's. */
export const TheReceiverBeforeTheCount: Story = {
  name: "The receiver — before its count",
  args: { teamId: 14n, transfer: storyTransfer(603n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("products-6031")).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll("[data-testid$='-racks']")).toHaveLength(0);
  },
};

/** The receiver after its count: where the good units were put. */
export const TheReceiverAfterTheCount: Story = {
  name: "The receiver — after its count",
  args: { teamId: 14n, transfer: storyTransfer(605n) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("products-6051-racks")).toHaveTextContent(/C-01-1.*4/));
  },
};
