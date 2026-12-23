import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { PHONE } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { LIST_META, loaded } from "./kit";

// SEVERAL AT ONCE — the parcels just asked for are ticked, then Ambil opens one pick list for all of them; a row's own
// step sits at its right end.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List/Bulk",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Two ticked: the card counts them and offers Ambil. */
export const TwoTicked: Story = {
  name: "Two ticked",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-pick-801"));
    await userEvent.click(canvas.getByTestId("custom-shipment-pick-803"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-bulk-pick")).toBeVisible());
  },
};

/** Ambil opens the pick list for the ticked parcels. */
export const PickOpensThePickList: Story = {
  name: "Ambil opens the pick list",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-pick-801"));
    await userEvent.click(canvas.getByTestId("custom-shipment-pick-803"));
    await userEvent.click(await canvas.findByTestId("custom-shipment-bulk-pick"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("?ids=801,803"), { timeout: 5000 });
  },
};

/** A phone: no boxes — the card, the hold hint, the blocks. */
export const OnAPhone: Story = {
  name: "Phone",
  globals: PHONE,
};
