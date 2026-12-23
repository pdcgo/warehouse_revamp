import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { fitsTheScreen } from "../../features/warehouseTransfer/storyPhone";
import { DETAIL_META, opened } from "./stories/kit";

// THE TEAM'S TRANSFER PAGE — the screen as it is, on a desktop and on a phone: Default and Mobile sit FIRST. The same
// title also holds the folders below, so Storybook draws the page as a folder with these two stories leading it. Its
// rules are grouped by the part of the screen they are about, one file each in ./stories
// (stories-are-grouped-by-the-part-of-the-screen):
//
//   States    the page as each transfer and each team opens it, the note, the trail's order
//   Products  the lines with their value, and what did not arrive
//   Delivery  Ongkir and its account, Ongkir COD once accepted, the route and the courier, the label photo
//   Actions   what the team may do at each status, in the header or at a phone's foot

const meta = {
  title: "Pages/Selling/Inventories/Transfers/Detail",
  ...DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** 601, created, as the selling team's owner. */
export const Default: Story = {};

// A PHONE (every-page-has-a-mobile-story) — the header one row, nothing runs past the screen's edge.
export const Mobile: Story = {
  name: "Mobile",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const { page } = await opened(canvasElement);

    await expect(window.innerWidth).toBe(390);
    await expect(page.getByTestId("transfer-detail-title")).toHaveTextContent("601");
    await fitsTheScreen(canvasElement);
  },
};
