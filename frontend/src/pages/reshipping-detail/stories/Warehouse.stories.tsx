import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { countedInForStory } from "../../../../.storybook/restockResolutionScenario";
import { layerHears } from "../../../components/chrome/layerStory";
import { A_01_1, confirmAccept, countWhole } from "../../../features/receiving/storyReceiving";
import { DESKTOP, PHONE, WAREHOUSE_META, typeInto, warehouseAt } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";

// A SUPPLIER'S RESHIPPING AS THE WAREHOUSE READS IT — its restock page's shape: the box, its Kiriman, its tags, its Riwayat.
// No seller price is answered, and none drawn (a-warehouse-sees-no-seller-money).

const Warehouse901 = warehouseAt("/inventories/custom-shipments/in/901");
const Warehouse902 = warehouseAt("/inventories/custom-shipments/in/902");

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/Reshipping",
  component: Warehouse902,
  ...WAREHOUSE_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function page(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("inbound-detail-page", {}, { timeout: 4000 });
  return canvas;
}

async function confirmOpened() {
  const confirm = await screen.findByRole("alertdialog", {}, { timeout: 3000 });
  await layerHears(confirm);
  return within(confirm);
}

/** AT THE DOOR — 902, signed for with the courier's charge. */
export const Default: Story = {};

/** ON ITS WAY — 901: Tandai Tiba, or Terima straight away. */
export const OnItsWay: Story = { name: "On its way", render: () => <Warehouse901 /> };

/** COUNTED IN — 902 came one short and one broken; its good units on their rack. */
export const CountedIn: Story = {
  name: "Counted in, one broken and one short",
  beforeEach: (context) => {
    WAREHOUSE_META.beforeEach(context);
    countedInForStory();
  },
};

/** ON A PHONE — tabs under the title, the next step at the foot. */
export const Mobile: Story = { globals: PHONE };

/**
 * THE WAREHOUSE'S VIEW — #902 at its door: no seller price; the courier's charge noted at Tiba; Terima — its own page —
 * counts it in and the lines read what came: good, broken, short, the rack.
 */
export const TheWarehousesView: Story = {
  name: "At the door, then counted in",
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await expect(canvas.getByTestId("inbound-detail-page")).toHaveAttribute("data-side", "warehouse");
    await expect(canvas.getByTestId("inbound-lines")).not.toHaveTextContent("16.000");
    await expect(canvas.queryByTestId("inbound-total")).toBeNull();
    await expect(canvas.getByTestId("inbound-door-charge")).toHaveTextContent("Rp 8.000");
    await expect(canvas.getByTestId("inbound-door-charge")).toHaveTextContent("Ongkir COD diminta kurir");
    await expect(canvas.getByTestId("inbound-door-charge-line")).toHaveTextContent(/^To be billed to the selling team$/);

    // Terima is a page of its own (pages/custom-shipment-accept): the whole box counted to a rack, then back here.
    await userEvent.click(canvas.getByTestId("inbound-action-receive-902"));
    await canvas.findByTestId("inbound-accept-page", {}, { timeout: 4000 });
    await countWhole(canvasElement, 73n, A_01_1);
    await confirmAccept(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("inbound-status-received")).toBeVisible());
    // The parcel is read again after the count — its lines answer a moment after its status does.
    await waitFor(() => expect(canvas.getByTestId("inbound-good-73")).toHaveTextContent("15"));
    // Nothing short: a dash, not a zero.
    await expect(canvas.getByTestId("inbound-shortcount-73")).toHaveTextContent("—");
    await waitFor(() => expect(canvas.getByTestId("inbound-lines")).toHaveTextContent("A-01-1"));
  },
};

/**
 * A CHARGE WITH NO NOTE (the-couriers-charge-note-is-optional) — #901 set arrived with Rp 5.000 and nothing for what it was
 * for: the page reads the amount and that it is billed to the team, and nothing between.
 */
export const AChargeWithNoNote: Story = {
  name: "A charge with no note",
  render: () => <Warehouse901 />,
  play: async ({ canvasElement }) => {
    const canvas = await page(canvasElement);
    await userEvent.click(await canvas.findByTestId("inbound-action-sign-901"));
    const dialog = await confirmOpened();
    await userEvent.click(dialog.getByTestId("sign-courier-asked-yes"));
    await typeInto(await dialog.findByTestId("sign-courier-charge"), "5000");
    await waitFor(() => expect(dialog.getByTestId("confirm-action")).toBeEnabled());
    await userEvent.click(dialog.getByTestId("confirm-action"));

    await waitFor(() => expect(canvas.getByTestId("inbound-door-charge")).toHaveTextContent("Rp 5.000"));
    await expect(canvas.getByTestId("inbound-door-charge")).toHaveTextContent(/^Rp 5\.000To be billed to the selling team$/);
  },
};
