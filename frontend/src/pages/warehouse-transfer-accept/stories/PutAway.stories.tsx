import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { ACCEPT_META, A_01_1, BERAS, B_02_1, TEH, count, countWhole, expectAccept, lineOf, loaded, place } from "./kit";

const meta = {
  title: "Pages/Warehouse/Inventories/Transfers/Accept/PutAway",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A good unit with no rack holds the accept — there is no unplaced pile — and the line by Terima names it.
export const EveryGoodUnitNeedsARack: Story = {
  name: "Every good unit needs a rack",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await countWhole(canvasElement, TEH.productId, B_02_1);
    await count(canvasElement, BERAS.productId, "3");
    const line = await lineOf(canvasElement, BERAS.productId);

    await expect(line.getByTestId(`accept-unbalanced-${BERAS.productId}`)).toBeInTheDocument();
    await expect(canvas.getByTestId(`accept-ready-line-missing-line-${BERAS.productId}`)).toHaveTextContent(
      "placement · Beras Pandan Wangi 5kg",
    );
    await expectAccept(canvasElement, false);

    await place(canvasElement, BERAS.productId, 0, A_01_1);
    await expectAccept(canvasElement, true);
  },
};
