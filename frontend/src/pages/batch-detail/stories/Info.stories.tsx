import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { batchAsCreatedForStory } from "../../../../.storybook/batchStub";
import { userEvent } from "../../../lib/userEventStory";
import { At9101, BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — where it came from, the pill under the title: a return and its order, a restock, a created batch — each a
// way there; and Info Batch, which does not say it again.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Info",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A RETURN — there is no restock to open, and the pill names the order whose return it is (a-returns-batch-opens-its-order).
// It never expires, and Info says so in the lists' own badge.
export const AReturn: Story = {
  name: "A return",
  render: () => <At9101 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("batch-detail-order")).toBeNull();
    await expect(canvas.getByTestId("batch-detail-return")).toHaveTextContent(/^Return · order #106$/);
    await expect(canvas.getByTestId("batch-detail-return")).toHaveAttribute("data-kind", "return");
    const info = canvas.getByTestId("batch-info-panel");
    await expect(info).not.toHaveTextContent(/Return|#106/);
    await expect(within(info).getByTestId("batch-detail-expiry-mark")).toHaveTextContent(/^No expiry$/);
    await expect(canvas.queryByTestId("not-implemented-returnLink")).toBeNull();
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

// A BATCH THE SELLING OWNER CREATED (the-selling-owner-creates-a-batch, point 5 part 3) — the pill reads *Buat Batch #N ›*
// over the teal, from the batch's origin (BATCH_ORIGIN_CREATE_BATCH — the stub's batchAsCreatedForStory: 5031, its record
// restock 503), and opens that record as a restock's does.
export const ACreatedBatch: Story = {
  name: "A created batch",
  beforeEach: () => {
    batchAsCreatedForStory(5031n, 503n);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const pill = canvas.getByTestId("batch-detail-order");
    await expect(pill).toHaveTextContent(/^Create Batch #503$/);
    await expect(pill).toHaveAttribute("data-kind", "create");
    await userEvent.click(pill);
    await canvas.findByTestId("at-restock-detail");
  },
};
