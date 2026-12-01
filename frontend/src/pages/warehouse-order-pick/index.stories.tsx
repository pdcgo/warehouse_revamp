import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { PICK_META, loaded } from "./stories/kit";

// THE PICK PAGE — one page for any number of orders (the-pick-page-takes-any-number-of-orders): Default and Mobile sit
// FIRST, straight under it. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Entry      the ways in — the list's Daftar Ambil, a row's Buka Daftar Ambil — and Back
//   Orders     id, AWB and the count over its state; a box once fulfilled; the button under the list marks them picked
//   Products   a card per product or one per order under its AWB; the count over its state; a pill per rack; the picture
//   Scan       a scanner heard without a field; by hand − + Penuhi; Menunggu · Sebagian · Diambil; the progress
//   Summary    total, picked, remaining, unplaced; the details beside, titled; nothing to pick; another building's order

const meta = {
  title: "Pages/Warehouse Order/Pick",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * 101, 103 AND 104 IN ONE WALK — the title alone, the progress over the summary with no card and no button, a card per
 * product with its count over its state, and beside them the details and the orders. No notes, tags, shipping or order
 * facts.
 */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("pick-order-title")).toHaveTextContent("Pick List");
    await expect(canvas.queryByTestId("pick-order-count")).toBeNull();
    await expect(canvas.getByTestId("pick-progress-value")).toHaveTextContent("0 / 6 items");
    await expect(within(canvas.getByTestId("pick-progress")).queryByRole("button")).toBeNull();
    await expect(canvas.getByTestId("pick-summary-total")).toHaveTextContent("6");

    await waitFor(() => expect(canvas.getByTestId("pick-shelf-301-41")).toHaveTextContent("A-01-1"));
    await expect(canvas.getByTestId("pick-scan-line-301")).toHaveTextContent("0 / 4");
    await expect(canvas.getByTestId("pick-line-state-301")).toHaveTextContent("Waiting");
    await expect(canvas.getByTestId("pick-details-orders")).toHaveTextContent("3");
    for (const id of ["101", "103", "104"]) {
      await expect(canvas.getByTestId(`pick-order-row-${id}`)).toBeInTheDocument();
    }

    // No field to scan into — the scanner is heard without one.
    await expect(canvas.queryByTestId("pick-scan-input")).toBeNull();
    for (const gone of ["pick-order-notes", "pick-order-tags", "pick-order-shipping", "pick-order-detail"]) {
      await expect(canvas.queryByTestId(gone)).toBeNull();
    }
    await expect(canvas.getByTestId("pick-order-page")).not.toHaveTextContent("Rp");
  },
};

/**
 * A PHONE (every-page-has-a-mobile-story) — one column: the progress, the summary, the cards, then the details and the
 * orders; the title sticks at the very top with the progress under it; nothing runs past the screen's edge.
 */
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const cards = canvas.getByTestId("pick-products").getBoundingClientRect();
    const orders = canvas.getByTestId("pick-orders-panel").getBoundingClientRect();
    await expect(orders.top).toBeGreaterThan(cards.bottom - 1);

    // ON A PHONE A RACK PILL IS ITS CODE ALONE — the name stays its title (owner: *"di rack tidak pakai nama saat di mobile
    // baik di rack dan detail"*).
    const pill = canvas.getByTestId("pick-shelf-301-41");
    await waitFor(() => expect(pill).toHaveAttribute("title", "Aisle A bawah"));
    await expect(pill).toHaveTextContent("A-01-1");
    await expect(pill).not.toHaveTextContent("Aisle A bawah");

    window.scrollTo(0, 900);
    const bar = canvas.getByTestId("pick-order-name-bar");
    await waitFor(() => expect(bar).toHaveAttribute("data-shown", "true"));
    await expect(Math.round(bar.getBoundingClientRect().top)).toBe(0);
    await expect(within(bar).getByText("0 / 6 items")).toBeInTheDocument();
    window.scrollTo(0, 0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
