import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack, StackSeparator } from "@chakra-ui/react";
import { Truck } from "lucide-react";
import { expect, within } from "storybook/test";

import { InfoFact, description } from "./InfoFact";

const meta = {
  title: "Components/Chrome/InfoFact",
  component: InfoFact,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { label: "Accepted by", children: "Dev Superuser" },
} satisfies Meta<typeof InfoFact>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A quiet label over its value in bold (a-detail-info-is-label-over-value). */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const value = canvas.getByText("Dev Superuser");

    await expect(getComputedStyle(value).fontWeight).toBe("700");
    await expect(canvas.getByText("Accepted by").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      value.getBoundingClientRect().top + 1,
    );
  },
};

/** NOTHING RECORDED IS A DASH — the fact still stands, so "none" never reads as "this page does not show it". */
export const Absent: Story = {
  args: { label: "Buyer username", children: undefined },
  play: async ({ canvasElement }) => {
    await expect(canvasElement).toHaveTextContent("Buyer username—");
  },
};

/** WITH AN ICON — a grey square before the two, the label level with its top (the-phones-delivery-facts-are-a-list). */
export const WithAnIcon: Story = {
  args: { icon: Truck },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const square = canvasElement.querySelector("svg")!.parentElement!;

    await expect(square.offsetWidth).toBe(40);
    await expect(square.getBoundingClientRect().right).toBeLessThanOrEqual(canvas.getByText("Accepted by").getBoundingClientRect().left);
  },
};

/** Several, a thin line between them — a detail page's Info. */
export const AnInfoCard: Story = {
  render: () => (
    <Stack gap="3" separator={<StackSeparator />} maxW="20rem">
      <InfoFact label="From">Restock #503</InfoFact>
      <InfoFact label="Accepted by">Dev Superuser</InfoFact>
      <InfoFact label="Expiry" />
    </Stack>
  ),
};
