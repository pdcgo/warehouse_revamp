import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { OPNAME_DETAIL_META, loaded } from "./stories/kit";

// STOCK COUNT DETAIL — the admin's watch page (opname.md §How Staff Work On Session), as it opens: Default and Mobile sit
// FIRST, straight under Detail. The same title also holds the folders below. Its rules are grouped by the part of the
// screen they are about, one file each in ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Access    staff are not given the book
//   Acts      Finalize once every row is counted, Cancel Count, a closed count has none
//   Filter    one rack, one status, nothing matches
//   Header    back to where it was opened, the title that sticks, who finalized
//   Rows      a row opens its product, a recount asked for, a phone's card

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await tabTitleIs("#15 · PDC Warehouse");

    await expect(canvas.getByTestId("opname-summary-counted")).toHaveTextContent("3 / 6");
    await expect(canvas.getByTestId("opname-summary-differences")).toHaveTextContent("2");
    // The admin sees the book, the count, the difference — and every reason staff wrote.
    await expect(canvas.getByTestId("opname-row-book-1501")).toHaveTextContent("5");
    await expect(canvas.getByTestId("opname-row-difference-1501")).toHaveTextContent("−2");
    const drafts = canvas.getByTestId("opname-row-drafts-1501");
    await expect(drafts).toHaveTextContent("Karung sobek, dibuang");
    await expect(drafts).toHaveTextContent("Tidak ketemu, sudah cek bawah rak");
    // A revealed row whose reasons are not written yet says so.
    await expect(canvas.getByTestId("opname-row-drafts-1505")).toHaveTextContent("Reason not written yet");
    // A row at 0 is counted like any other.
    await expect(canvas.getByTestId("opname-row-book-1506")).toHaveTextContent("0");
    // Finalize waits for every row.
    await expect(canvas.getByTestId("opname-detail-finalize")).toBeDisabled();
    await expect(canvas.getByTestId("opname-detail-finalize-wait")).toHaveTextContent("3 rows are not counted");
  },
};

// A PHONE (every-page-has-a-mobile-story) — each row a block, its three figures side by side; the next step is the big
// button at the foot and the rest are behind ⋯ (a-phone-pages-main-act-is-the-big-button-at-the-foot); nothing runs past
// the screen's edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("opname-detail-blocks")).toBeInTheDocument();
    await expect(canvas.queryByTestId("opname-detail-table")).toBeNull();
    const foot = within(canvas.getByTestId("opname-detail-foot"));
    await expect(foot.getByTestId("opname-detail-count")).toBeVisible();
    await expect(foot.getByTestId("opname-detail-menu")).toBeVisible();
    await expect(canvas.queryByTestId("opname-detail-cancel")).toBeNull();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
