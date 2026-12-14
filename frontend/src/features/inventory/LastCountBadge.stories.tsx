import type { Meta, StoryObj } from "@storybook/react-vite";
import { HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { LastCountBadge } from "./LastCountBadge";

// THE LAST COUNT AS A BADGE (last-opname-is-a-badge) — the inventory screens' one: the batch page's shelves, the
// warehouse's product list (*Terakhir dihitung*, #446) and the warehouse product page. Green within two weeks, amber past
// them, grey *never*; the whole date is its hover.

const DAY = 86_400;
const daysAgo = (days: number) => BigInt(Math.floor(Date.now() / 1000) - days * DAY);

function ThreeStates() {
  return (
    <HStack gap="3">
      <LastCountBadge unix={daysAgo(3)} testId="count-fresh" />
      <LastCountBadge unix={daysAgo(20)} testId="count-overdue" />
      <LastCountBadge unix={0n} testId="count-never" />
    </HStack>
  );
}

const meta = {
  title: "Features/Inventory/LastCountBadge",
  component: ThreeStates,
} satisfies Meta<typeof ThreeStates>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Three days ago is fresh, twenty is overdue, none is never — each its colour, the date its hover. */
export const ThreeStatesOfACount: Story = {
  name: "Fresh, overdue, never",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("count-fresh")).toHaveAttribute("data-state", "fresh");
    await expect(canvas.getByTestId("count-overdue")).toHaveAttribute("data-state", "overdue");
    await expect(canvas.getByTestId("count-never")).toHaveAttribute("data-state", "never");
    await expect(canvas.getByTestId("count-never")).not.toHaveAttribute("title");
    await expect(canvas.getByTestId("count-overdue")).toHaveAttribute("title");
  },
};
