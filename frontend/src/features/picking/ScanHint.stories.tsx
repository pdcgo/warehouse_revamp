import type { Meta, StoryObj } from "@storybook/react-vite";
import { Box, Button, HStack } from "@chakra-ui/react";
import { Check } from "lucide-react";
import { expect, within } from "storybook/test";

import { ScanHint, ScanMark, description } from "./ScanHint";

// THE SCANNER IS LISTENING — shared by the pick page, Pindai untuk Kemas and Pindai untuk Diserahkan
// (both-scans-listen-with-a-pulse-under-the-manual-field):
//   | ItSaysWhatAScanDoes | `line`: the line given, the scan icon on its ground, the ring that pulses behind it |
//   | OnAScanDialogsStage | `stage`: no box — the icon big (40px on an 80px ground), centred, its words under it |
//   | StageWithAnAction   | `stage` with a button under its words (Pindai Paket, nothing scanned yet) |
//   | InAToolbar          | `small`: the icon and a short line, no box |
//   | Busy                | a scan is being looked up: the icon turns |
//   | TheMarkAlone        | `ScanMark`: the icon and its ring in the colour round it — a check and no ring once it is over |
const meta = {
  title: "Features/Picking/ScanHint",
  component: ScanHint,
  parameters: { docs: { description: { component: description } } },
} satisfies Meta<typeof ScanHint>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ItSaysWhatAScanDoes: Story = {
  args: { text: "Scan a label — its order is found by itself, nothing to click first.", testId: "story-scan-hint" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const box = canvas.getByTestId("story-scan-hint");
    await expect(box).toHaveTextContent("Scan a label — its order is found by itself, nothing to click first.");
    await expect(box.querySelector("svg.lucide-scan-line")).not.toBeNull();
    // The ring behind the icon — the theme's pulse-ring, hidden from a screen reader.
    const ring = canvas.getByTestId("story-scan-hint-pulse");
    await expect(ring).toHaveAttribute("aria-hidden");
    await expect(box).toContainElement(ring);
  },
};

export const OnAScanDialogsStage: Story = {
  args: { text: "Scan a label — its order is found by itself, nothing to click first.", testId: "story-scan-hint", size: "stage" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hint = canvas.getByTestId("story-scan-hint");
    await expect(hint).toHaveAttribute("data-size", "stage");
    const icon = hint.querySelector("svg.lucide-scan-line")!.getBoundingClientRect();
    await expect(icon.width).toBeGreaterThanOrEqual(40);
    // The words UNDER the icon, centred on it.
    const words = canvas.getByText("Scan a label — its order is found by itself, nothing to click first.").getBoundingClientRect();
    await expect(words.top).toBeGreaterThanOrEqual(icon.bottom);
    await expect(Math.abs(words.left + words.width / 2 - (icon.left + icon.width / 2))).toBeLessThan(2);
  },
};

export const StageWithAnAction: Story = {
  args: { text: "Scan the boxes' labels.", testId: "story-scan-hint", size: "stage", action: <Button variant="outline">Manual Input</Button> },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const words = canvas.getByText("Scan the boxes' labels.").getBoundingClientRect();
    await expect(canvas.getByRole("button", { name: "Manual Input" }).getBoundingClientRect().top).toBeGreaterThanOrEqual(words.bottom);
  },
};

export const InAToolbar: Story = {
  args: { text: "Add by scanning a label", testId: "story-scan-hint", size: "small" },
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByTestId("story-scan-hint");
    await expect(hint).toHaveAttribute("data-size", "small");
    await expect(getComputedStyle(hint).borderTopWidth).toBe("0px");
    await expect(hint.getBoundingClientRect().height).toBeLessThanOrEqual(32);
  },
};

/** THE MARK ALONE — in the `colorPalette` of whoever draws it (Cari Paket): listening with its ring, over with a check and none. */
export const TheMarkAlone: Story = {
  args: { text: "", testId: "story-scan-hint" },
  render: () => (
    <HStack gap="8" p="6">
      <Box colorPalette="info">
        <ScanMark stage testId="listening" />
      </Box>
      <Box colorPalette="success" data-testid="over">
        <ScanMark stage icon={Check} pulse={false} testId="over-mark" />
      </Box>
    </HStack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("listening-pulse")).toBeInTheDocument();
    await expect(canvas.queryByTestId("over-mark-pulse")).toBeNull();
    await expect(canvas.getByTestId("over").querySelector("svg.lucide-check")).not.toBeNull();
    const ground = (el: Element) => getComputedStyle(el.querySelector("svg")!.parentElement!).backgroundColor;
    await expect(ground(canvas.getByTestId("over"))).not.toBe(ground(canvas.getByTestId("listening-pulse").parentElement!));
  },
};

export const Busy: Story = {
  args: { text: "Add by scanning a label", testId: "story-scan-hint", size: "small", busy: true },
  play: async ({ canvasElement }) => {
    const hint = within(canvasElement).getByTestId("story-scan-hint");
    await expect(hint.querySelector("svg.lucide-scan-line")).toBeNull();
    await expect(hint.querySelector(".chakra-spinner")).not.toBeNull();
  },
};
