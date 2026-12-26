import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OPNAME_DETAIL_META } from "./kit";

// STOCK COUNT DETAIL — who the page is for: the warehouse's Owner and Admin.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Detail/Access",
  ...OPNAME_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// Staff never see the book before counting (a-count-is-blind-then-revealed) — the watch page is not theirs.
export const StaffAreTurnedAway: Story = {
  name: "Staff are turned away",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("opname-detail-forbidden", {}, { timeout: 4000 });
    await expect(canvas.queryByTestId("opname-row-book-1501")).toBeNull();
  },
};
