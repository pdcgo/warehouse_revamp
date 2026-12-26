import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { At5032, BATCH_DETAIL_META, loaded } from "./kit";

// BATCH DETAIL — Penempatan: the racks the batch was put on, named, each with its last count as a badge.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/Detail/Placement",
  ...BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// PENEMPATAN (placement-is-one-word-its-meaning-a-line, a-placement-names-its-rack) — one word for a title and what it
// means as the line under it; each rack a pill (the-batch-pages-racks-are-pills), its code bold and its name beside it,
// found by either; the search the section's width.
export const ThePlacement: Story = {
  name: "Placement",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const panel = canvas.getByTestId("batch-placements-panel");

    await expect(within(panel).getByRole("heading", { name: "Placement" })).toBeInTheDocument();
    await expect(canvas.getByTestId("batch-placements-panel-description")).toHaveTextContent(
      "The racks this batch was put on when it was accepted.",
    );
    await expect(canvas.getByTestId("section-nav-placements")).toHaveTextContent("Placement");

    await waitFor(() => expect(canvas.getByTestId("batch-detail-shelf-rack-41-name")).toHaveTextContent("Aisle A bawah"));
    const pill = canvas.getByTestId("batch-detail-shelf-rack-41");
    await expect(pill).toHaveAttribute("data-rack-code", "A-01-1");
    await expect(pill.querySelector("svg.lucide-grid3x3, svg.lucide-grid-3x3")).not.toBeNull();
    await expect(getComputedStyle(pill.querySelector("span") as HTMLElement).fontWeight).toBe("700");
    // The name BESIDE the code, on the pill's one line.
    const name = canvas.getByTestId("batch-detail-shelf-rack-41-name").getBoundingClientRect();
    await expect(Math.abs(name.top - (pill.querySelector("span") as HTMLElement).getBoundingClientRect().top)).toBeLessThan(4);

    // A LINE OF A LIST (a-placement-is-a-line-of-a-list) — no table: the rack, its last count, its units at the right.
    await expect(panel.querySelector("table")).toBeNull();
    const line = canvas.getByTestId("batch-detail-shelf-41");
    await expect(line).toHaveTextContent(/A-01-1.*Last opname.*5 pcs$/);
    await expect(canvas.getByTestId("batch-detail-shelf-opname-41").getBoundingClientRect().left).toBeGreaterThan(pill.getBoundingClientRect().right);

    // THE LAST COUNT IS A BADGE (last-count-is-a-badge) — A-01-1 counted 3 days ago (success), B-02-1 30 days ago, past the
    // two weeks (warning); the colour is the state, the date its words, the whole date its hover.
    const fresh = canvas.getByTestId("batch-detail-shelf-opname-41");
    await expect(fresh).toHaveAttribute("data-state", "fresh");
    await expect(fresh).toHaveTextContent(/^\d{1,2} \w{3}$/);
    await expect(fresh).toHaveAttribute("title");
    await expect(canvas.getByTestId("batch-detail-shelf-opname-43")).toHaveAttribute("data-state", "overdue");

    // The search spans the section — at a field's own height, never stretched down — and finds a rack by its name too.
    const search = canvas.getByTestId("batch-detail-rack-search");
    await expect(search.getBoundingClientRect().width).toBeGreaterThan(panel.getBoundingClientRect().width * 0.8);
    // The group around the input is what a column's flex stretched — it is the one measured.
    await expect(search.parentElement!.getBoundingClientRect().height).toBeLessThan(48);
    await userEvent.type(search, "aisle b", { delay: 20 });
    await waitFor(() => expect(canvas.queryByTestId("batch-detail-shelf-41")).toBeNull());
    await expect(canvas.getByTestId("batch-detail-shelf-43")).toBeInTheDocument();
  },
};

// A RACK NEVER COUNTED (last-count-is-a-badge) — 5032, Teh on A-01-2: *Never* in grey, one word where a sentence was.
export const NeverCounted: Story = {
  name: "Never counted",
  render: () => <At5032 />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const badge = await canvas.findByTestId("batch-detail-shelf-opname-42", {}, { timeout: 4000 });

    await expect(badge).toHaveAttribute("data-state", "never");
    await expect(badge).toHaveTextContent(/^Never$/);
  },
};
