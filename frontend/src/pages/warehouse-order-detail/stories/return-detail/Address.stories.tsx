import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../../../lib/userEventStory";
import { AtReturn101, AtReturn103, WAREHOUSE_ORDER_DETAIL_META, aWaitingReturn, loaded } from "../kit";

// A RETURN'S OWN ADDRESS (a-return-has-its-own-address) — where Back leads from it, and what the address does with an
// order that is not a return.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Address",
  ...WAREHOUSE_ORDER_DETAIL_META,
  component: AtReturn101,
  beforeEach: aWaitingReturn,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** BACK — to Retur's list, where the row was opened; never the order list. */
export const BackGoesToRetur: Story = {
  name: "Back goes to Retur",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("warehouse-order-back"));
    await waitFor(() => expect(canvas.getByTestId("at-returns")).toBeInTheDocument());
  },
};

/** NOT A RETURN, AT A RETURN'S ADDRESS — `/inventories/returns/103` lands on its order page, *Order #103*, no Retur. */
export const NotAReturnIsItsOrder: Story = {
  name: "Not a return is its order",
  render: () => <AtReturn103 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("Order"));
    await expect(canvas.getByTestId("warehouse-order-title")).toHaveTextContent("#103");
    await expect(canvas.queryByTestId("warehouse-order-return-panel")).toBeNull();
  },
};
