import type { Meta, StoryObj } from "@storybook/react-vite";

import { PICK_META, pickAt } from "./kit";

const Several = pickAt("801,807,803");
const Reship = pickAt("803");
const OneLeftOut = pickAt("801,808");
const PerParcel = pickAt("801,807,803&view=awb");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Pick/Parcels",
  ...PICK_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three parcels, one walk — each product once, its racks summed. */
export const SeveralParcels: Story = { name: "Several parcels", render: () => <Several /> };

/** The same, grouped per parcel. */
export const GroupedPerParcel: Story = { name: "Per parcel", render: () => <PerParcel /> };

/** A reship's broken units were never on a rack. */
export const AReship: Story = { name: "A reship", render: () => <Reship /> };

/** One already picked is listed and left out of the walk. */
export const OneIsLeftOut: Story = { name: "One left out", render: () => <OneLeftOut /> };
