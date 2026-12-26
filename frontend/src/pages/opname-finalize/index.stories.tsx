import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { inTabTitleFrame, tabTitleIs } from "../../../.storybook/pageStory";
import { OPNAME_FINALIZE_META, loaded } from "./stories/kit";

// FINALIZE A STOCK COUNT — what it will post, before it does (docs/business/inventory/opname.md, accepted 2026-11-02), as it
// opens: Default and Mobile sit FIRST, straight under Finalize. The same title also holds the folders below. Its rules are
// grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Preview    what each product posts, and a count that matches
//   Finalize   the act: confirmed, posted, back to the count
//   Blocked    not yet, not by you, or not any more

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Finalize",
  ...OPNAME_FINALIZE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  decorators: [inTabTitleFrame],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await tabTitleIs("Finalize Count #21 · PDC Warehouse");

    await expect(canvas.getByTestId("opname-finalize-notice")).toHaveTextContent("The system picks which batches are reduced.");
    // The three ways money and stock move, then the units that only change rack.
    await expect(canvas.getByTestId("opname-finalize-owed")).toHaveTextContent("Rp 154.000");
    await expect(canvas.getByTestId("opname-finalize-claimed")).toHaveTextContent("Rp 14.000");
    await expect(canvas.getByTestId("opname-finalize-minted")).toHaveTextContent("Rp 15.000");
    await expect(canvas.getByTestId("opname-finalize-moved")).toHaveTextContent("1 unit");
    // Only the products that change — Gula matches its book and is left out.
    await expect(canvas.getByTestId("opname-finalize-products")).toHaveTextContent("3");
    await expect(canvas.queryByTestId("opname-finalize-product-73")).toBeNull();
    await expect(canvas.getByTestId("opname-finalize-submit")).toBeEnabled();
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};

// A PHONE (every-page-has-a-mobile-story) — Finalize at the screen's foot, and nothing runs past its edge.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Five figures and one leads: it stands at the left over two rows, two others beside it.
    const owed = canvas.getByTestId("opname-finalize-owed").getBoundingClientRect();
    const claimed = canvas.getByTestId("opname-finalize-claimed").getBoundingClientRect();
    const minted = canvas.getByTestId("opname-finalize-minted").getBoundingClientRect();
    await expect(claimed.left).toBeGreaterThan(owed.right);
    await expect(Math.abs(claimed.top - owed.top)).toBeLessThanOrEqual(1);
    await expect(Math.abs(minted.bottom - owed.bottom)).toBeLessThanOrEqual(1);
    // Its amount is whole, never cut to *Rp…*.
    const amount = canvas.getByTestId("opname-finalize-owed-value");
    await expect(amount.scrollWidth).toBeLessThanOrEqual(amount.clientWidth);
    await expect(amount.getBoundingClientRect().height).toBeLessThan(owed.height / 2);
    await expect(canvas.getByTestId("opname-finalize-foot")).toContainElement(canvas.getByTestId("opname-finalize-submit"));
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
