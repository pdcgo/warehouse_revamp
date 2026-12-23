import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { customShipmentScenario } from "../../../.storybook/customShipmentScenario";
import { atThePhonesFoot } from "../../components/chrome/phoneFootStory";
import { PHONE } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { FORM_META, opened } from "./stories/kit";

// PAKET BARU, the selling team's create form (the-selling-team-asks-the-warehouse-ships), live: CustomShipmentCreate and
// CustomShipmentReshipOptions through the stub transport, the reship's supplier resolved by supplier_service's reads.
// The same title also holds the folders below, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Sample    a sample from the warehouse's shelves, to the new parcel's page
//   Reship    a problem restock's broken units back to one supplier
//   Payment   who pays the courier — *Tanpa ongkir* by default
//   Return    a restock's *Retur ke Supplier* opening this form

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Form",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A NEW FORM, A SAMPLE BY DEFAULT: the products come from a warehouse's shelves, so the warehouse comes first; *Tanpa
// ongkir* is picked and asks nothing more; the ready line names the first thing missing, the button is off. The reship's
// choices are not asked until a reship is picked.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-form-kind-hint")).toHaveTextContent(/handed over at the warehouse is recorded by the warehouse/i);
    await expect(canvas.getByTestId("custom-shipment-form-warehouse-first")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-form-missing-warehouse")).toBeVisible();
    await expect(canvas.getByTestId("custom-shipment-form-submit")).toBeDisabled();
    await expect(canvas.getByTestId("custom-shipment-form-payer-none")).toHaveAttribute("data-state", "checked");
    await expect(canvas.queryByTestId("custom-shipment-form-team-pays")).toBeNull();
    await expect(customShipmentScenario.calls.some((c) => c.rpc === "CustomShipmentReshipOptions")).toBe(false);
  },
};

// A PHONE — where the goods come from is a card of its own over the goods, and Buat Paket sits at the screen's foot.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipment-form-source-card")).toBeVisible();
    await atThePhonesFoot(canvas.getByTestId("custom-shipment-form-submit"));
    await fitsTheScreen(canvasElement);
  },
};
