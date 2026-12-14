import type { Meta, StoryObj } from "@storybook/react-vite";
import { Flex, Stack, Text } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { PcsMark, description } from "./PcsMark";

const meta = {
  title: "Components/Badges/PcsMark",
  component: PcsMark,
  parameters: { docs: { description: { component: description } } },
  args: { tone: "primary", testId: "pcs", children: "12 pcs" },
} satisfies Meta<typeof PcsMark>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    const mark = within(canvasElement).getByTestId("pcs");
    await expect(mark).toHaveTextContent("12 pcs");
    // The tone is said on the mark, so a page's state can be read without its colour.
    await expect(mark).toHaveAttribute("data-tone", "primary");
  },
};

// Only the pcs is highlighted — the words around it stay plain text, as a line and a header read it.
export const InASentence: Story = {
  render: () => (
    <Stack gap="2">
      <Flex align="center" gap="1.5">
        <Text fontSize="sm" fontWeight="bold">
          Dipesan
        </Text>
        <PcsMark tone="primary">12 pcs</PcsMark>
      </Flex>
      <Flex align="center" gap="1.5" fontSize="sm">
        <PcsMark tone="info">0 dari 17 pcs</PcsMark>
        <Text>di dalam paket</Text>
      </Flex>
      <Flex align="center" gap="1.5" fontSize="sm">
        <PcsMark tone="success">17 dari 17 pcs</PcsMark>
        <Text>di dalam paket</Text>
      </Flex>
      <Flex align="center" gap="1.5" fontSize="sm">
        <PcsMark tone="warning">15 dari 17 pcs</PcsMark>
        <Text>di dalam paket</Text>
      </Flex>
      <Flex align="center" gap="1.5" fontSize="sm">
        <PcsMark tone="error">18 dari 17 pcs</PcsMark>
        <Text>di dalam paket</Text>
      </Flex>
    </Stack>
  ),
};
