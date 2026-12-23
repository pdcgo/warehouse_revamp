import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { userEvent } from "../../../lib/userEventStory";
import { SUPPLIER_REPORT_META, loaded } from "./kit";

// SUPPLIER REPORT — a ranked row — where it opens (manage-and-discover-are-two-pages), its hover
// (a-table-row-lights-up), and the growing pager (every-list-pages-with-the-growing-pager). The page's stories are
// grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen); what they share
// is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Suppliers/Supplier Report/Rows",
  ...SUPPLIER_REPORT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Our own supplier opens where we manage it — and another team's on Discover (manage-and-discover-are-two-pages).
export const OurSupplierOpensItsManageDetail: Story = {
  name: "Ours opens manage",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-report-row-31"));
    await expect(await canvas.findByTestId("at-own-supplier")).toBeInTheDocument();
  },
};

export const AnotherTeamsSupplierOpensOnDiscover: Story = {
  name: "Another team's opens Discover",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-report-row-34"));
    await expect(await canvas.findByTestId("at-discover-supplier")).toBeInTheDocument();
  },
};

// A deleted supplier opens nothing — neither detail page shows a deleted one.
export const ADeletedSupplierOpensNothing: Story = {
  name: "Deleted opens nothing",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("supplier-report-row-38"));
    await expect(canvas.queryByTestId("at-own-supplier")).toBeNull();
    await expect(canvas.getByTestId("supplier-report-table")).toBeVisible();
  },
};

// NO ROW LIGHTS UP under the pointer (a-table-row-lights-up, reversed — the owner: *"i change my mind, no hover"*):
// the pointed row's cells keep the ground they rest on, the band or the surface. Driven by `data-hover`, which
// Chakra's `_hover` honours — a synthetic pointer sets no CSS `:hover`.
export const ARankedRowDoesNotLightUp: Story = {
  name: "Row does not light up",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const row = within(canvas.getByTestId("supplier-report-table")).getAllByRole("row")[1]!;
    const cells = within(row).getAllByRole("cell");
    const resting = cells.map((cell) => getComputedStyle(cell).backgroundColor);
    row.setAttribute("data-hover", "");
    // A beat past the hover's 120ms, so a light easing in would have landed.
    await new Promise((r) => setTimeout(r, 300));
    await expect(cells.map((cell) => getComputedStyle(cell).backgroundColor)).toEqual(resting);
  },
};

// The ranking pages with the growing pager.
export const TheRankingPagesWithTheGrowingPager: Story = {
  name: "Growing pager",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("supplier-report-pager")).toBeVisible();
    await expect(canvas.getByTestId("supplier-report-pager-page-1")).toBeVisible();
  },
};
