import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import {
  ALL_DATES,
  DateRangePicker,
  type DateRange,
  description,
  isAllDates,
  resolveRange,
} from "./DateRangePicker";

const meta = {
  title: "Components/Date & Time/DateRangePicker",
  component: DateRangePicker,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: ALL_DATES, onChange: fn(), testId: "range" },
} satisfies Meta<typeof DateRangePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const AllDates: Story = {};

export const RelativeWindow: Story = { args: { value: { kind: "relative", days: 7 } } };

export const AbsoluteWindow: Story = {
  args: { value: { kind: "absolute", from: "2026-08-01", to: "2026-08-15" } },
};

export const OpenEnded: Story = {
  args: { value: { kind: "absolute", from: "2026-08-01", to: "" } },
};

export const Disabled: Story = { args: { value: { kind: "relative", days: 30 }, disabled: true } };

// With `fields`, the panel opens on a Date row choosing WHICH timestamp the window filters on (#225), and the
// trigger names it — one control, one panel, picks both the column and the range
// (a-date-type-is-picked-inside-the-range-panel).
export const WithADateType: Story = {
  args: {
    value: { kind: "relative", days: 7 },
    fields: [
      { value: "created", label: "Created" },
      { value: "arrived", label: "Arrived" },
    ],
    field: "created",
    onFieldChange: fn(),
  },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("range")).toHaveTextContent("Created · Last 7 days");

    await userEvent.click(canvas.getByTestId("range"));
    const arrived = await screen.findByTestId("range-field-arrived");
    await waitFor(() => expect(arrived).toBeVisible());
    await userEvent.click(arrived);

    await expect(args.onFieldChange).toHaveBeenCalledWith("arrived");
    // ⚠ PICKING A TYPE KEEPS THE PANEL OPEN — the window is the next thing to answer, so the panel waits for it.
    await expect(screen.getByTestId("range-quick-7")).toBeVisible();
    await expect(args.onChange).not.toHaveBeenCalled();
  },
};

// ON A PHONE THE PANEL FITS THE SCREEN (owner: *"ternyata yang tanggal kepotong di mobile"*,
// a-date-range-panel-fits-a-phone) — stacked: the date types wrap, the quick ranges are a wrapped row over the calendar,
// and nothing runs off the right edge. Side by side the panes were wider than a phone.
export const OnAPhoneThePanelFitsTheScreen: Story = {
  globals: { viewport: { value: "mobile1" } },
  args: {
    value: { kind: "relative", days: 7 },
    fields: [
      { value: "created", label: "Created" },
      { value: "arrived", label: "Arrived" },
      { value: "accepted", label: "Accepted" },
      { value: "lost", label: "Lost" },
      { value: "cancelled", label: "Cancelled" },
    ],
    field: "created",
    onFieldChange: fn(),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("range"));
    const panel = await screen.findByTestId("range-panel");
    await waitFor(() => expect(panel).toBeVisible());

    const edge = window.innerWidth;
    for (const id of ["range-panel", "range-field-cancelled", "range-quick-12m", "range-apply"]) {
      await expect(screen.getByTestId(id).getBoundingClientRect().right).toBeLessThanOrEqual(edge);
    }
    // The quick ranges sit over the calendar, not beside it.
    await expect(screen.getByTestId("range-quick-1").getBoundingClientRect().bottom).toBeLessThanOrEqual(
      screen.getByTestId("range-apply").getBoundingClientRect().top,
    );
  },
};

// ON A PHONE, A DRAWER FROM THE BOTTOM (sheetOnPhone, a-phone-filter-opens-from-the-bottom) — the same panel, stacked, in
// a drawer at the screen's foot; a quick range picks and closes it. Without the flag a phone keeps the popover above.
export const OnAPhoneASheetFromTheBottom: Story = {
  name: "On a phone, a sheet from the bottom",
  globals: { viewport: { value: "mobile1" } },
  args: { sheetOnPhone: true },
  play: async ({ args, canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("range"));
    const panel = await screen.findByTestId("range-panel");
    await waitFor(() => expect(panel).toBeVisible());

    // A drawer: a dialog, its foot on the screen's foot, at the screen's width.
    await expect(panel).toHaveAttribute("role", "dialog");
    await expect(Math.round(panel.getBoundingClientRect().bottom)).toBe(window.innerHeight);
    await expect(Math.round(panel.getBoundingClientRect().width)).toBe(window.innerWidth);

    await userEvent.click(screen.getByTestId("range-quick-7"));
    await expect(args.onChange).toHaveBeenLastCalledWith({ kind: "relative", days: 7 });
    await waitFor(() => expect(screen.queryByTestId("range-panel")).toBeNull());
  },
};

// One date type is SHOWN, not offered: the trigger and the panel name it, and there is no radio to pick.
export const WithOneDateType: Story = {
  args: {
    value: { kind: "relative", months: 1 },
    fields: [{ value: "moved", label: "Last moved" }],
    field: "moved",
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("range")).toHaveTextContent("Last moved · Last 1 month");

    await userEvent.click(canvas.getByTestId("range"));
    const field = await screen.findByTestId("range-field");
    await waitFor(() => expect(field).toBeVisible());
    await expect(field).toHaveTextContent("Last moved");
    await expect(screen.queryByRole("radio")).toBeNull();
  },
};

// A date type the screen offers but cannot filter on yet carries its ⚠ beside its label, inside the pill.
export const ADateTypeCanCarryAMark: Story = {
  args: {
    value: ALL_DATES,
    fields: [
      { value: "created", label: "Created" },
      { value: "shipped", label: "Shipped", mark: <span data-testid="shipped-mark">⚠</span> },
    ],
    field: "created",
    onFieldChange: fn(),
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByTestId("range"));
    const shipped = await screen.findByTestId("range-field-shipped");
    await waitFor(() => expect(shipped).toBeVisible());
    await expect(within(shipped).getByTestId("shipped-mark")).toBeInTheDocument();
  },
};

// ⚠ THE DESIGN DECISION THIS PINS: a relative range is stored as the NUMBER OF DAYS, never as
// resolved dates. That is what keeps the window LIVE — reopen the screen tomorrow and "Last 7 days"
// still means the last 7 days, not the 7 days that were current when it was picked.
export const QuickRangeEmitsADayCountNotDates: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("range"));
    const quick = await screen.findByTestId("range-quick-7");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);

    await expect(args.onChange).toHaveBeenCalledWith({ kind: "relative", days: 7 });
  },
};

// A filter must be able to return to "no bound" — otherwise the first date somebody picks is
// permanent for the rest of the session.
export const ClearsBackToAllDates: Story = {
  args: { value: { kind: "relative", days: 7 } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("range"));
    const clear = await screen.findByTestId("range-clear");
    await waitFor(() => expect(clear).toBeVisible());
    await userEvent.click(clear);

    await expect(args.onChange).toHaveBeenCalledWith(ALL_DATES);
  },
};

// The absolute pane is a DRAFT: picking days must not fire onChange on every click, only on Apply.
// Otherwise every intermediate half-range would refetch the list behind the popover.
export const AbsolutePaneCommitsOnApply: Story = {
  // The seeded value pins which month the calendar opens on — it is derived from the selection, so
  // a story starting at ALL_DATES would open on whatever month the test runs in and the hardcoded
  // day ids would rot. The first click re-anchors regardless, so nothing is weakened.
  args: { value: { kind: "absolute", from: "2026-08-01", to: "" } },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("range"));

    const day = await screen.findByTestId("range-day-2026-08-10");
    await waitFor(() => expect(day).toBeVisible());
    await userEvent.click(day);
    await userEvent.click(await screen.findByTestId("range-day-2026-08-14"));

    // Nothing committed yet.
    await expect(args.onChange).not.toHaveBeenCalled();

    await userEvent.click(await screen.findByTestId("range-apply"));

    await expect(args.onChange).toHaveBeenCalledWith({
      kind: "absolute",
      from: "2026-08-10",
      to: "2026-08-14",
    });
  },
};

export const Interactive: Story = {
  render: (args) => {
    const [value, setValue] = useState<DateRange>(ALL_DATES);

    return <DateRangePicker {...args} value={value} onChange={setValue} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("range"));
    const quick = await screen.findByTestId("range-quick-3m");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);

    await waitFor(() => expect(canvas.getByTestId("range")).toHaveTextContent("Last 3 months"));
  },
};

// `resolveRange` is what a caller turns the value into for an RPC, so its edges are pinned directly:
// 0n is an OPEN end on either side, and a relative window spans whole JAKARTA days (backlog #37) — every instant below
// is written in WIB, so the story reads the same on a runner in any zone (lib/jakartaDay.test.ts runs the zones).
const wib = (iso: string): Date => new Date(`${iso}+07:00`);
const wibUnix = (iso: string): bigint => BigInt(Math.floor(wib(iso).getTime() / 1000));

export const ResolveRangeRules: Story = {
  render: () => <p data-testid="resolve">See the assertions in this story's play function.</p>,
  play: async () => {
    const now = wib("2026-08-15T13:45:00"); // 15 Aug 2026, 13:45 WIB

    // "Today" is N=1: the start of today through the end of today, in WIB.
    const today = resolveRange({ kind: "relative", days: 1 }, now);
    await expect(today.fromUnix).toBe(wibUnix("2026-08-15T00:00:00"));
    await expect(today.toUnix).toBe(wibUnix("2026-08-15T23:59:59"));

    // 00:30 WIB is still the day before on a UTC clock — Jakarta's today has already turned.
    await expect(resolveRange({ kind: "relative", days: 1 }, wib("2026-08-16T00:30:00")).fromUnix).toBe(
      wibUnix("2026-08-16T00:00:00"),
    );

    // A 7-day window starts 6 days back — inclusive of today, not 7 days before it.
    const week = resolveRange({ kind: "relative", days: 7 }, now);
    await expect(week.fromUnix).toBe(wibUnix("2026-08-09T00:00:00"));

    // MONTHS ARE THE CALENDAR'S (the-quick-ranges-are-days-then-months-then-years): a month back on 15 Aug starts on
    // 16 Jul — the day after the same date — and a year (twelve months) on 16 Aug 2025.
    const month = resolveRange({ kind: "relative", months: 1 }, now);
    await expect(month.fromUnix).toBe(wibUnix("2026-07-16T00:00:00"));
    await expect(month.toUnix).toBe(today.toUnix);
    const year = resolveRange({ kind: "relative", months: 12 }, now);
    await expect(year.fromUnix).toBe(wibUnix("2025-08-16T00:00:00"));
    // A month back from the 31st lands on the shorter month's last day: 31 Mar − 1 month is 28 Feb, so the window
    // starts on 1 Mar — never on 3 Mar, where an unclamped Feb 31 would overflow to.
    const endOfMarch = resolveRange({ kind: "relative", months: 1 }, wib("2026-03-31T09:00:00"));
    await expect(endOfMarch.fromUnix).toBe(wibUnix("2026-03-01T00:00:00"));

    // An empty side is an OPEN end — 0n, not the epoch.
    const openEnded = resolveRange({ kind: "absolute", from: "2026-08-01", to: "" });
    await expect(openEnded.fromUnix).toBe(wibUnix("2026-08-01T00:00:00"));
    await expect(openEnded.toUnix).toBe(0n);

    const all = resolveRange(ALL_DATES);
    await expect(all.fromUnix).toBe(0n);
    await expect(all.toUnix).toBe(0n);
    await expect(isAllDates(ALL_DATES)).toBe(true);
    await expect(isAllDates({ kind: "relative", days: 7 })).toBe(false);
  },
};
