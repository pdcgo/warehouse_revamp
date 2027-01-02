import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { SELLING_BATCH_DETAIL_META, WithoutItsProduct, loaded } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Detail/States",
  ...SELLING_BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** WHAT IT CANNOT DO YET — how the batch and its Riwayat are read, and the worth of Rusak, Hilang and Terpakai. */
export const TheMarks: Story = {
  name: "What it cannot do yet",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("not-implemented-summary")).toBeVisible();
    await expect(canvas.getByTestId("not-implemented-batchRead")).toHaveTextContent("1");
    // One part, on each of the three cards that show units only.
    await expect(canvas.getAllByTestId("not-implemented-figureValues")).toHaveLength(3);
    await expect(within(canvas.getByTestId("selling-batch-detail-used-card")).getByTestId("not-implemented-figureValues")).toHaveTextContent("2");
    await expect(canvas.queryByTestId("selling-batch-detail-used-amount")).toBeNull();
    await expect(within(canvas.getByTestId("selling-batch-history-panel")).getByTestId("not-implemented-historyRead")).toHaveTextContent("3");
  },
};

/** AN ADDRESS WITHOUT ITS PRODUCT names no batch the page can read — it says so, with the way back. */
export const WithoutItsProductItIsNotFound: Story = {
  name: "No product in the address",
  render: () => <WithoutItsProduct />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("selling-batch-detail-missing", {}, { timeout: 5000 })).toHaveTextContent(
      "This batch was not found.",
    );
    await expect(canvas.getByTestId("selling-batch-detail-back")).toBeVisible();
  },
};
