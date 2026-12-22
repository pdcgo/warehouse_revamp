import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { PHONE } from "../../features/restockResolution/storyKit";
import { FORM_META, opened } from "./stories/kit";

// RESHIPPING FORM — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST. The same title also
// holds the folders below, so Storybook draws the form as a folder with these two stories leading it. Its rules are
// grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   Lines   the lines — one off, one on
//   Record  the whole step, from the restock's Catat Resolusi and back
//   States  the form as each restock and each team opens it

const meta = {
  title: "Pages/Selling/Inventories/Restock/Reshipping Form",
  ...FORM_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 503's reshipping, as the selling team's owner. */
export const Default: Story = {};

// A PHONE (every-page-has-a-mobile-story) — the fields stack, nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    await opened(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
  },
};
