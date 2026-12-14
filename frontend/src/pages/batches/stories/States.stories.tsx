import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { noBatchesAt } from "../../../../.storybook/batchStub";
import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { BATCHES_META } from "./kit";

// BATCH LIST — the screen when there is nothing to list: a warehouse with no batches yet, and a selling team.
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Batches/List/States",
  ...BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// A warehouse with no batches is told where they come from (an-empty-list-shows-a-hint).
export const NoBatchesYet: Story = {
  name: "No batches yet",
  beforeEach: () => noBatchesAt(11n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("batches-empty", {}, { timeout: 4000 });
    await expect(empty).toHaveTextContent("No batches yet");
    await expect(empty).toHaveTextContent("when a restock is accepted");
  },
};

// Warehouse-only: a selling team's goods are batched in the warehouse that holds them.
export const ASellingTeam: Story = {
  name: "Selling team",
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("batches-not-warehouse")).toBeVisible(), { timeout: 4000 });
  },
};
