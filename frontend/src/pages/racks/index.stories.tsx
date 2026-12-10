import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { RACKS_META } from "./stories/kit";

// RACKS — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST, straight under RackList. The
// same title also holds the folders below; the rules are grouped by the part of the screen they are about, one file each
// in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Search   the search — narrowing the list, kept in the URL, nothing matching
//   Figures  the figures over the list — every page's, and narrowed by a search
//   Form     New Rack and its form — create, a duplicate refused, examples and counts, the empty list's hint
//   Rows     a row — it opens the rack; its Edit and Delete
//   Roles    who sets racks up — the owner and the admin are offered New Rack, Edit and Delete; staff none of them

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The list: ordered by code, each rack with how many products it holds and its stock count — 0 shown, not blanked,
// because the empty rack is the one that can be deleted. A-01-1 holds three products (25 units), A-01-2 two (9).
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("rack-row-A-01-1")).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("rack-stock-A-01-1")).toHaveTextContent("25"));
    await expect(canvas.getByTestId("rack-stock-A-01-2")).toHaveTextContent("9");
    await expect(canvas.getByTestId("rack-stock-B-02-1")).toHaveTextContent("0");
    await expect(canvas.getByTestId("rack-products-A-01-1")).toHaveTextContent("3");
    await expect(canvas.getByTestId("rack-products-A-01-2")).toHaveTextContent("2");
    await expect(canvas.getByTestId("rack-products-B-02-1")).toHaveTextContent("0");
    await expect(canvas.queryByTestId("rack-row-C-01-1")).toBeNull();

    // THE SCREEN RULES (the-racks-follow-the-screen-rules): the page names itself with a line under it, Rak Baru carries
    // its icon, and the growing pager is on screen.
    await expect(canvas.getByRole("heading", { name: "Racks" })).toBeVisible();
    await expect(canvas.getByTestId("open-create-rack").querySelector("svg")).not.toBeNull();
    await expect(canvas.getByTestId("racks-pager")).toBeVisible();

    // THE FIGURES OVER THE LIST (the-rack-list-leads-with-its-figures) — 3 racks, 2 holding stock, 1 empty, 34 pieces;
    // every rack fits the page, so nothing is marked. KOSONG (an-empty-rack-says-so) on B-02-1 alone, under its code.
    await expect(canvas.getByTestId("racks-stat-racks")).toHaveTextContent("3");
    await expect(canvas.getByTestId("racks-stat-filled")).toHaveTextContent("2");
    await expect(canvas.getByTestId("racks-stat-empty")).toHaveTextContent("1");
    await expect(canvas.getByTestId("racks-stat-stock")).toHaveTextContent("34 pcs");
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvas.getByTestId("rack-empty-B-02-1")).toHaveTextContent("Empty");
    await expect(canvas.queryByTestId("rack-empty-A-01-1")).toBeNull();
    // THE LIST COUNTS (placement.md given 8 — *racks 3 · holding stock 2 · empty 1 · 12 pcs*) — the strip and the rows
    // count racks, products and pieces; no rupiah anywhere on the list. A shelf's value is on its own page.
    await expect(canvasElement).not.toHaveTextContent("Rp");
  },
};

// A PHONE (every-page-has-a-mobile-story) — Rak Baru is its icon (a-phone-header-action-is-an-icon), each rack a block:
// its code and name, then how many products and pieces (a-phone-reads-each-line-as-a-block); nothing runs past the
// screen's edge (nothing-runs-past-a-phones-edge).
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await canvas.findByTestId("rack-row-A-01-1", {}, { timeout: 4000 });
    await waitFor(() => expect(row).toHaveTextContent("3 products · 25 pcs"));
    // Counts only, as on a desktop.
    await expect(canvasElement).not.toHaveTextContent("Rp");
    await expect(canvas.getByTestId("open-create-rack")).toHaveAccessibleName("New Rack");
    await expect(canvas.getByTestId("open-create-rack")).toHaveTextContent("");
    await expect(canvas.queryAllByRole("columnheader")).toHaveLength(0);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
