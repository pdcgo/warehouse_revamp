import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { OPNAME_LIST_META, loaded } from "./stories/kit";

// STOCK COUNTS — the list (docs/business/inventory/opname.md, accepted 2026-11-02), as it opens: Default and Mobile sit
// FIRST, straight under List. The same title also holds the folders below. Its rules are grouped by the part of the screen
// they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Access     staff come here to count, and nothing else
//   Active     the count under way — watch it, count it; New Count waits for it
//   History    the statuses, a row opens its count, an old date, nothing yet
//   NewCount   what to count: every rack, one team, one product, one rack

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List",
  ...OPNAME_LIST_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // The active count stands above the history, with its progress.
    const active = canvas.getByTestId("opname-active-session");
    await expect(active).toHaveTextContent("Count #15");
    await expect(canvas.getByTestId("opname-active-progress")).toHaveTextContent("3 / 6 rows");
    await expect(canvas.getByTestId("opname-active-progress")).toHaveTextContent("50%");
    // The history, newest first: what each count covered, how far it got, what differed.
    const rows = canvas.getAllByTestId(/^opname-session-row-\d+$/).map((row) => row.dataset.testid);
    await expect(rows).toEqual([15, 13, 12, 9].map((id) => `opname-session-row-${id}`));
    await expect(canvas.getByTestId("opname-session-progress-15")).toHaveTextContent("3 / 6 rows");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE (every-page-has-a-mobile-story) — each count a block, the statuses pills, New Count its icon, and nothing runs
// past the screen's edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("opname-sessions-blocks")).toBeInTheDocument();
    await expect(canvas.queryByTestId("opname-sessions-table")).toBeNull();
    await expect(canvas.getByTestId("opname-new-session")).not.toHaveTextContent("New Count");
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
