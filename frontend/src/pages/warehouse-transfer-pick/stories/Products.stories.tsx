import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { PICK_META, loaded } from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Pick List/Products",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The grouped view is PER TRANSFER — each one's products under its number, where it goes and whose goods. */
export const PerTransfer: Story = {
  name: "Per transfer",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-view-awb")).toHaveTextContent("Per Transfer");
    await userEvent.click(canvas.getByTestId("pick-view-awb"));
    const group = await canvas.findByTestId("pick-awb-601");
    await expect(group).toHaveTextContent("Transfer #601");
    await waitFor(() => expect(group).toHaveTextContent("To Gudang Cabang · Toko Melati"));
    await expect(group.querySelectorAll('[data-testid^="pick-awb-line-601-"][data-total]')).toHaveLength(2);
    await expect(canvas.getByTestId("pick-awb-609")).toBeInTheDocument();
    await expect(canvas.queryByTestId("pick-awb-602")).toBeNull();
  },
};
