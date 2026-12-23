import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { At9101, BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — Info Batch's *Dari*: a return and its order, a restock — each a way there.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Info",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A RETURN — its origin says so, there is no restock to open, and Info's *Dari* names the order whose return it is
// (a-returns-batch-opens-its-order) — nothing marked unbuilt any more.
export const AReturn: Story = {
  name: "A return",
  render: () => <At9101 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batch-detail-origin")).toHaveTextContent("Return");
    await expect(canvas.queryByTestId("batch-detail-order")).toBeNull();
    await expect(canvas.getByTestId("batch-detail-return")).toHaveTextContent(/^Return · order #106$/);
    await expect(canvas.queryByTestId("not-implemented-returnLink")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.queryByTestId("batch-detail-expiring")).toBeNull();
  },
};

// A RETURN'S BATCH OPENS ITS ORDER — *Return · order #106* opens /warehouse-orders/106/detail, the order's warehouse page where
// the return was accepted, carrying this batch's page so Back returns here.
export const OpensItsReturnsOrder: Story = {
  name: "Opens its return's order",
  render: () => <At9101 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batch-detail-return"));

    const at = await canvas.findByTestId("at-warehouse-order");
    await expect(at).toHaveAttribute("data-order-id", "106");
    await expect(at).toHaveAttribute("data-from", "/inventories/batches/9101");
  },
};

// The restock it came from opens.
export const OpensItsRestock: Story = {
  name: "Opens its restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("batch-detail-order"));
    await canvas.findByTestId("at-restock-detail");
  },
};
