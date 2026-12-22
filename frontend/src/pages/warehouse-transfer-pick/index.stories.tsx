import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { PICK_META, loaded } from "./stories/kit";

// THE TRANSFERS' PICK LIST — Default and Mobile sit first; the same title holds the folders below, one file each in
// ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Products    the walk, per transfer instead of per product
//   Scan        a scanned SKU counts, and who may not
//   States      nothing to pick, and who the page is not for
//   Transfers   the transfers beside the walk — marked processed, opened by their number

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** ONE CARD PER PRODUCT over every transfer, each rack a pill with its units; 602 is listed and not walked. No values. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-summary-total")).toHaveTextContent(/^24$/);
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent(/^2$/);
    for (const pid of ["71", "73", "74"]) await expect(canvas.getByTestId(`pick-line-${pid}`)).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-line-72")).toBeNull();

    const beras = within(canvas.getByTestId("pick-line-74"));
    await waitFor(() => expect(beras.getByTestId("pick-shelf-74-41")).toHaveTextContent(/^A-01-1.* 4$/));
    await expect(beras.getByTestId("pick-shelf-74-42-count")).toHaveTextContent(/^6$/);

    await waitFor(() => expect(canvas.getByTestId("pick-order-awb-601")).toHaveTextContent("To Gudang Cabang · Toko Melati"));
    await expect(canvas.getByTestId("pick-order-left-out-602")).toHaveTextContent("Not picked here");
    await expect(canvas.getByTestId("pick-order-fulfilled-602")).toHaveTextContent("Processed");
    await expect(canvas.queryByTestId("pick-order-check-602")).toBeNull();
    await expect(canvas.queryByText(/Rp\s/)).toBeNull();
  },
};

export const Mobile: Story = {
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await fitsTheScreen(canvasElement);
  },
};
