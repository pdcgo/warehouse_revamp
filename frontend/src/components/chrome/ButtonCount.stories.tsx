import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, HStack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { ButtonCount, description } from "./ButtonCount";

// A BUTTON SAYS ITS ACT AND COUNTS IN A CIRCLE (a-button-says-its-act-and-counts-in-a-circle).

const meta = {
  title: "Components/Chrome/ButtonCount",
  component: ButtonCount,
  parameters: { docs: { description: { component: description } } },
  args: { count: 3, testId: "count" },
  render: (args) => (
    <Button colorPalette="brand">
      Picked
      <ButtonCount {...args} />
    </Button>
  ),
} satisfies Meta<typeof ButtonCount>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The act, then how many — a circle while it is one figure. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const count = canvas.getByTestId("count");
    await expect(count).toHaveTextContent(/^3$/);
    await expect(count.offsetWidth).toBe(count.offsetHeight);
    await expect(canvas.getByRole("button")).toHaveTextContent(/^Picked3$/);
  },
};

/** Nothing ticked — the act alone, no 0. */
export const Nothing: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("count")).toBeNull();
    await expect(canvas.getByRole("button")).toHaveTextContent(/^Picked$/);
  },
};

/** On each kind of button, and wider for a long figure. */
export const OnEachButton: Story = {
  name: "On each kind of button",
  render: () => (
    <HStack gap="3" wrap="wrap">
      {(["brand", "primary", "warning", "gray"] as const).map((palette) => (
        <Button key={palette} colorPalette={palette}>
          Picked
          <ButtonCount count={128} testId={`count-${palette}`} />
        </Button>
      ))}
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const count = within(canvasElement).getByTestId("count-brand");
    await expect(count.offsetWidth).toBeGreaterThan(count.offsetHeight);
  },
};
