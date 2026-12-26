import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { opnameSelfCounted } from "../../../../.storybook/opnameStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { OPNAME_FINALIZE_META, loaded, routedAt } from "./kit";

// THE FINALIZE PAGE — not yet, not by you, or not any more: the page says which, and Finalize is off or gone.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Stock Opname/Finalize/Blocked",
  ...OPNAME_FINALIZE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const At15 = routedAt(15n);
const At20 = routedAt(20n);
const At13 = routedAt(13n);

// Count #15 is still being counted — finalize waits for its last row.
export const RowsStillCounting: Story = {
  name: "Rows still to count",
  render: () => <At15 />,
  beforeEach: asTeam(11n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("opname-finalize-block-2")).toHaveTextContent("3 rows are not counted yet");
    await expect(canvas.getByTestId("opname-finalize-submit")).toBeDisabled();
  },
};

// Nobody finalizes their own count (nobody-finalizes-their-own-count).
export const OwnCount: Story = {
  name: "Your own count",
  beforeEach: opnameSelfCounted,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("opname-finalize-block-3")).toHaveTextContent("another Owner or Admin");
    await expect(canvas.getByTestId("opname-finalize-submit")).toBeDisabled();
  },
};

// A count finalized already has nothing left to post.
export const Finalized: Story = {
  name: "Finalized already",
  render: () => <At20 />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("opname-finalize-finished", {}, { timeout: 5000 })).toHaveTextContent("This count is finalized");
    await expect(canvas.queryByTestId("opname-finalize-submit")).toBeNull();
    await expect(canvas.queryByTestId("opname-finalize-summary")).toBeNull();
  },
};

export const Cancelled: Story = {
  name: "Cancelled",
  render: () => <At13 />,
  beforeEach: asTeam(11n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("opname-finalize-finished", {}, { timeout: 5000 })).toHaveTextContent("This count is not active.");
    await expect(canvas.queryByTestId("opname-finalize-submit")).toBeNull();
  },
};

// STAFF COUNT, THEY DO NOT FINALIZE — and the figures here are the book's (a-count-is-blind-then-revealed).
export const Staff: Story = {
  name: "Staff are turned away",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("opname-finalize-forbidden", {}, { timeout: 5000 });
    await expect(canvas.queryByTestId("opname-finalize-page")).toBeNull();
  },
};
