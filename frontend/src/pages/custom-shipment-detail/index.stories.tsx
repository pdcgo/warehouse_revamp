import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { PHONE } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../lib/userEventStory";
import { DETAIL_META, opened, steps } from "./stories/kit";

// ONE PARCEL AS ITS OWNER READS IT, Toko Melati (12), live through the stub transport (CustomShipmentDetail as the
// owning team): the parcel, the goods with the sample's value, the team's acts in the header (CustomShipmentCostSet,
// CustomShipmentCancel) and the TRAIL — Diminta → Diambil → Diserahkan, or Dibatalkan.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A PARCEL THAT IS DONE: handed over by Gudang Pusat, the courier paid by the warehouse and owed back through Team Balance,
// its resi; the goods with what they were worth; the trail requested → picked → handed over, nothing left to wait for, and
// nothing left to do. The browser tab names the parcel by its number, never the recipient
// (the-browser-tab-names-the-page-and-its-record).
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-title")).toHaveTextContent("Parcel #804");
    await tabTitleIs("#804 · PDC Warehouse");
    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Handed over");
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 12.000");
    await expect(canvas.getByTestId("custom-shipment-detail-payer")).toHaveTextContent("Paid by the warehouse — repaid through Team Balance");
    // The resi is a pill under the title, copied on a click (a-detail-shows-its-references-as-pills).
    await expect(canvas.getByTestId("custom-shipment-resi")).toHaveTextContent("JNE0098123456");
    await expect(canvas.getByTestId("custom-shipment-value-74")).toHaveTextContent("65.000");
    await expect(steps(canvasElement)).toEqual(["status", "status", "created"]);
    await expect(canvas.queryByTestId("custom-shipment-timeline-awaiting")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-action-cancel-804")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-action-edit-cost-804")).toBeNull();
  },
};

// ON A PHONE THE SECTIONS ARE TABS — Barang first; Ongkir leads Paket and has no tab of its own, nor has the note.
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipment-detail-products")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-detail-tab-shipping")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-detail-tab-note")).toBeNull();
    await fitsTheScreen(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-detail-tab-delivery"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp 12.000"));
    await fitsTheScreen(canvasElement);

    await userEvent.click(canvas.getByTestId("custom-shipment-detail-tab-timeline"));
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-timeline")).toBeVisible());
    await fitsTheScreen(canvasElement);
  },
};
