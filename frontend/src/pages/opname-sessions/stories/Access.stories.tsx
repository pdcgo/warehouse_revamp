import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OPNAME_LIST_META, loaded } from "./kit";

// STOCK COUNTS — who may do what.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/List/Access",
  ...OPNAME_LIST_META,
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// STAFF COME HERE TO COUNT: no New Count, no watch page, and no word of what differs — it would give the book away
// (a-count-is-blind-then-revealed).
export const Staff: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("opname-new-session")).toBeNull();
    await expect(canvas.queryByTestId("opname-active-open")).toBeNull();
    await expect(canvas.queryByTestId("opname-session-difference-12")).toBeNull();
    // A count that is over opens nothing for them.
    await userEvent.click(canvas.getByTestId("opname-session-row-12"));
    await expect(canvas.queryByTestId("at-session-detail")).toBeNull();
  },
};

// The active count's row is another way in to the racks.
export const StaffRow: Story = {
  name: "Staff, the active row",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("opname-session-row-15"));
    await canvas.findByTestId("at-session-count");
  },
};
