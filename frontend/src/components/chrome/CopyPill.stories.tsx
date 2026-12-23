import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Stack } from "@chakra-ui/react";
import { ReceiptText } from "lucide-react";
import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { CopyPill, ReferencePills, description } from "./CopyPill";

// A REFERENCE AS A PILL (a-detail-shows-its-references-as-pills) — its icon, then the value to copy, OUTLINED in a tone of
// its own: the border and the words, no ground. `ReferencePills` is a record's order id and resi under its detail title.

const meta = {
  title: "Components/Chrome/CopyPill",
  component: CopyPill,
  parameters: {
    docs: { description: { component: description } },
  },
  args: {
    icon: ReceiptText,
    label: "Order ID",
    value: "INV/2026/09/0412",
    colorPalette: "purple",
    testId: "pill",
  },
} satisfies Meta<typeof CopyPill>;

export default meta;
type Story = StoryObj<typeof meta>;

// Counted through React's own onClick — the tree a clickable header or row listens on.
let outerClicks = 0;

/** OUTLINED, AND A CLICK COPIES — the border and the words take the tone, no ground; the click never reaches what it sits in. */
export const Default: Story = {
  render: (args) => (
    <Box
      p="2"
      onClick={() => {
        outerClicks += 1;
      }}
    >
      <CopyPill {...args} />
    </Box>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const pill = canvas.getByTestId("pill");
    outerClicks = 0;

    await expect(pill).toHaveTextContent("INV/2026/09/0412");
    await expect(canvas.getByLabelText("Order ID")).toBeInTheDocument();
    const style = getComputedStyle(pill);
    await expect(style.borderTopWidth).toBe("1px");
    await expect(style.backgroundColor).toBe("rgba(0, 0, 0, 0)");

    await userEvent.click(canvas.getByTestId("pill-copy"));
    await waitFor(() => {
      const copy = canvas.getByTestId("pill-copy");
      expect(copy.hasAttribute("data-copied") || copy.hasAttribute("data-copy-failed")).toBe(true);
    });
    await expect(outerClicks).toBe(0);
  },
};

/** A size up for a thumb — `lg`, a phone's. */
export const Large: Story = {
  args: { size: "lg" },
  play: async ({ canvasElement }) => {
    await expect(within(canvasElement).getByTestId("pill").getBoundingClientRect().height).toBe(36);
  },
};

/** THE ORDER ID AND THE RESI — purple and cyan, each only when there is one; neither draws nothing at all. */
export const References: Story = {
  render: () => (
    <Stack gap="4">
      <Box data-testid="both">
        <ReferencePills orderId="INV/2026/09/0412" resi="JNE0123456789" orderTestId="order" resiTestId="resi" />
      </Box>
      <Box data-testid="resi-only">
        <ReferencePills resi="SCP5544332211" resiTestId="resi-alone" />
      </Box>
      <Box data-testid="neither">
        <ReferencePills orderId="  " />
      </Box>
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("order")).toHaveTextContent("INV/2026/09/0412");
    await expect(canvas.getByTestId("resi")).toHaveTextContent("JNE0123456789");
    await expect(canvas.getByTestId("order").getBoundingClientRect().height).toBe(28);
    await expect(getComputedStyle(canvas.getByTestId("order")).color).not.toBe(getComputedStyle(canvas.getByTestId("resi")).color);

    await expect(within(canvas.getByTestId("resi-only")).getAllByTestId(/-copy$/)).toHaveLength(1);
    await expect(canvas.getByTestId("resi-alone")).toHaveTextContent("SCP5544332211");
    await expect(canvas.getByTestId("neither")).toBeEmptyDOMElement();
  },
};

/** ON A PHONE the pills are a size up. */
export const Mobile: Story = {
  ...References,
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("order").getBoundingClientRect().height).toBe(36);
    await expect(canvas.getByTestId("resi").getBoundingClientRect().height).toBe(36);
  },
};
