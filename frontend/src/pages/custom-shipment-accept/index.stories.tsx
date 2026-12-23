import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { atThePhonesFoot, isABottomDrawer } from "../../components/chrome/phoneFootStory";
import { A_01_1, acceptControl, confirmAccept, count, countWhole, expectAccept, place } from "../../features/receiving/storyReceiving";
import { PHONE, WAREHOUSE_META, resolutionCalls, warehouseAt } from "../../features/restockResolution/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../lib/userEventStory";

// TERIMA — the warehouse counts an inbound custom shipment in, on a page of its own (the restock's and the transfer's
// accept page, on the shared ReceiveBoxView), Gudang Pusat (11) through the stub transport.
//
//   902  a supplier's reshipping, at the door (Tiba) — 15 Gula Pasir 1kg, the courier's Rp 8.000 noted at Tiba
//   901  a supplier's reshipping, still on its way — not to be counted yet

const Accept902 = warehouseAt("/inventories/custom-shipments/in/902/accept");
const Accept901 = warehouseAt("/inventories/custom-shipments/in/901/accept");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Accept",
  component: Accept902,
  ...WAREHOUSE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId("inbound-accept-page", {}, { timeout: 4000 });
  return canvas;
}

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

/** 14 in the box, 1 of them broken: 13 good go to the rack, the line says 1 short, and that is what is sent. */
export const BrokenAndShort: Story = {
  name: "Broken and short",
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    await count(canvasElement, 73n, "14", "1");
    await place(canvasElement, 73n, 0, A_01_1);
    await confirmAccept(canvasElement);

    await waitFor(() => expect(resolutionCalls()).toHaveLength(1), { timeout: 5000 });
    await expect(resolutionCalls()[0]!.req).toMatchObject({ id: 902n, lines: [{ itemId: 90201n, received: 14n, broken: 1n, rackId: A_01_1 }] });
  },
};

/** A parcel still on its way is not counted: the page says so and offers the parcel's own page. */
export const NotAtTheDoorYet: Story = {
  name: "Not at the door yet",
  render: () => <Accept901 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("accept-not-acceptable")).toBeVisible();
    await userEvent.click(canvas.getByTestId("accept-open-parcel"));
    await canvas.findByTestId("inbound-detail-page", {}, { timeout: 5000 });
    await expect(resolutionCalls()).toEqual([]);
  },
};
