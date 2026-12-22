import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { transferWire } from "../../../../.storybook/warehouseTransferStub";
import {
  ACCEPT_META,
  A_01_1,
  BERAS,
  B_02_1,
  TEH,
  askCharge,
  confirmAccept,
  countWhole,
  expectAccept,
  fillIn,
  loaded,
  saveCharge,
} from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept/Charge",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A courier's charge needs no note (the-couriers-charge-note-is-optional): an amount alone is accepted, and the transfer keeps
// it with an empty note. Nothing is noted at Tandai Tiba on a transfer, so the page opens with no charge.
export const AChargeNeedsNoNote: Story = {
  name: "Charge needs no note",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await countWhole(canvasElement, BERAS.productId, A_01_1);
    await countWhole(canvasElement, TEH.productId, B_02_1);

    const charge = await askCharge(canvasElement);
    await fillIn(charge.getByTestId("accept-courier-charge"), "5000");
    await saveCharge();
    await expectAccept(canvasElement, true);

    await confirmAccept(canvasElement);
    await canvas.findByTestId("at-transfer-detail", {}, { timeout: 4000 });
    const done = transferWire(608n);
    await expect(done.warehouseAdditionalCost).toBe(5000);
    await expect(done.warehouseAdditionalCostNote).toBe("");
  },
};
