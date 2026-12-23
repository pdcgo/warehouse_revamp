import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../components/chrome/layerStory";
import { DESKTOP, PHONE, SELLING_META, resolutionCalls, sellingAt, typeInto } from "../../features/restockResolution/storyKit";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { countedInForStory } from "../../../.storybook/restockResolutionScenario";
import { userEvent } from "../../lib/userEventStory";

// A SUPPLIER'S RESHIPPING (backlog #101, live since the-restock-resolutions-prototype-is-accepted), read by either
// side through CustomShipmentDetail (a-suppliers-reshipping-comes-in-as-a-custom-shipment): the selling team sees its
// lines priced (its price values the stock and moves no money — his rule), edits the resi until Tiba
// (CustomShipmentResiSet) and the prices until Terima (CustomShipmentPricesSet), marks it Hilang while on its way
// (CustomShipmentMarkLost); the warehouse is answered no seller price (a-warehouse-sees-no-seller-money), signs for it with
// the door charge (CustomShipmentArrive) and counts it in (CustomShipmentReceive).

const Seller901 = sellingAt("/inventories/custom-shipments/in/901");
const Seller902 = sellingAt("/inventories/custom-shipments/in/902");
const AnOutboundId = sellingAt("/inventories/custom-shipments/in/801");

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping",
  component: Seller901,
  ...SELLING_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function page(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("inbound-detail-page", {}, { timeout: 4000 });
  return canvas;
}

/**
 * An act's confirm, once it hears what comes next (`layerHears`). Its focus trap moves the focus to its × a frame after
 * it opens: a box typed into before then loses its later keys to the × — the resi saved as "JNE", the price as Rp 12 —
 * and a space presses it, closing the dialog unsaved (#422).
 */
async function confirmOpened() {
  const confirm = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
  await layerHears(confirm);
  return within(confirm);
}

/**
 * THE SELLER'S VIEW — #901 on its way: from the supplier to Gudang Pusat for restock #503, its line priced, its acts. The
 * browser tab names the parcel by its number, never a recipient (the-browser-tab-names-the-page-and-its-record).
 */
export const TheSellersView: Story = {
  name: "Seller — on its way, priced",
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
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

/** UBAH RESI — until Tiba the seller corrects the tracking number. */
export const EditTheResi: Story = {
  name: "Seller — edit the resi",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-edit-resi-901"));
    const dialog = await confirmOpened();
    await typeInto(dialog.getByTestId("inbound-resi-input"), "JNE0000111122");
    await userEvent.click(dialog.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("inbound-resi")).toHaveTextContent("JNE0000111122"));
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentResiSet"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 12n, id: 901n, resi: "JNE0000111122" });
  },
};

/** UBAH HARGA — until Terima the seller re-prices the lines (the stock's value; no money moves). */
export const EditThePrices: Story = {
  name: "Seller — edit the prices",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-edit-prices-901"));
    const dialog = await confirmOpened();
    await expect(dialog.getByTestId("inbound-price-74")).toHaveValue("65.000");
    await typeInto(dialog.getByTestId("inbound-price-74"), "60000");
    await userEvent.click(dialog.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("inbound-total")).toHaveTextContent("Rp 120.000"));
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentPricesSet"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 12n, id: 901n, lines: [{ itemId: 90101n, priceUnit: 60000 }] });
  },
};

/** TANDAI HILANG — the parcel never came: Hilang, its reason in the trail; no act is left. */
export const MarkItLost: Story = {
  name: "Seller — mark it lost",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await userEvent.click(canvas.getByTestId("inbound-action-mark-lost-901"));
    const dialog = await confirmOpened();
    await typeInto(dialog.getByTestId("inbound-lost-reason"), "Kurir tidak bisa melacak paket");
    await userEvent.click(dialog.getByTestId("confirm-action"));
    await waitFor(() => expect(canvas.getByTestId("inbound-status-lost")).toBeVisible());
    await expect(canvas.getByTestId("inbound-trail-lost")).toHaveTextContent("Kurir tidak bisa melacak paket");
    await expect(canvas.queryByTestId("inbound-action-edit-resi-901")).toBeNull();
    await expect(resolutionCalls()[0]!.req).toMatchObject({ teamId: 12n, id: 901n, reason: "Kurir tidak bisa melacak paket" });
  },
};

/** COUNTED IN — 902 came one short and one broken: each line's Penyesuaian says it. */
export const CountedIn: Story = {
  name: "Seller — counted in, one broken and one short",
  render: () => <Seller902 />,
  beforeEach: (context) => {
    SELLING_META.beforeEach(context);
    countedInForStory();
  },
};

/** ON A PHONE — the header one row (back, number, step), the sections as tabs, the acts at the foot; nothing runs off. */
export const OnAPhone: Story = {
  name: "Phone — the seller's page",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await expect(canvas.getByTestId("inbound-title")).toHaveTextContent("#901");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

/** NOT AN INBOUND PARCEL — an outbound parcel's id reads as not found here (its own page is the custom-shipment detail). */
export const AnOutboundIdIsNotFound: Story = {
  name: "Not found — an outbound parcel's id",
  render: () => <AnOutboundId />,
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(within(canvasElement).getByTestId("inbound-not-found")).toBeVisible(), { timeout: 4000 });
  },
};
