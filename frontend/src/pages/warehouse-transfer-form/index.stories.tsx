import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { FORM_META, opened } from "./stories/kit";

// NEW TRANSFER — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST. The same title also
// holds the folders below, so Storybook draws the form as a folder with these two stories leading it. Its rules are
// grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Lines    the products — from A's shelves, never more than A holds
//   Cost     the trip's cost and the account that pays it
//   Create   the whole step, to the new transfer's page

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Form",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** The empty form, as the selling team's owner. */
export const Default: Story = {};

// A PHONE (every-page-has-a-mobile-story) — the fields stack, nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await fitsTheScreen(canvasElement);
  },
};
