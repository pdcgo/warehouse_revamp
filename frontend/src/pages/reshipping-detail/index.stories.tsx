import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { PHONE } from "../../features/restockResolution/storyKit";
import { RESHIPPING_META, opened } from "./stories/kit";

// A SUPPLIER'S RESHIPPING (backlog #101, live since the-restock-resolutions-prototype-is-accepted), read by either
// side through CustomShipmentDetail (a-suppliers-reshipping-comes-in-as-a-custom-shipment): the selling team sees its
// lines priced (its price values the stock and moves no money — his rule), edits the resi until Tiba
// (CustomShipmentResiSet) and the prices until Terima (CustomShipmentPricesSet), marks it Hilang while on its way
// (CustomShipmentMarkLost); the warehouse is answered no seller price (a-warehouse-sees-no-seller-money), signs for it with
// the door charge (CustomShipmentArrive) and counts it in (CustomShipmentReceive).

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping",
  ...RESHIPPING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SELLER'S VIEW — #901 on its way: from the supplier to Gudang Pusat for restock #503, its line priced, its acts. The
 * browser tab names the parcel by its number, never a recipient (the-browser-tab-names-the-page-and-its-record).
 */
export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
    await expect(canvas.getByTestId("inbound-title")).toHaveTextContent("Parcel #901");
    await expect(canvas.getAllByTestId("custom-shipment-kind-reshipping")[0]).toHaveTextContent("Reshipping");
    await tabTitleIs("#901 · PDC Warehouse");
    await expect(canvas.getByTestId("inbound-status-on_the_way")).toBeVisible();
    await expect(canvas.getByTestId("inbound-supplier")).toHaveTextContent("PT Sumber Makmur");
    await waitFor(() => expect(canvas.getByTestId("inbound-other")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("inbound-restock")).toHaveTextContent("Restock #503");
    await expect(canvas.getByTestId("inbound-total")).toHaveTextContent("Rp 130.000");
    await expect(canvas.getByTestId("inbound-action-edit-resi-901")).toBeVisible();
    await expect(canvas.getByTestId("inbound-action-mark-lost-901")).toBeVisible();
    await expect(canvas.getByTestId("inbound-action-edit-prices-901")).toBeVisible();
  },
};

/** ON A PHONE — the header one row (back, number, step), the sections as tabs, the acts at the foot; nothing runs off. */
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
    await expect(canvas.getByTestId("inbound-title")).toHaveTextContent("#901");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
