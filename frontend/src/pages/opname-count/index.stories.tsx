import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { OPNAME_COUNT_META, loaded } from "./stories/kit";

// COUNTING — at the shelf, on a phone (opname.md §How Staff Work On Session), as it opens: the racks to pick from. Default
// and Mobile sit FIRST, straight under Count. The same title also holds the folders below. Its rules are grouped by the
// part of the screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   CountRow  one product's card — blind, revealed, the one recount, the reasons, locked once counted
//   Found     Add Product — only what this warehouse holds or has held
//   Rack      a rack's page — with products, on a phone, empty, finished
//   Racks     the racks — a rack opened and left, a code searched, a closed count

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Count",
  ...OPNAME_COUNT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await tabTitleIs("Count #15 · PDC Warehouse");

    await expect(canvas.getByTestId("opname-count-racks-table")).toBeVisible();
    await expect(canvas.getByTestId("opname-count-session-progress")).toHaveTextContent("3 / 6 rows");
    await expect(canvas.getByTestId("opname-count-rack-progress-41")).toHaveTextContent("1 / 3 products");
    await expect(canvas.getByTestId("opname-count-rack-progress-42")).toHaveTextContent("2 / 3 products");
    // A rack's name stands under its code.
    await waitFor(() => expect(canvas.getByTestId("opname-count-rack-name-41")).toHaveTextContent("Aisle A bawah"));
    // An `all` count lists the empty rack too (an-all-count-visits-every-rack).
    await expect(canvas.getByTestId("opname-count-rack-progress-43")).toHaveTextContent("Empty in the system");
    // Each rack says its state at a glance.
    await expect(canvas.getByTestId("opname-count-rack-state-41")).toHaveTextContent("In progress");
    await expect(canvas.getByTestId("opname-count-rack-state-43")).toHaveTextContent("Empty");
  },
};

// A PHONE (every-page-has-a-mobile-story) — one tile a row, and nothing runs past the screen's edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("opname-count-racks-table")).toBeNull();
    const first = canvas.getByTestId("opname-count-rack-41").getBoundingClientRect();
    await expect(canvas.getByTestId("opname-count-rack-42").getBoundingClientRect().top).toBeGreaterThan(first.bottom);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
