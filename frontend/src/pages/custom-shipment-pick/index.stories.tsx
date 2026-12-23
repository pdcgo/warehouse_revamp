import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { customShipmentWrites } from "../../../.storybook/customShipmentScenario";
import { toastSays } from "../../components/feedback/toastStory";
import { PHONE, clearToasts } from "../../features/customShipment/storyKit";
import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { userEvent } from "../../lib/userEventStory";
import { PICK_META, loaded } from "./stories/kit";

// THE PARCELS' PICK LIST — Default and Mobile sit first; the same title holds the folders below, one file each in
// ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Parcels      several parcels in one walk, a reship, one left out
//   States       nothing asked for, none of it this warehouse's
//   FormerCodes  a product's former codes still count

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * ONE PARCEL, PICKED: 801's three Beras are filled, the parcel ticked and set picked — one CustomShipmentPicked as the
 * warehouse — and it stays on the list, out of the walk.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    clearToasts();
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-count-801")).toHaveTextContent(/^0 \/ 3$/);
    await expect(canvas.getByTestId("pick-order-set-packed")).toBeDisabled();
    await userEvent.click(canvas.getByTestId("pick-line-fill-74"));
    await waitFor(() => expect(canvas.getByTestId("pick-order-row-801")).toHaveAttribute("data-fulfilled", "true"));
    await userEvent.click(canvas.getByTestId("pick-order-check-801"));
    await expect(canvas.getByTestId("pick-order-set-packed")).toHaveTextContent(/^Picked1$/);
    await expect(canvas.getByTestId("pick-order-set-count")).toHaveTextContent("1");
    await userEvent.click(canvas.getByTestId("pick-order-set-packed"));

    await toastSays("1 parcel picked");
    await expect(customShipmentWrites().map((c) => ({ rpc: c.rpc, ...c.req }))).toEqual([
      expect.objectContaining({ rpc: "CustomShipmentPicked", teamId: 11n, id: 801n }),
    ]);
    await waitFor(() => expect(canvas.getByTestId("pick-order-left-out-801")).toBeInTheDocument(), { timeout: 4000 });
  },
};

export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(canvas.getByTestId("pick-line-74")).toBeInTheDocument();
    await fitsTheScreen(canvasElement);
  },
};
