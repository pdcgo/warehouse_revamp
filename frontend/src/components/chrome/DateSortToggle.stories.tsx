import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Flex, Stack, Text } from "@chakra-ui/react";
import { expect, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { type DateOrder, DateSortToggle, description, inDateOrder } from "./DateSortToggle";

// A TIMELINE'S DATE ORDER (a-timeline-reads-newest-first) — the newest first until it is changed. A desktop shows one
// button naming the order shown, a tap turns it over; a phone shows both orders across the width.

const STEPS = ["Created", "Shipped", "Arrived"];

/** A section title with the toggle at its right end, over three steps given oldest first. */
function Timeline({ testId }: { testId?: string }) {
  const [order, setOrder] = useState<DateOrder>("newest");

  return (
    <Stack gap="3" maxW="lg">
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="bold" flex="1">
          Timeline
        </Text>
        <DateSortToggle order={order} onChange={setOrder} testId={testId} />
      </Flex>
      <Stack gap="1" data-testid="steps">
        {inDateOrder(STEPS, order).map((step) => (
          <Box key={step} borderWidth="1px" borderRadius="l2" px="3" py="2" data-testid="step">
            {step}
          </Box>
        ))}
      </Stack>
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/DateSortToggle",
  component: DateSortToggle,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { order: "newest", onChange: fn(), testId: "sort" },
  render: (args) => <Timeline testId={args.testId} />,
} satisfies Meta<typeof DateSortToggle>;

export default meta;
type Story = StoryObj<typeof meta>;

const steps = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .getAllByTestId("step")
    .map((el) => el.textContent);

/** NEWEST FIRST UNTIL CHANGED — one button saying the order shown; a tap turns it over, another turns it back. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sort = canvas.getByTestId("sort");

    await expect(sort).toHaveAttribute("data-order", "newest");
    await expect(sort).toHaveTextContent(/^Newest$/);
    await expect(sort).toHaveAccessibleName("Date order: newest first, tap for oldest first");
    await expect(steps(canvasElement)).toEqual(["Arrived", "Shipped", "Created"]);

    await userEvent.click(sort);
    await waitFor(() => expect(sort).toHaveAttribute("data-order", "oldest"));
    await expect(sort).toHaveTextContent(/^Oldest$/);
    await expect(steps(canvasElement)).toEqual(["Created", "Shipped", "Arrived"]);

    await userEvent.click(sort);
    await waitFor(() => expect(sort).toHaveAttribute("data-order", "newest"));
  },
};

/** A PHONE GETS BOTH ORDERS ACROSS THE WIDTH — a thumb picks one; picking the one already picked changes nothing. */
export const Mobile: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sort = canvas.getByTestId("sort");
    const newest = canvas.getByTestId("sort-newest");
    const oldest = canvas.getByTestId("sort-oldest");

    await expect(newest).toHaveTextContent("Newest");
    await expect(oldest).toHaveTextContent("Oldest");
    // Across the width of what holds it, the two halves alike.
    await expect(Math.round(sort.getBoundingClientRect().width)).toBe(Math.round(sort.parentElement!.getBoundingClientRect().width));
    await expect(Math.abs(newest.getBoundingClientRect().width - oldest.getBoundingClientRect().width)).toBeLessThanOrEqual(2);
    await expect(steps(canvasElement)).toEqual(["Arrived", "Shipped", "Created"]);

    await userEvent.click(oldest);
    await waitFor(() => expect(sort).toHaveAttribute("data-order", "oldest"));
    await expect(steps(canvasElement)).toEqual(["Created", "Shipped", "Arrived"]);
    await userEvent.click(oldest);
    await expect(sort).toHaveAttribute("data-order", "oldest");

    await userEvent.click(newest);
    await waitFor(() => expect(sort).toHaveAttribute("data-order", "newest"));
  },
};

/** In Indonesian — Terbaru / Terlama. */
export const Indonesian: Story = {
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    const sort = within(canvasElement).getByTestId("sort");
    await expect(sort).toHaveTextContent(/^Terbaru$/);
    await userEvent.click(sort);
    await waitFor(() => expect(sort).toHaveTextContent(/^Terlama$/));
  },
};
