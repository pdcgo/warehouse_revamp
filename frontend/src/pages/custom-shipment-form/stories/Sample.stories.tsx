import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { customShipmentScenario, customShipmentWrites } from "../../../../.storybook/customShipmentScenario";
import { toastSays } from "../../../components/feedback/toastStory";
import { typeNumber } from "../../../components/inputs/numberInputStory";
import { CustomShipmentKind } from "../../../gen/warehouse/inventory/v1/custom_shipment_pb";
import { clearToasts, pickTeamIn } from "../../../features/customShipment/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { FORM_META, created, fillSample, opened, pickBeras } from "./kit";

// PAKET BARU, A SAMPLE — the warehouse, then the team's products it holds and how many; its stock goes down at create.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Form/Sample",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// READY — every part answered; nothing is sent until the button.
export const Ready: Story = {
  name: "Ready to create",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await fillSample(canvasElement);
    await expect(canvas.getByTestId("custom-shipment-form-submit")).toBeEnabled();
    await expect(canvas.getByTestId("custom-shipment-form-summary")).toHaveTextContent("Beras Pandan Wangi 5kg");
    await expect(canvas.getByTestId("custom-shipment-form-pieces")).toHaveTextContent("3 pcs");
    await expect(canvas.queryByTestId("custom-shipment-form-team-pays")).toBeNull();
    await expect(customShipmentWrites()).toEqual([]);
  },
};

// CREATED — the request is the real one: the warehouse and each product with its count (the server copies the code and
// name), account 0 and cost 0, the form's key; the form lands on the new parcel, Diminta, worth its batches' value.
export const Created: Story = {
  name: "Created",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await fillSample(canvasElement);
    await userEvent.click(canvas.getByTestId("custom-shipment-form-submit"));

    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-page")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("custom-shipment-title")).toHaveTextContent("Parcel #809");
    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Requested");
    await expect(canvas.getByTestId("custom-shipment-total")).toHaveTextContent("195.000");

    await expect(created()).toMatchObject({
      teamId: 12n,
      kind: CustomShipmentKind.SAMPLE,
      warehouseId: 11n,
      restockId: 0n,
      lines: [{ productId: 74n, restockItemId: 0n, quantity: 3n }],
      recipient: { name: "Rina Kusuma", phone: "0812-7777-1010", address: "Jl. Cihampelas 88, Bandung" },
      shipmentChannelId: 91n,
      financeAccountId: 0n,
      shippingCost: 0,
      note: "Untuk video ulasan",
    });
    await expect(String(created()?.idempotencyKey ?? "")).not.toBe("");
  },
};

// NEVER MORE THAN THE SHELF HOLDS (a-shelf-never-goes-below-zero): typed past it, the count settles back to what Gudang
// Pusat holds when the field is left — the transfer form's quantity, as it is.
export const MoreThanTheShelfHolds: Story = {
  name: "More than the shelf holds settles back",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await pickTeamIn(canvas.getByTestId("custom-shipment-form-warehouse"), "WH-01");
    await pickBeras();
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-available-74")).toHaveTextContent("25 on hand"));
    const count = await canvas.findByTestId("custom-shipment-form-count-74");
    // A zag number box: typed at user-event speed, the 0 can land before the 3 ("03") on a loaded PC (#418's shape, #425).
    await typeNumber(count, "30");
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-form-missing-stock")).toBeVisible());
    await expect(canvas.getByTestId("custom-shipment-form-available-74")).toHaveTextContent("25 on hand");

    await userEvent.click(canvas.getByTestId("custom-shipment-form-name"));
    await waitFor(() => expect(count).toHaveValue("25"));
  },
};

// REFUSED — the server's sentence (here: the shelf ran short since the form read it) in the toast; nothing is lost, the
// button can be pressed again.
export const Refused: Story = {
  name: "Refused, the form kept",
  play: async ({ canvasElement }) => {
    clearToasts();
    const canvas = await opened(canvasElement);

    await fillSample(canvasElement);
    customShipmentScenario.refuseNext = { rpc: "CustomShipmentCreate", message: "not enough stock: SKU-BERAS-5K" };
    await userEvent.click(canvas.getByTestId("custom-shipment-form-submit"));

    await toastSays("Parcel not created");
    await toastSays("not enough stock: SKU-BERAS-5K");
    await expect(canvas.getByTestId("custom-shipment-form")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-form-name")).toHaveValue("Rina Kusuma");
    await expect(canvas.getByTestId("custom-shipment-form-submit")).toBeEnabled();
  },
};
