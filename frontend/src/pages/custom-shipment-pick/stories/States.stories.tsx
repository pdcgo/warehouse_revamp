import type { Meta, StoryObj } from "@storybook/react-vite";

import { PICK_META, pickAt } from "./kit";

const None = pickAt("");
const NotOurs = pickAt("806");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick/States",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opened with no parcel asked for. */
export const NothingAsked: Story = { name: "Nothing asked", render: () => <None /> };

/** Another warehouse's parcel is not found. */
export const AnotherWarehouses: Story = { name: "Another warehouse's", render: () => <NotOurs /> };
