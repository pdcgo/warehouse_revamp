import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { withFoundFromLostOrder } from "../../../.storybook/foundRequestStub";
import { FOUND_META, loaded, openDetail, row, rowIds } from "./stories/kit";

// FOUND STOCK — the approval list, as it opens: Default and Mobile sit FIRST, straight under Found Stock. The same title
// also holds the folders below. Its rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Access     staff read and withdraw their own, a monitor decides nothing, a selling role reads nothing
//   Approve    Setujui — what it posts, one's own report, a counted product, a lost order's parcel
//   Detail     the Rincian: the note, what it posts line by line, who decided
//   History    the tabs — approved, rejected and why, settled by a count
//   Phone      the pills, a held card's acts, the drawers
//   Reject     Tolak and Tarik — a reason, always
//   Rows       a row's cells, its button and its ⋯, why there is no button
//   States     nothing waiting
//   Summary    what waits, by where it came from

const meta = {
  title: "Pages/Warehouse/Inventories/Found Stock",
  ...FOUND_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// ONE REQUEST A ROW (the-found-list-is-a-table) — two lines a cell, Setujui at its end, everything else behind the row. #304,
// a lost order's parcel, stands with the three plain ones, so all that may stand under a status is on one screen.
export const Default: Story = {
  beforeEach: withFoundFromLostOrder,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Newest report first.
    await expect(rowIds(canvas)).toEqual(["304", "302", "301", "303"]);
    await expect(canvas.getByTestId("found-request-order-304")).toHaveTextContent("Order #106");
    await expect(canvas.getByTestId("found-request-block-302")).toHaveTextContent("Your report");
    await expect(canvas.getByTestId("found-request-block-303")).toHaveTextContent("Count #15");
    await expect(canvas.getByTestId("found-request-approve-301")).toBeEnabled();

    // A ROW IS A ROW — a product's two lines, never the twelve of the card it replaced.
    await expect(canvas.getByTestId("found-request-301").getBoundingClientRect().height).toBeLessThan(110);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE (every-page-has-a-mobile-story) — each request a card, its Rincian a drawer whose lines are blocks too; nothing
// runs past the screen's edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  beforeEach: withFoundFromLostOrder,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(row(canvas, "301").getByTestId("found-request-rack-301-count")).toHaveTextContent(/^4$/);
    await expect(row(canvas, "301").getByTestId("found-request-rack-301")).toHaveTextContent("B-02-1");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);

    const detail = await openDetail(canvas, "301");
    await expect(detail.getByTestId("found-detail-line-0")).toHaveTextContent("2 × Rp 62.000");
    await expect(detail.queryByRole("table")).toBeNull();
    await expect(within(document.body).getByTestId("found-detail").scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
