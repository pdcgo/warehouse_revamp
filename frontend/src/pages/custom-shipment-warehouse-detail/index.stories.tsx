import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { PHONE } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { DETAIL_META, opened } from "./stories/kit";

// THE WAREHOUSE'S PAGE FOR ONE PARCEL, Gudang Pusat (11), live through the stub transport: CustomShipmentDetail as the
// warehouse (no seller money) and the sample's racks from StockPickLocations by its take. Default and Mobile sit first;
// the same title holds the folders below, one file each in ./stories:
//
//   Sections       the page's sections on a desktop, its tabs on a phone, the acts at a phone's foot
//   Lines          what is in it — the racks its take drew, a reship's broken units; Ambil opens the pick list
//   Handover       Serahkan: who pays the courier, the cost, the resi
//   Trail          what the warehouse reads of the team's edits; another warehouse's parcel
//   GoodsMissing   the goods-missing note
//   TeamKnownLate  nothing drawn until the team is known

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Detail",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A SAMPLE TO PICK: its lines — each with the racks its take drew — and Ambil, which opens the pick list; the parcel's
// facts and the team's note in sections of their own. No value anywhere, and the freight still to be typed. The browser
// tab names the parcel by its number, never the recipient (the-browser-tab-names-the-page-and-its-record).
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(canvas.getByTestId("custom-shipment-detail-status")).toHaveTextContent("Requested");
    await tabTitleIs("#801 · PDC Warehouse");
    await expect(canvas.getByTestId("custom-shipment-detail-note")).toHaveTextContent("Untuk video ulasan");
    await expect(canvas.getByTestId("custom-shipment-rack-74-41")).toHaveTextContent(/^A-01-1\s*3$/);
    await expect(canvas.queryByTestId("custom-shipment-value-74")).toBeNull();
    await expect(canvas.queryByTestId("custom-shipment-total")).toBeNull();
    await expect(canvas.getByTestId("custom-shipment-pick-open")).toBeVisible();
    await expect(canvas.queryByTestId("custom-shipment-handover-open")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("custom-shipment-detail-payer")).toHaveTextContent("Typed by the warehouse at the handover"));
    await expect(canvas.getByTestId("custom-shipment-detail-ongkir")).toHaveTextContent("Rp -Typed by the warehouse at the handover");
    await expect(canvas.getByTestId("custom-shipment-timeline-awaiting")).toHaveTextContent("Waiting for the warehouse to pick");
  },
};

export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("custom-shipment-rack-74-41")).toBeVisible();
    await fitsTheScreen(canvasElement);
  },
};
