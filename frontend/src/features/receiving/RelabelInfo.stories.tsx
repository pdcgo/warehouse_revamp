import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { RelabelInfo } from "./RelabelInfo";

// A BORROWED LINE'S NEW LABEL, ON TERIMA RETUR (a-returned-borrowed-unit-is-relabelled-at-the-accept) — the own product's
// code to stick over the lender's, and how many.

const meta = {
  title: "Features/Receiving/RelabelInfo",
  component: RelabelInfo,
  args: { code: "TOP-01", name: "Topi Rajut", over: "TOP-P", count: 2, testId: "relabel" },
  render: (args) => (
    <Box maxW="20rem">
      <RelabelInfo {...args} />
    </Box>
  ),
} satisfies Meta<typeof RelabelInfo>;

export default meta;
type Story = StoryObj<typeof meta>;

/** THE CODE TO PRINT, ONE PER GOOD UNIT — it copies; the lender's code it covers is named under it. */
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("relabel")).toHaveTextContent("Topi Rajut");
    await expect(canvas.getByTestId("relabel-code")).toHaveTextContent("TOP-01");
    await expect(canvas.getByTestId("relabel-count")).toHaveTextContent("2");
    await expect(canvas.getByTestId("relabel-count")).toHaveTextContent("TOP-P");
  },
};

/** NO GOOD UNIT — nothing goes on a shelf, so nothing is printed. */
export const NothingToPrint: Story = {
  name: "No good unit, no label",
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    const count = within(canvasElement).getByTestId("relabel-count");

    await expect(count).not.toHaveTextContent("TOP-P");
    await expect(count).not.toHaveTextContent(/\d/);
  },
};
