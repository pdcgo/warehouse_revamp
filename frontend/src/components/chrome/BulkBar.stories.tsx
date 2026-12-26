import type { Meta, StoryObj } from "@storybook/react-vite";
import { Button, Checkbox, Icon, Stack } from "@chakra-ui/react";
import { Printer } from "lucide-react";
import { useState } from "react";
import { expect, fn, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { useIsMobile } from "../../layouts/shell";
import { BulkBar, description } from "./BulkBar";

// WHAT CAN BE DONE TO SEVERAL ROWS AT ONCE — the order list's bulk card (the-bulk-bar-instructs-until-a-tick), shared
// with the warehouse's restock list (the-warehouse-restock-prints-from-the-bulk-card). The demo: three rows with a box
// each, one action (`onPrint`), and the card above them — on a phone the bar comes after them, at the foot of the screen.

interface DemoArgs {
  onPrint: () => void;
}

function DemoList({ onPrint }: DemoArgs) {
  const [ticked, setTicked] = useState<string[]>([]);
  const rows = ["#501", "#502", "#503"];
  const phone = useIsMobile();
  const bar = (
    <BulkBar
      count={ticked.length}
      of={`of ${rows.length} restocks`}
      title="Select restocks to print at once"
      hint="Tick the restocks to print their labels together."
      onClear={() => setTicked([])}
      testId="demo-bulk"
    >
      <Button colorPalette="brand" onClick={onPrint} data-testid="demo-print">
        <Icon as={Printer} boxSize="4" />
        Print Labels
      </Button>
    </BulkBar>
  );

  return (
    <Stack gap="3" {...(phone ? { minH: "100dvh", px: "card", pb: "12" } : {})}>
      {!phone && bar}
      {rows.map((row) => (
        <Checkbox.Root
          key={row}
          checked={ticked.includes(row)}
          onCheckedChange={() =>
            setTicked((prev) => (prev.includes(row) ? prev.filter((x) => x !== row) : [...prev, row]))
          }
          data-testid={`row-${row.slice(1)}`}
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control />
          <Checkbox.Label>{row}</Checkbox.Label>
        </Checkbox.Root>
      ))}
      {phone && bar}
    </Stack>
  );
}

const meta = {
  title: "Components/Chrome/BulkBar",
  component: DemoList,
  parameters: { docs: { description: { component: description } } },
  args: { onPrint: fn() },
} satisfies Meta<typeof DemoList>;

export default meta;
type Story = StoryObj<typeof meta>;

const tick = (canvas: ReturnType<typeof within>, id: string) =>
  userEvent.click(canvas.getByTestId(`row-${id}`).querySelector("input")!);

/** NOTHING TICKED — the card's title and its instruction, and no button: not the action, not a disabled one, not a *0 dipilih*. */
export const NothingTicked: Story = {
  name: "Nothing ticked — the instruction, no button",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByTestId("demo-bulk-bar");

    await expect(canvas.getByTestId("demo-bulk-title")).toHaveTextContent("Select restocks to print at once");
    await expect(canvas.getByTestId("demo-bulk-hint")).toBeVisible();
    await expect(within(bar).queryByRole("button")).toBeNull();
    await expect(canvas.queryByTestId("demo-bulk-count")).toBeNull();
    await expect(bar).not.toHaveAttribute("data-ticked");
  },
};

/** A TICK — the title stays; the count as a badge and what it is read against take the instruction's place; the actions at the
 *  right. No Clear Selection on a desktop: the boxes let their rows go. */
export const ATickBringsTheActions: Story = {
  name: "A tick — the count for the instruction, the actions right",
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);

    await tick(canvas, "501");
    await tick(canvas, "503");
    await waitFor(() => expect(canvas.getByTestId("demo-bulk-count")).toHaveTextContent(/^2 selected$/));
    await expect(canvas.getByTestId("demo-bulk-of")).toHaveTextContent("of 3 restocks");
    await expect(canvas.queryByTestId("demo-bulk-hint")).toBeNull();
    await expect(canvas.getByTestId("demo-bulk-title")).toBeVisible();
    await expect(canvas.queryByTestId("demo-bulk-clear")).toBeNull();

    const print = canvas.getByTestId("demo-print");
    await expect(print.getBoundingClientRect().left).toBeGreaterThan(canvas.getByTestId("demo-bulk-of").getBoundingClientRect().right);
    await userEvent.click(print);
    await expect(args.onPrint).toHaveBeenCalledTimes(1);

    // Every box let go: the instruction is back.
    await tick(canvas, "501");
    await tick(canvas, "503");
    await waitFor(() => expect(canvas.getByTestId("demo-bulk-hint")).toBeVisible());
    await expect(canvas.queryByTestId("demo-print")).toBeNull();
  },
};

/** THE CARD KEEPS ITS HEIGHT — the instruction under the title, its icon in the middle of the two; a tick changes neither, so
 *  the rows under the card do not move. */
export const TheSameHeightOnATick: Story = {
  name: "Wide — a tick moves nothing",
  globals: { viewport: { value: "desktop1440" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByTestId("demo-bulk-bar");
    const title = canvas.getByTestId("demo-bulk-title").getBoundingClientRect();
    const hint = canvas.getByTestId("demo-bulk-hint").getBoundingClientRect();
    const icon = bar.querySelector("svg")!.getBoundingClientRect();
    await expect(hint.top).toBeGreaterThanOrEqual(title.bottom - 1);
    await expect(Math.abs(icon.top + icon.height / 2 - (title.top + hint.bottom) / 2)).toBeLessThan(3);

    const before = bar.getBoundingClientRect().height;
    const rowTop = canvas.getByTestId("row-501").getBoundingClientRect().top;
    await tick(canvas, "502");
    await canvas.findByTestId("demo-print");
    await expect(bar.getBoundingClientRect().height).toBe(before);
    await expect(canvas.getByTestId("row-501").getBoundingClientRect().top).toBe(rowTop);
  },
};

/** A PHONE — no card: nothing until the first tick, then the bar at the foot of the screen, its button the whole width. */
export const AtAPhonesFoot: Story = {
  name: "Phone — at the foot, from the first tick",
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByTestId("demo-bulk-bar")).toBeNull();
    await expect(canvas.queryByTestId("demo-bulk-title")).toBeNull();

    await tick(canvas, "502");
    const print = await canvas.findByTestId("demo-print");
    const bar = canvas.getByTestId("demo-bulk-bar");
    await waitFor(() => expect(Math.abs(bar.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1));
    await expect(print.getBoundingClientRect().width).toBeGreaterThan(window.innerWidth * 0.8);

    // Every tick let go, the bar leaves.
    await userEvent.click(canvas.getByTestId("demo-bulk-clear"));
    await waitFor(() => expect(canvas.queryByTestId("demo-bulk-bar")).toBeNull());
  },
};

/** THE NARROWEST PHONE (320px) — where the count, what it is read against and Clear Selection do not fit on one line, Clear
 *  Selection goes under the count rather than past the screen's edge. */
export const NothingPastTheEdgeAt320: Story = {
  name: "320px — nothing past the edge",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await tick(canvas, "502");
    await canvas.findByTestId("demo-print");
    const bar = canvas.getByTestId("demo-bulk-bar");
    await expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth);
    const right = bar.getBoundingClientRect().right;
    await expect(canvas.getByTestId("demo-bulk-clear").getBoundingClientRect().right).toBeLessThanOrEqual(right);
  },
};
