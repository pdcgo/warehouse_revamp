import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack, Text } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import {
  ALL_TIMES,
  DateTimeRangePicker,
  type DateTimeRange,
  description,
  isAllTimes,
  relativeLabel,
  resolveRange,
} from "./DateTimeRangePicker";
import { formatUnixDateTime } from "../../lib/datetime";

const meta = {
  title: "Components/Date & Time/DateTimeRangePicker",
  component: DateTimeRangePicker,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: ALL_TIMES, onChange: fn(), testId: "dtrange" },
} satisfies Meta<typeof DateTimeRangePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllTimes: Story = {};

export const LastFiveMinutes: Story = { args: { value: { kind: "relative", minutes: 5 } } };

export const LastSixHours: Story = { args: { value: { kind: "relative", minutes: 360 } } };

export const AbsoluteWindow: Story = {
  args: { value: { kind: "absolute", from: "2026-08-15T08:00", to: "2026-08-15T17:00" } },
};

export const Disabled: Story = { args: { value: { kind: "relative", minutes: 60 }, disabled: true } };

// Same live-window decision as the date-only sibling, one rung finer: the MINUTE COUNT is stored,
// never resolved instants, so "Last 5 minutes" still means the last 5 minutes an hour from now.
export const QuickRangeEmitsAMinuteCount: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("dtrange"));
    const quick = await screen.findByTestId("dtrange-quick-360");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);

    await expect(args.onChange).toHaveBeenCalledWith({ kind: "relative", minutes: 360 });
  },
};

export const AbsolutePaneCommitsOnApply: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("dtrange"));

    const from = await screen.findByTestId("dtrange-from");
    await waitFor(() => expect(from).toBeVisible());

    await userEvent.type(from, "2026-08-15T08:00");
    await userEvent.type(await screen.findByTestId("dtrange-to"), "2026-08-15T17:00");

    // Still a draft — typing must not refetch the list behind the popover on every keystroke.
    await expect(args.onChange).not.toHaveBeenCalled();

    await userEvent.click(await screen.findByTestId("dtrange-apply"));

    await expect(args.onChange).toHaveBeenCalledWith({
      kind: "absolute",
      from: "2026-08-15T08:00",
      to: "2026-08-15T17:00",
    });
  },
};

// A TYPED WINDOW IS JAKARTA'S CLOCK (a-table-date-is-short-and-every-time-is-wib, backlog #169): From 15:00 To 18:00
// reads back as 15:00–18:00 WIB on the trigger and resolves to those two WIB seconds, whatever the viewer's zone.
// Before, both ends were the VIEWER's clock. Run as a viewer outside WIB too (STORIES_TZ=UTC / Asia/Makassar).
const FROM_15_WIB = 1_795_161_600n; // 2026-11-20T08:00:00Z
const TO_18_WIB = 1_795_172_400n; // 2026-11-20T11:00:00Z

export const ATypedWindowIsWib: Story = {
  name: "Typed window is WIB",
  render: (args) => {
    const [value, setValue] = useState<DateTimeRange>(ALL_TIMES);
    const window = resolveRange(value);

    return (
      <Stack>
        <DateTimeRangePicker {...args} value={value} onChange={setValue} />
        {/* What a list would filter on — the picker's own resolution. */}
        <Text data-testid="dtrange-sent">{`${window.fromUnix}–${window.toUnix}`}</Text>
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("dtrange"));
    const from = await screen.findByTestId("dtrange-from");
    await waitFor(() => expect(from).toBeVisible());
    await userEvent.type(from, "2026-11-20T15:00", { delay: null });
    await userEvent.type(await screen.findByTestId("dtrange-to"), "2026-11-20T18:00", { delay: null });
    await userEvent.click(await screen.findByTestId("dtrange-apply"));

    // SHOWN: the typed clocks, read back in WIB. SENT: those two WIB seconds.
    const trigger = canvas.getByTestId("dtrange");
    await waitFor(() => expect(trigger).toHaveTextContent(formatUnixDateTime(FROM_15_WIB)));
    await expect(trigger).toHaveTextContent(formatUnixDateTime(TO_18_WIB));
    await expect(canvas.getByTestId("dtrange-sent")).toHaveTextContent(`${FROM_15_WIB}–${TO_18_WIB}`);
  },
};

export const ClearsBackToAllTimes: Story = {
  args: { value: { kind: "relative", minutes: 60 } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("dtrange"));
    const clear = await screen.findByTestId("dtrange-clear");
    await waitFor(() => expect(clear).toBeVisible());
    await userEvent.click(clear);

    await expect(args.onChange).toHaveBeenCalledWith(ALL_TIMES);
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<DateTimeRange>(ALL_TIMES);

    return <DateTimeRangePicker {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("dtrange"));
    const quick = await screen.findByTestId("dtrange-quick-15");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);

    await waitFor(() => expect(canvas.getByTestId("dtrange")).toHaveTextContent(/15/));
  },
};

// A minute count is humanised as the LARGEST WHOLE UNIT — 360 reads "6 hours", not "360 minutes".
// The ladder is stored in minutes so the arithmetic stays in one unit; only the label converts.
export const LabelAndResolveRules: Story = {
  render: () => <p data-testid="rules">See the assertions in this story's play function.</p>,
  play: async () => {
    const t = (key: string, opts?: Record<string, unknown>) => `${key}:${opts?.count}`;

    await expect(relativeLabel(5, t)).toBe("dateTimeRange.lastMinutes:5");
    await expect(relativeLabel(360, t)).toBe("dateTimeRange.lastHours:6");
    await expect(relativeLabel(2880, t)).toBe("dateTimeRange.lastDays:2");

    // A relative window ends at NOW (not at the end of the day — that is the date-only sibling's
    // rule) and starts N minutes before it.
    const now = new Date(2026, 7, 15, 13, 45);
    const window = resolveRange({ kind: "relative", minutes: 15 }, now);
    await expect(window.toUnix).toBe(BigInt(Math.floor(now.getTime() / 1000)));
    await expect(window.fromUnix).toBe(BigInt(Math.floor((now.getTime() - 15 * 60_000) / 1000)));

    // An empty side is an OPEN end — 0n, not the epoch.
    const open = resolveRange({ kind: "absolute", from: "2026-08-15T08:00", to: "" });
    await expect(open.toUnix).toBe(0n);
    await expect(isAllTimes(ALL_TIMES)).toBe(true);
  },
};

// ON A PHONE THE PANEL FITS THE SCREEN (a-date-range-panel-fits-a-phone) — the window over the quick ranges, at the
// screen's width; side by side the panes ran past a phone's edge.
export const OnAPhoneThePanelFitsTheScreen: Story = {
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("dtrange"));
    const panel = await screen.findByTestId("dtrange-panel");
    await waitFor(() => expect(panel).toBeVisible());

    for (const id of ["dtrange-panel", "dtrange-apply", "dtrange-quick-5"]) {
      await expect(screen.getByTestId(id).getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    }
    // Stacked: the quick ranges under the window, not beside it.
    await expect(screen.getByTestId("dtrange-quick-5").getBoundingClientRect().top).toBeGreaterThanOrEqual(
      screen.getByTestId("dtrange-apply").getBoundingClientRect().bottom,
    );
  },
};
