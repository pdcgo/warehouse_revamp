import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { rackHoldsForStory, rackRow, rackService } from "../../../../.storybook/rackStub";
import { RACKS_META, typeInto } from "./kit";

// RACKS — the figures over the list — every page's, and narrowed by a search.
// Grouped by the part of the screen (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Racks/List/Figures",
  ...RACKS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// PAST ONE PAGE (the-rack-list-leads-with-its-figures) — 19 more racks, 22 in all, 20 a page, and the last, Z-99-1, holds
// 7 pcs on page 2. Every figure is the WHOLE list's (RackStat, summed on the server): Rak 22, Terisi 3 (A-01-1, A-01-2 and
// Z-99-1), Kosong 19, Stok di rak 41 pcs — where the first page alone would read 2 · 18 · 34 pcs. Nothing is marked: the
// three were the page's, marked `pageTotals`, until the read that sums every rack.
export const FiguresOverEveryPage: Story = {
  name: "Figures over every page",
  beforeEach: async () => {
    for (let i = 1; i <= 18; i++) {
      await rackService.rackCreate!(
        { teamId: 11n, code: `C-${String(i).padStart(2, "0")}-1`, name: "", description: "" } as never,
        {} as never,
      );
    }
    await rackService.rackCreate!({ teamId: 11n, code: "Z-99-1", name: "", description: "" } as never, {} as never);
    rackHoldsForStory(rackRow(11n, "Z-99-1")!.id, 71n, 7n);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1", {}, { timeout: 4000 });

    await waitFor(() => expect(canvas.getByTestId("racks-stat-racks")).toHaveTextContent("22"));
    await waitFor(() => expect(canvas.getByTestId("racks-stat-filled")).toHaveTextContent("3"));
    await expect(canvas.getByTestId("racks-stat-empty")).toHaveTextContent("19");
    await expect(canvas.getByTestId("racks-stat-stock")).toHaveTextContent("41 pcs");
    // Z-99-1 is not on this page — its pieces are in the figures all the same.
    await expect(canvas.queryByTestId("rack-row-Z-99-1")).toBeNull();
    await expect(canvas.queryByTestId("not-implemented-summary")).toBeNull();
    await expect(canvasElement.querySelector('[data-testid^="not-implemented-"]')).toBeNull();
  },
};

// A SEARCH NARROWS THE FIGURES TOO (the-rack-list-leads-with-its-figures) — they describe the list as it is shown: "a-01"
// keeps A-01-1 (25) and A-01-2 (9), both holding stock, none empty.
export const TheSearchNarrowsTheFigures: Story = {
  name: "Search narrows the figures",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("rack-row-A-01-1", {}, { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId("racks-stat-empty")).toHaveTextContent("1"));

    await typeInto(canvas.getByTestId("rack-search"), "a-01");

    await waitFor(() => expect(canvas.getByTestId("racks-stat-racks")).toHaveTextContent("2"));
    await waitFor(() => expect(canvas.getByTestId("racks-stat-empty")).toHaveTextContent("0"));
    await expect(canvas.getByTestId("racks-stat-filled")).toHaveTextContent("2");
    await expect(canvas.getByTestId("racks-stat-stock")).toHaveTextContent("34 pcs");
  },
};
