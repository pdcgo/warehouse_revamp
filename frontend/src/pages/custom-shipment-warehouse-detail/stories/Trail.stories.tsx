import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { customShipmentScenario } from "../../../../.storybook/customShipmentScenario";
import { DETAIL_META, opened, parcelAt } from "./kit";

const At805 = parcelAt("805");
const At806 = parcelAt("806");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail/Trail",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// THE COST EDIT REACHES THE WAREHOUSE WITHOUT ITS AMOUNTS — the server sends the trail row with no description, and the
// page draws what it was sent: the warehouse reads THAT the team edited its cost, never what to.
export const TheWarehouseReadsOnlyThatTheCostWasEdited: Story = {
  name: "Only that the cost was edited",
  render: () => <At805 />,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    const edit = canvas.getByTestId("custom-shipment-timeline").querySelector("[data-kind='edit']") as HTMLElement;
    await expect(edit).toHaveTextContent("Shipping cost changed");
    await expect(within(edit).queryByTestId(/-description$/)).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-timeline")).not.toHaveTextContent("22.000");
    const sent = customShipmentScenario.answered.filter((a) => a.rpc === "CustomShipmentDetail" && a.shipment.id === 805n).at(-1);
    await expect(sent?.shipment.logs.filter((l) => l.fromStatus === l.toStatus).map((l) => l.description)).toEqual([""]);
  },
};

// ANOTHER WAREHOUSE'S PARCEL reads as not found — 806 ships from Gudang Cabang (the server answers NotFound).
export const AnotherWarehousesParcelIsNotFound: Story = {
  name: "Another warehouse's is not found",
  render: () => <At806 />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("custom-shipment-not-found")).toBeVisible(), { timeout: 4000 });
  },
};
