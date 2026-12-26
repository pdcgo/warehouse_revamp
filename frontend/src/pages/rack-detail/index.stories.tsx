import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { withHistoryRecords } from "../../../.storybook/historyRecords";
import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { userEvent } from "../../lib/userEventStory";
import { RACK_DETAIL_META, dayOf, loaded, stock } from "./stories/kit";

// RACK DETAIL — the screen as it opens: Default and Mobile sit FIRST, straight under RackDetail. The same title also holds
// the folders below. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Found     Report Found from the shelf — staff and the Owner, only what this warehouse has held
//   Header    back to where it was opened, the title that sticks
//   History   Riwayat — the Penempatan lens, who moved it, a former user
//   Move      Move Goods — one rack or two, everything, the refusals, a counted product
//   Sample    Record Sample — what it takes, a counted product
//   Sections  three sections on one page under a nav, and a click on it jumping there
//   Shelf     whose money it shows, a product opened, an empty rack

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/Detail",
  ...RACK_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The rack as staff read it: the code, each product's team and stock count (a-rack-shows-its-stock-count-for-now), and
// the acts; back is its icon, the acts carry theirs, the figures are the card strip, the sections are one page under a
// nav (a-rack-page-is-one-page-of-sections). With the price and the value — a warehouse reads a rack's value too
// (placement.md given 11, the 🔄 2026-11-20 line of a-warehouse-sees-ready-value-but-a-shelf-only-units).
export const Default: Story = {
  decorators: [withHistoryRecords({ rows: dayOf }), inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("rack-detail-code")).toHaveTextContent("A-01-1");
    await tabTitleIs("A-01-1 · PDC Warehouse");
    await waitFor(() => expect(stock(canvas).getByTestId("rack-stock-onhand-71")).toHaveTextContent("12"));
    await expect(stock(canvas).getByTestId("rack-stock-onhand-73")).toHaveTextContent("5");
    await expect(stock(canvas).getByTestId("rack-stock-onhand-74")).toHaveTextContent("8");
    // WHOSE IT IS, in its own column: three teams' goods on one rack.
    await waitFor(() => expect(stock(canvas).getByTestId("rack-stock-team-74")).toHaveTextContent("Toko Melati"));
    await expect(stock(canvas).getByTestId("rack-stock-team-73")).toHaveTextContent("Toko Kenanga");
    await expect(stock(canvas).getByTestId("rack-stock-team-71")).toHaveTextContent("Gudang Pusat");

    await expect(canvas.getByTestId("rack-detail-back")).toHaveTextContent("");
    await expect(canvas.getByTestId("rack-action-move").querySelector("svg")).not.toBeNull();
    await expect(canvas.getByTestId("rack-action-sample").querySelector("svg")).not.toBeNull();
    await expect(canvas.getByTestId("rack-summary")).toBeVisible();
    await expect(canvas.getByTestId("rack-summary-count")).toHaveTextContent(/^25$/);
    await expect(canvas.getByTestId("rack-summary-value")).toHaveTextContent("Rp 812.000");
    await expect(stock(canvas).getByTestId("rack-unit-cost-71")).toHaveTextContent("Rp 18.500");
    await expect(canvas.getByTestId("section-nav")).toBeVisible();
  },
};

// A PHONE (a-rack-page-leads-with-its-goods) — three tabs, Produk open; the units stand tall at the left of the strip; each
// product a card with its value, the count a badge; Move across the foot, outlined, Report Found and Record Sample behind
// the ⋯ beside it; nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "mobile1" } },
  decorators: [withHistoryRecords({ rows: dayOf })],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect([...canvasElement.querySelectorAll<HTMLElement>("[data-testid^='rack-detail-tab-']")].map((el) => el.dataset.testid)).toEqual([
      "rack-detail-tab-products",
      "rack-detail-tab-history",
      "rack-detail-tab-info",
    ]);
    await expect(canvas.getByTestId("rack-detail-panel-products")).toBeVisible();

    // The units over the two beside them, at the left.
    const at = (id: string) => canvas.getByTestId(id).getBoundingClientRect();
    await expect(at("rack-summary-stock").right).toBeLessThan(at("rack-summary-kinds").left);
    await expect(at("rack-summary-stock").height).toBeGreaterThan(at("rack-summary-kinds").height * 1.8);
    await expect(Math.abs(at("rack-summary-kinds").left - at("rack-summary-counted").left)).toBeLessThan(2);

    // One word, as the other two (the-move-reads-pindah-rak).
    const foot = within(canvas.getByTestId("rack-detail-foot"));
    await expect(foot.getByTestId("rack-action-move")).toHaveTextContent(/^Move$/);
    await userEvent.click(foot.getByTestId("rack-detail-more"));
    const more = await screen.findByTestId("rack-detail-more-sheet");
    await waitFor(() => expect(within(more).getByTestId("rack-action-report-found")).toBeVisible());
    await expect(within(more).getByTestId("rack-action-sample")).toBeVisible();
    await userEvent.keyboard("{Escape}");

    await expect(within(canvas.getByTestId("rack-detail-stock")).queryAllByRole("columnheader")).toHaveLength(0);
    await waitFor(() => expect(stock(canvas).getByTestId("rack-stock-onhand-71")).toHaveTextContent("12"));
    await expect(stock(canvas).getByTestId("rack-unit-cost-71")).toHaveTextContent("Rp 18.500 / pc");
    await expect(stock(canvas).getByTestId("rack-line-value-71")).toHaveTextContent(/^Rp 222\.000$/);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
