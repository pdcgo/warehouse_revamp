import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { BATCHES_META, loaded } from "./stories/kit";

// BATCH LIST — the screen as it opens: Default and Mobile sit FIRST, straight under List. The same title also holds the
// folders below. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Expiry report  Kedaluwarsa ≤ 30 hari is the report — each row names its product's racks
//   Filters        the search filling the strip and Reset at its end, the search, expiring soon, whose goods, nothing matches
//   Header         what a batch is — the ? beside the title
//   Rows           the SKU copies, the expiry, where it came from as a way there, a row opens its page
//   States         no batches yet, a selling team

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * THE SCREEN RULES (the-batches-follow-the-screen-rules) — the title and a line on what a batch is, the card strip
 * over the whole set, the filter strip, a row per batch: its own number with the restock it came from under it, the
 * product, whose it is, when it arrived, what is left, its cost and value, its expiry (amber within 30 days).
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("batches-subtitle")).toHaveTextContent("one price");
    await expect(canvas.getByTestId("batches-stat-count")).toHaveTextContent("6");
    await expect(canvas.getByTestId("batches-stat-expiring")).toHaveTextContent("3");

    // Its own number, the restock under it — two batches of one restock no longer read alike; no resi
    // (a-batch-opens-where-it-came-from).
    await expect(canvas.getByTestId("batches-row-5031")).toHaveTextContent("#5031");
    await expect(canvas.getByTestId("batches-source-5031")).toHaveTextContent(/^Restock #503$/);
    await expect(canvas.getByTestId("batches-row-5031")).not.toHaveTextContent("SCP5544332211");
    await expect(canvas.getByTestId("batches-row-5032")).toHaveTextContent("#5032");
    await expect(canvas.getByTestId("batches-row-9101")).toHaveTextContent("Return");

    await expect(canvas.getByTestId("batches-depleted-5071")).toHaveTextContent("Depleted");
    await waitFor(() => expect(canvas.getByTestId("batches-row-5031")).toHaveTextContent("Toko Melati"));
    // Whose goods: always a selling team, so the small avatar and the name, no type badge
    // (a-team-of-a-known-type-shows-no-badge).
    await expect(canvas.getByTestId("batches-team-5031")).toHaveTextContent("Toko Melati");
    await expect(canvas.getByTestId("batches-team-5031")).not.toHaveTextContent("Selling");
    await expect(canvas.getByTestId("batches-pager")).toBeVisible();
  },
};

// A PHONE (every-page-has-a-mobile-story) — each batch is a short block (a-phone-reads-each-line-as-a-block,
// a-phone-batch-block-is-short): its number, its badge and date, whose it is, *Siap 7 · Rp 463.169*, where it came from
// and when it expires — no product name, no SKU, no racks, no price × count; the filters are in a sheet; nothing runs
// past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    const block = canvas.getByTestId("batches-row-5031");
    await expect(block).toHaveTextContent("Ready 7 · Rp 463.169");
    await expect(canvas.getByTestId("batches-ready-value-5031")).toHaveTextContent("Rp 463.169");
    await expect(block).not.toHaveTextContent("Beras Pandan Wangi");
    await expect(block).not.toHaveTextContent("SKU-BERAS-5K");
    await expect(block).not.toHaveTextContent("Rp 66.167");
    await expect(within(block).queryByTestId("batches-sku-5031")).toBeNull();
    await expect(within(block).queryByTestId("batches-racks-5031")).toBeNull();
    // Whose goods, where it came from and when it expires stay.
    await waitFor(() => expect(block).toHaveTextContent("Toko Melati"));
    await expect(within(block).getByTestId("batches-source-5031")).toBeVisible();
    await expect(within(block).getByTestId("batches-expiry-5031-line")).toBeVisible();
    await expect(canvas.queryByTestId("batches-expiry-trigger")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
