import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { OpnameProgress } from "./OpnameProgress";

// HOW FAR A COUNT HAS GOT — the same on the list, on the active count's card, under a page's title and on a rack.

const meta = {
  title: "Features/Opname/OpnameProgress",
  component: OpnameProgress,
  args: { counted: 3n, rows: 6n, percent: true, testId: "progress" },
  render: (args) => (
    <Box maxW="md">
      <OpnameProgress {...args} />
    </Box>
  ),
} satisfies Meta<typeof OpnameProgress>;

export default meta;
type Story = StoryObj<typeof meta>;

const barOf = (canvasElement: HTMLElement) => within(canvasElement).getByRole("progressbar");

/** Halfway: the words and the share, the bar under them. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const words = within(canvasElement).getByTestId("progress");
    await expect(words).toHaveTextContent("3 / 6 rows");
    await expect(canvasElement).toHaveTextContent("50%");
    await expect(barOf(canvasElement).getBoundingClientRect().top).toBeGreaterThanOrEqual(words.getBoundingClientRect().bottom);
  },
};

/** UNDER A PAGE'S TITLE — the words, the bar and the share on one line. */
export const Inline: Story = {
  args: { inline: true },
  play: async ({ canvasElement }) => {
    const words = within(canvasElement).getByTestId("progress").getBoundingClientRect();
    const bar = barOf(canvasElement).getBoundingClientRect();
    await expect(bar.left).toBeGreaterThan(words.right);
    await expect(bar.top).toBeGreaterThan(words.top);
    await expect(bar.bottom).toBeLessThan(words.bottom);
  },
};

/** EVERY ROW IN — the bar and the share turn green. */
export const Done: Story = {
  args: { counted: 6n },
  play: async ({ canvasElement }) => {
    const share = within(canvasElement).getByText("100%");
    const [r = 0, g = 0] = (getComputedStyle(share).color.match(/[\d.]+/g) ?? []).map(Number);
    await expect(g).toBeGreaterThan(r);
  },
};

/** A RACK THE SYSTEM HAS NOTHING ON — its own words, quiet. */
export const NothingToCount: Story = {
  name: "Nothing to count",
  args: { counted: 0n, rows: 0n, percent: false, words: "Empty in the system" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("progress")).toHaveTextContent("Empty in the system");
    await expect(canvasElement).not.toHaveTextContent("%");
  },
};
