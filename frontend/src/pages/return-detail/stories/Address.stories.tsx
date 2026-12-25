import type { Meta, StoryObj } from "@storybook/react-vite";
import { within } from "storybook/test";

import { drawn } from "../../../lib/drawnStory";
import { userEvent } from "../../../lib/userEventStory";
import { AtReturn103, RETURN_DETAIL_META, loaded } from "./kit";

// A RETURN'S OWN ADDRESS (a-return-has-its-own-address) — where Back leads from it, and what the address does with an
// order that is not a return.

const meta = {
  title: "Pages/Warehouse/Inventories/Returns/Detail/Address",
  ...RETURN_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** BACK — to Retur's list, where the row was opened; never the order list. */
export const BackGoesToRetur: Story = {
  name: "Back goes to Retur",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Back to Returns" }));
    await drawn(canvasElement, "at-returns");
  },
};

/** NOT A RETURN, AT A RETURN'S ADDRESS — `/inventories/returns/103` is sent to its order page. */
export const NotAReturnIsItsOrder: Story = {
  name: "Not a return is its order",
  render: () => <AtReturn103 />,
  play: async ({ canvasElement }) => {
    await drawn(canvasElement, "at-order");
  },
};
