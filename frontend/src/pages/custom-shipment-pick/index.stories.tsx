import type { Meta, StoryObj } from "@storybook/react-vite";

import { PHONE } from "../../features/customShipment/storyKit";
import { PICK_META } from "./stories/kit";

// THE PARCELS' PICK LIST — Default and Mobile sit first; the same title holds the folders below, one file each in
// ./stories (stories-are-grouped-by-the-part-of-the-screen):
//
//   Parcels      several parcels in one walk, a reship, one left out
//   States       nothing asked for, none of it this warehouse's
//   FormerCodes  a product's former codes still count

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Mobile: Story = { globals: PHONE };
