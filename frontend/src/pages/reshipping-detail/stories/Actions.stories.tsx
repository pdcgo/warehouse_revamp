import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { resolutionCalls, typeInto } from "../../../features/restockResolution/storyKit";
import { userEvent } from "../../../lib/userEventStory";
import { RESHIPPING_META, opened } from "./kit";

// WHAT THE SELLER DOES TO IT — the resi until Tiba, the prices until Terima, Tandai Hilang while it is on its way.

const meta = {
  title: "Pages/Selling/Inventories/Custom Shipments/Detail/Reshipping/Actions",
  ...RESHIPPING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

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

/** UBAH RESI — until Tiba the seller corrects the tracking number. */
export const EditTheResi: Story = {
  name: "Edit the resi",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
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
  name: "Edit the prices",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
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
  name: "Mark it lost",
  play: async ({ canvasElement }) => {
    const canvas = await opened(canvasElement);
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
