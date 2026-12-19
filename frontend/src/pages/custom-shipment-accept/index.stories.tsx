import type { Meta, StoryObj } from "@storybook/react-vite";

import { DESKTOP, PHONE, WAREHOUSE_META, warehouseAt } from "../../features/restockResolution/storyKit";

// TERIMA — the warehouse counts an inbound custom shipment in, on a page (#902, at the door).
const Accept902 = warehouseAt("/inventories/custom-shipments/in/902/accept");

const meta = {
  title: "Pages/Warehouse/Inventories/Custom Shipments/Accept",
  component: Accept902,
  ...WAREHOUSE_META,
  globals: DESKTOP,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Mobile: Story = { globals: PHONE };
