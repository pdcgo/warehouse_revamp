import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { PHONE } from "../../features/customShipment/storyKit";
import { LIST_META, loaded, rowIds } from "./stories/kit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";

// THE WAREHOUSE'S QUEUE of custom shipments: every parcel Gudang Pusat (11) ships, whichever team asked
// (the-selling-team-asks-the-warehouse-ships — the warehouse picks, packs and hands over), live through the stub
// transport. It reads no seller money (a-warehouse-sees-no-seller-money) and of a *Kami bayar* ongkir only that it is the
// team's (the-warehouse-sees-the-ongkir-it-paid). Toko Melati's 806 ships from Gudang Cabang, so it is not here.

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/List",
  ...LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("custom-shipments-warehouse")).toBeVisible();
    await expect(rowIds(canvasElement)).toEqual(["808", "807", "805", "804", "803", "802", "801"]);
    // Whose parcel each is — another team's too.
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-other-807")).toHaveTextContent("Toko Kenanga"));
    await expect(canvas.getByTestId("custom-shipment-other-801")).toHaveTextContent("Toko Melati");

    // NO MONEY BUT ITS OWN: no value column, none of the team's acts (the row's ⋯ holds Ubah Tag alone —
    // RowMenu.stories), no Paket Baru.
    await expect(canvas.queryByTestId("custom-shipment-value-801")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-actions-801")).toBeVisible();
    await expect(canvas.queryByTestId("open-create-custom-shipment")).toBeNull();
    // THE FREIGHT — the amount over who pays; the team's own amount never reaches the warehouse, so it reads "Rp -".
    await expect(canvas.getByTestId("custom-shipment-pay-802")).toHaveTextContent("Rp -Paid by the team");
    await expect(canvas.getByTestId("custom-shipment-pay-802")).not.toHaveTextContent("18.000");
    await expect(canvas.getByTestId("custom-shipment-pay-804")).toHaveTextContent("Rp 12.000Paid by the warehouse");
  },
};

export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipments-table")).toHaveAttribute("data-layout", "phone");
    await expect(canvas.getByRole("heading", { name: "Parcels to Ship" })).toBeVisible();
    await expect(canvas.queryByTestId("open-create-custom-shipment")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};
