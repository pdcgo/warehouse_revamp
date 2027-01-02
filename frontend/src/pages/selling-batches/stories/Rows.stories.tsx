import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { emptyBatchForStory } from "../../../../.storybook/batchPriceStub";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_BATCHES_META, loaded } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/List/Rows",
  ...SELLING_BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** THE SOURCE OPENS ITS RESTOCK (a-batch-opens-where-it-came-from) — never the row's own way. */
export const TheSourceOpensItsRestock: Story = {
  name: "The source opens its restock",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-source-7002"));
    await canvas.findByTestId("at-restock-detail");
    await expect(canvas.queryByTestId("at-batch")).toBeNull();
  },
};

/** A ROW OPENS ITS BATCH'S PAGE — read through its product, so the address carries `?product=` — with this list as its Back. */
export const ARowOpensItsBatch: Story = {
  name: "A row opens its batch",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("selling-batches-number-7003"));
    const at = await canvas.findByTestId("at-batch");
    await expect(at).toHaveAttribute("data-batch-id", "7003");
    await expect(at).toHaveAttribute("data-search", "?product=700");
    await expect(at.getAttribute("data-from")).toContain("/products/batches");
  },
};

/**
 * A BATCH WITH NOTHING LEFT KEEPS ITS ROW, marked Depleted in red (habis-is-red-and-tersedia-green) — 7003's last
 * units went; the batch beside it still reads Available. Acceptance: docs/acceptances/inventory/batch.md given 27.
 */
export const ADepletedBatchKeepsItsRow: Story = {
  name: "Nothing left is depleted",
  beforeEach: () => emptyBatchForStory(7003n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("selling-batches-depleted-7003")).toHaveTextContent("Depleted");
    await expect(canvas.queryByTestId("selling-batches-available-7003")).toBeNull();
    await expect(canvas.getByTestId("selling-batches-available-7002")).toHaveTextContent("Available");
  },
};

/**
 * WHAT IS READY OF WHAT ARRIVED (a-batch-row-reads-ready-of-arrived) — *25 / 40*, the ready in bold and the rest quiet; what those
 * units are worth, over what the whole arrival was worth under it.
 */
export const ReadyOfWhatArrived: Story = {
  name: "Ready of what arrived",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const ready = canvas.getByTestId("selling-batches-ready-7002");
    const arrived = canvas.getByTestId("selling-batches-arrived-7002");
    await expect(ready.parentElement).toHaveTextContent("25 / 40");
    await expect(Number(getComputedStyle(ready).fontWeight)).toBeGreaterThan(Number(getComputedStyle(arrived).fontWeight));

    await expect(canvas.getByTestId("selling-batches-ready-value-7002")).toHaveTextContent("Rp 1.180.000");
    const whole = canvas.getByTestId("selling-batches-arrived-value-7002");
    await expect(whole).toHaveTextContent("/ Rp 1.888.000");
    await expect(whole.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      canvas.getByTestId("selling-batches-ready-value-7002").getBoundingClientRect().bottom - 1,
    );
  },
};
