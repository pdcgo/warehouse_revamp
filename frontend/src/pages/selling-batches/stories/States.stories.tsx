import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { SELLING_BATCHES_META } from "./kit";

const meta = {
  title: "Pages/Selling/Products/Batches/List/States",
  ...SELLING_BATCHES_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** NO BATCHES YET — a team whose goods no warehouse has accepted: where a batch comes from. */
export const NoBatchesYet: Story = {
  name: "No batches yet",
  beforeEach: asTeam(12n),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const empty = await canvas.findByTestId("selling-batches-empty", {}, { timeout: 5000 });
    await expect(empty).toHaveTextContent("No batches yet");
    await expect(empty).toHaveTextContent("accepts your restock");
  },
};
