import type { Meta, StoryObj } from "@storybook/react-vite";

import { withHistoryRecords } from "../../../../.storybook/historyRecords";
import { SELLING_BATCH_DETAIL_META } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/Detail/History",
  ...SELLING_BATCH_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** A MOVEMENT NAMES ITS RECORD — what Riwayat looks like the day its rows carry one (historyRecords.tsx; pending `record`). */
export const NamesItsRecord: Story = {
  name: "Restock, order, transfer",
  decorators: [withHistoryRecords({ restockId: 7001n })],
};

export const NamesItsRecordOnAPhone: Story = {
  ...NamesItsRecord,
  name: "Restock, order, transfer on a phone",
  globals: { viewport: { value: "mobile1" } },
};
