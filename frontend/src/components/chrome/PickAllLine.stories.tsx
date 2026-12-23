import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { PickAllLine, description } from "./PickAllLine";

const PAGE = [1, 2, 3];

/** The line with its picks kept in state — `start` is how many of the page's three cards are picked. */
function Line({ start = 0, disabled = false }: { start?: number; disabled?: boolean }) {
  const [picked, setPicked] = useState(PAGE.slice(0, start));
  const all = picked.length === PAGE.length;

  return (
    <Box maxW="sm" data-testid="line">
      <PickAllLine
        picked={picked.length}
        all={all}
        some={picked.length > 0}
        disabled={disabled}
        onToggleAll={() => setPicked(all ? [] : PAGE)}
        testId="pick-all"
        hintTestId="pick-hint"
      />
    </Box>
  );
}

const meta = {
  title: "Components/Chrome/PickAllLine",
  component: Line,
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof Line>;

export default meta;
type Story = StoryObj<typeof meta>;

/** NOTHING PICKED — how a card is picked and opened, and no Select all. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("pick-hint")).toHaveTextContent("Tap a card to select it, hold it to open it");
    await expect(canvas.queryByTestId("pick-all")).toBeNull();
  },
};

/** FROM THE FIRST PICK ON — *Select all* in the hint's place, a dash until the page is whole; the cards never move. */
export const FromTheFirstPick: Story = {
  args: { start: 1 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const height = () => canvas.getByTestId("line").getBoundingClientRect().height;
    const before = height();

    await expect(canvas.queryByTestId("pick-hint")).toBeNull();
    await expect(canvas.getByTestId("pick-all")).toHaveAttribute("data-state", "indeterminate");

    await userEvent.click(canvas.getByTestId("pick-all").querySelector("input")!);
    await waitFor(() => expect(canvas.getByTestId("pick-all")).toHaveAttribute("data-state", "checked"));

    // Let go of them all: the hint is back, in a line as tall.
    await userEvent.click(canvas.getByTestId("pick-all").querySelector("input")!);
    await waitFor(() => expect(canvas.getByTestId("pick-hint")).toBeVisible());
    await expect(height()).toBe(before);
  },
};
