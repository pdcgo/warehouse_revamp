import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { SELLING_BATCHES_META, loaded } from "./stories/kit";

// A SELLING TEAM'S BATCH LIST (the-selling-team-has-a-batch-list) — what the page leads with; its parts are in ./stories.
const meta = {
  title: "Pages/Selling/Products/Batches/List",
  ...SELLING_BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE WAREHOUSE'S BATCH LIST, FOR THE TEAM THAT OWNS THE GOODS — the title with the ?, a line on what a batch is here, the
 * card strip over the whole set, the filter strip, a row per batch: its number, where it came from, the WAREHOUSE holding it
 * (no Tim, no Rak), the product, when it arrived with its expiry, what is left, its cost and value.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("selling-batches-subtitle")).toHaveTextContent("in any warehouse");
    await expect(canvas.getByTestId("selling-batches-stat-count")).toHaveTextContent("82");
    await expect(canvas.getByTestId("selling-batches-stat-value")).toHaveTextContent("Rp 59.576.190");

    const row = canvas.getByTestId("selling-batches-row-7003");
    await expect(row).toHaveTextContent("#7003");
    await expect(canvas.getByTestId("selling-batches-source-7003")).toHaveTextContent(/^Restock #7003$/);
    await expect(row).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan");
    await expect(canvas.getByTestId("selling-batches-sku-7003")).toHaveTextContent("SL-03-ANG-001");
    await expect(row).toHaveTextContent("Rp 46.500");
    await expect(row).toHaveTextContent("Rp 1.116.000");
    await expect(canvas.getByTestId("selling-batches-available-7003")).toHaveTextContent("Available");
    await waitFor(() => expect(canvas.getByTestId("selling-batches-warehouse-7003")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("selling-batches-warehouse-7002")).toHaveTextContent("Gudang Cabang");

    // Whose goods is always this team, and the racks are the warehouse's: neither is a column.
    const headers = canvas.getAllByRole("columnheader").map((h) => h.textContent);
    await expect(headers).toContain("Warehouse");
    await expect(headers).not.toContain("Team");
    await expect(headers).not.toContain("Racks");
    await expect(canvas.getByTestId("selling-batches-pager")).toBeVisible();
  },
};

// A PHONE (a-phones-batch-card-is-held-for-its-acts) — each batch a card: its number and date, the product, its warehouse and
// the money, where it came from, how long is left and *Ready 24*; no SKU, no price × count, no ⋯; the filters in a sheet;
// nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    const block = canvas.getByTestId("selling-batches-row-7003");
    await expect(canvas.getByTestId("selling-batches-ready-value-7003")).toHaveTextContent(/^Rp 1\.116\.000$/);
    await expect(canvas.getByTestId("selling-batches-ready-7003")).toHaveTextContent(/^Ready 24$/);
    await expect(canvas.queryByTestId("selling-batches-actions-7003")).toBeNull();
    await expect(canvas.getByTestId("selling-batches-what-7003")).toHaveTextContent("Minyak Goreng Sawit 2L — Satuan");
    await waitFor(() => expect(within(block).getByTestId("selling-batches-warehouse-7003")).toHaveTextContent("Gudang Pusat"));
    await expect(within(block).queryByTestId("selling-batches-sku-7003")).toBeNull();
    await expect(block).not.toHaveTextContent("Rp 46.500");
    await expect(within(block).getByTestId("selling-batches-source-7003")).toBeVisible();
    await expect(within(block).getByTestId("selling-batches-expiry-7003-line")).toBeVisible();
    await expect(canvas.getByTestId("selling-batches-filter-open")).toBeVisible();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
