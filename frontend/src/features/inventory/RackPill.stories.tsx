import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flex } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { RackPill, description } from "./RackPill";

const meta = {
  title: "Features/Inventory/RackPill",
  component: RackPill,
  parameters: { docs: { description: { component: description } } },
  args: { label: "A-01-1" },
} satisfies Meta<typeof RackPill>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Every form side by side: a code alone (the batch list), with its name (a batch's page), with ×units (a pick), the unplaced pile. */
export const Forms: Story = {
  render: () => (
    <Flex gap="2" wrap="wrap">
      <RackPill label="A-01-1" testId="pill-code" />
      <RackPill label="A-01-1" name="Aisle A bawah" testId="pill-named" />
      <RackPill label="A-01-1" name="Aisle A bawah" quantity={5} testId="pill-units" />
      <RackPill label="Processing" rackCode="" quantity={1} warning testId="pill-unplaced" />
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The icon and the code, bold — every pill.
    const code = canvas.getByTestId("pill-code");
    await expect(code.querySelector("svg.lucide-grid3x3, svg.lucide-grid-3x3")).not.toBeNull();
    await expect(code).toHaveTextContent(/^A-01-1$/);
    await expect(getComputedStyle(code.querySelector("span") as HTMLElement).fontWeight).toBe("700");
    await expect(code).toHaveAttribute("data-rack-code", "A-01-1");

    // The name beside the code, and the pill's title; ×units after it only when given.
    await expect(canvas.getByTestId("pill-named-name")).toHaveTextContent("Aisle A bawah");
    await expect(canvas.getByTestId("pill-named")).toHaveAttribute("title", "Aisle A bawah");
    await expect(canvas.getByTestId("pill-named")).not.toHaveTextContent("×");
    await expect(canvas.getByTestId("pill-units")).toHaveTextContent(/×5$/);

    // The unplaced pile — its name, no rack code.
    await expect(canvas.getByTestId("pill-unplaced")).toHaveAttribute("data-rack-code", "");
    await expect(canvas.getByTestId("pill-unplaced")).toHaveTextContent("Processing");
  },
};

/** ON A PHONE THE CODE ALONE — the name its title; a screen that keeps the name (`keepName`) keeps it there too. */
export const OnAPhone: Story = {
  globals: { viewport: { value: "mobile1" } },
  render: () => (
    <Flex gap="2" wrap="wrap">
      <RackPill label="A-01-1" name="Aisle A bawah" testId="pill-named" />
      <RackPill label="A-01-1" name="Aisle A bawah" keepName testId="pill-kept" />
    </Flex>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("pill-named")).toHaveTextContent(/^A-01-1$/);
    await expect(canvas.getByTestId("pill-named")).toHaveAttribute("title", "Aisle A bawah");
    await expect(canvas.getByTestId("pill-kept-name")).toHaveTextContent("Aisle A bawah");
  },
};
