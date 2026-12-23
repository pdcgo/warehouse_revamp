import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor } from "storybook/test";

import { atThePhonesFoot, isABottomDrawer } from "../../components/chrome/phoneFootStory";
import { A_01_1, acceptControl, confirmAccept, countWhole, expectAccept } from "../../features/receiving/storyReceiving";
import { PHONE, resolutionCalls } from "../../features/restockResolution/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../lib/userEventStory";
import { ACCEPT_META, loaded } from "./stories/kit";

// THE CUSTOM SHIPMENT'S ACCEPT PAGE — Default and Mobile sit first; the same title holds the folders below, one file each
// in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Count   a box counted in broken and short
//   States  a parcel not at the door yet

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Accept",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE WHOLE BOX, COUNTED TO A RACK — Terima waits for the count, then sends one CustomShipmentReceive as the warehouse,
 * Tiba's charge and its note with it, and the page leaves for the parcel's own.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // What the parcel's receive does not keep is said over the page.
    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expectAccept(canvasElement, false);
    await countWhole(canvasElement, 73n, A_01_1);
    await expectAccept(canvasElement, true);
    await confirmAccept(canvasElement);

    await canvas.findByTestId("inbound-detail-page", {}, { timeout: 5000 });
    await waitFor(() => expect(canvas.getByTestId("inbound-status-received")).toBeVisible());
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentReceive"]);
    await expect(resolutionCalls()[0]!.req).toMatchObject({
      teamId: 11n,
      id: 902n,
      lines: [{ itemId: 90201n, received: 15n, broken: 0n, rackId: A_01_1 }],
      doorCharge: 8000,
      doorChargeNote: "Ongkir COD diminta kurir",
    });
  },
};

/**
 * A PHONE — Terima across the foot of the screen, what it waits for over it (a-foot-button-takes-the-tab-bars-place); its
 * confirm a drawer from the bottom (a-phones-dialog-is-a-drawer), which sends the count.
 */
export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await atThePhonesFoot(acceptControl(canvasElement));
    await fitsTheScreen(canvasElement);

    await countWhole(canvasElement, 73n, A_01_1);
    await expectAccept(canvasElement, true);
    await userEvent.click(acceptControl(canvasElement));
    const confirm = await screen.findByTestId("confirm-action");
    await isABottomDrawer(await screen.findByRole("alertdialog"));
    await userEvent.click(confirm);
    await canvas.findByTestId("inbound-detail-page", {}, { timeout: 5000 });
    await expect(resolutionCalls().map((c) => c.rpc)).toEqual(["CustomShipmentReceive"]);
  },
};
