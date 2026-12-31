import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { PICK_META, pickAt } from "./kit";

const None = pickAt("");
const NotOurs = pickAt("806");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick/States",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened with no parcel asked for: the page says so and reads nothing. */
export const NothingAsked: Story = {
  name: "Nothing asked",
  render: () => <None />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("pick-order-empty", {}, { timeout: 5000 })).toHaveTextContent("No parcel selected yet");
    await expect(customShipmentScenario.calls).toHaveLength(0);
  },
};

/** Another warehouse's parcel is not found — 806 ships from Gudang Cabang. */
export const AnotherWarehouses: Story = {
  name: "Another warehouse's",
  render: () => <NotOurs />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("pick-order-empty")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("pick-order-row-806")).toBeNull();
  },
};
