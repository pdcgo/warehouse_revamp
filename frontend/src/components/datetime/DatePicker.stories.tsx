import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field } from "@chakra-ui/react";
import { expect, fn, screen, waitFor, within } from "storybook/test";

import { JAKARTA_AHEAD_OF_UTC, JAKARTA_BEHIND_MAKASSAR, moveTheClock } from "../../../.storybook/heldClock";
import { userEvent } from "../../lib/userEventStory";
import { DatePicker, dateInputToUnix, description, unixToDateInput } from "./DatePicker";

const meta = {
  title: "Components/Date & Time/DatePicker",
  component: DatePicker,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: "", onChange: fn(), testId: "date" },
} satisfies Meta<typeof DatePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One day in the open calendar, by the date it carries. */
function dayCell(content: HTMLElement, date: string): HTMLElement {
  return content.querySelector<HTMLElement>(
    `[data-part="table-cell-trigger"][data-value="${date}"]`,
  )!;
}

export const Empty: Story = {};

// TODAY IS JAKARTA'S (a-table-date-is-short-and-every-time-is-wib, #167): a day's calendar marks — and, empty, opens on —
// Jakarta's today, never UTC's (the picker's own default) nor the viewer's. The clock is moved before the picker mounts
// (.storybook/heldClock.ts): at 00:30 WIB on 30 Nov UTC is still on the 29th — that one fails on any machine — and at
// 23:30 WIB on the 29th Makassar is on the 30th, which fails under STORIES_TZ=Asia/Makassar.
async function expectTodayMarked(canvasElement: HTMLElement, day: string) {
  await userEvent.click(within(canvasElement).getByTestId("date"));
  const content = await screen.findByTestId("date-content");
  await waitFor(() => expect(content).toBeVisible());

  const today = content.querySelectorAll('[data-part="table-cell-trigger"][data-today]');
  await expect(today).toHaveLength(1);
  await expect(today[0]).toHaveAttribute("data-value", day);
  await expect(today[0]).not.toHaveAttribute("data-outside-range");
}

export const TodayIsJakartasNotUtcs: Story = {
  name: "Today is Jakarta's, not UTC's",
  beforeEach: () => moveTheClock(JAKARTA_AHEAD_OF_UTC.at),
  play: async ({ canvasElement }) => expectTodayMarked(canvasElement, JAKARTA_AHEAD_OF_UTC.jakartaDay),
};

export const TodayIsJakartasNotMakassars: Story = {
  name: "Today is Jakarta's, not Makassar's",
  beforeEach: () => moveTheClock(JAKARTA_BEHIND_MAKASSAR.at),
  play: async ({ canvasElement }) => expectTodayMarked(canvasElement, JAKARTA_BEHIND_MAKASSAR.jakartaDay),
};

// …AND WITH A TIME ROW TOO (backlog #169): the value is then a Jakarta wall clock, so the calendar's today is Jakarta's
// as well. Before, a time row left the picker on its UTC default, which at 00:30 WIB still marked yesterday.
export const WithATimeTodayIsJakartasNotUtcs: Story = {
  name: "With a time, Jakarta's today (UTC)",
  args: { withTime: true },
  beforeEach: () => moveTheClock(JAKARTA_AHEAD_OF_UTC.at),
  play: async ({ canvasElement }) => expectTodayMarked(canvasElement, JAKARTA_AHEAD_OF_UTC.jakartaDay),
};

export const WithATimeTodayIsJakartasNotMakassars: Story = {
  name: "With a time, Jakarta's today (Makassar)",
  args: { withTime: true },
  beforeEach: () => moveTheClock(JAKARTA_BEHIND_MAKASSAR.at),
  play: async ({ canvasElement }) => expectTodayMarked(canvasElement, JAKARTA_BEHIND_MAKASSAR.jakartaDay),
};

export const WithValue: Story = { args: { value: "2026-08-15" } };

export const Clearable: Story = { args: { value: "2026-08-15", clearable: true } };

export const Bounded: Story = {
  args: { value: "2026-08-15", min: "2026-08-01", max: "2026-08-31" },
};

export const Disabled: Story = { args: { value: "2026-08-15", disabled: true } };

// The trigger is a BUTTON, and it says what is chosen in the app's own date format — so a date reads
// the same here as in the table the record lands in.
export const InsideAField: Story = {
  render: (args) => {
    const [value, setValue] = useState("2026-08-15");

    return (
      <Field.Root required w="64">
        <Field.Label>
          Arrival date <Field.RequiredIndicator />
        </Field.Label>
        <DatePicker {...args} value={value} onChange={setValue} clearable />
      </Field.Root>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const trigger = canvas.getByTestId("date");
    await expect(trigger.tagName).toBe("BUTTON");
    await expect(trigger).toHaveTextContent("2026");
  },
};

// ⚠ THE CALENDAR IS THE POINT OF THE REWRITE: picking a day emits the `yyyy-mm-dd` string the whole
// family passes around, so nothing downstream learns a calendar library. It also PORTALS, which is
// why the day is looked for on `screen` rather than in the canvas.
export const PickingADayEmitsTheIsoString: Story = {
  args: { value: "2026-08-15", clearable: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("date"));

    const content = await screen.findByTestId("date-content");
    await waitFor(() => expect(content).toBeVisible());

    // ⚠ BY `data-value`, NOT BY THE TEXT "20". A day cell's accessible name is the whole date
    // ("Thursday, August 20, 2026") and its text is shared with the 20th of any month the calendar
    // might be showing — the date it carries is the only unambiguous handle.
    await userEvent.click(dayCell(content, "2026-08-20"));

    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith("2026-08-20"));
  },
};

// ⚠ AND A TIME, WHEN ASKED FOR ONE. `withTime` is what `DateTimePicker` is: the value grows its
// `Thh:mm` tail and the popover grows a time input — one calendar, two value shapes.
/**
 * THE CHOSEN DAY IS IN THE MAIN TONE — ROSE (owner, `a-chosen-option-is-in-the-main-tone`). Set on the calendar's
 * CONTENT in theme.ts, because the calendar portals out of the root and a palette is inherited down the DOM.
 */
export const TheChosenDayIsInTheMainTone: Story = {
  args: { value: "2026-08-15" },
  play: async () => {
    await userEvent.click(screen.getByTestId("date"));
    const content = await screen.findByTestId("date-content");
    await waitFor(() => expect(content).toBeVisible());

    const chosen = dayCell(content, "2026-08-15");
    await expect(chosen).toHaveAttribute("data-selected");
    await expect(getComputedStyle(chosen).backgroundColor).toBe("rgb(225, 29, 72)");
  },
};

export const WithTimeHoldsTheClockToo: Story = {
  args: { value: "2026-08-15T09:30", withTime: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("date"));

    const content = await screen.findByTestId("date-content");
    await waitFor(() => expect(content).toBeVisible());

    const time = within(content).getByTestId("date-time");
    await expect(time).toHaveValue("09:30");

    // The DAY changes, the clock it was already carrying does not.
    await userEvent.click(dayCell(content, "2026-08-20"));
    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith("2026-08-20T09:30"));
  },
};

// The clear button only appears once there IS something to clear — and never while disabled, where
// it would offer an edit the field is refusing.
export const ClearOnlyShowsWhenSet: Story = {
  args: { value: "", clearable: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("date-clear")).toBeNull();
  },
};

export const ClearEmitsTheEmptyString: Story = {
  args: { value: "2026-08-15", clearable: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("date-clear"));

    // "" is the unset sentinel throughout the picker family — not null, not undefined.
    await expect(args.onChange).toHaveBeenCalledWith("");
  },
};

// The unit convention the whole picker family shares: seconds, JAKARTA days, and 0 = unset. It is
// re-exported from the picker so a caller imports the control and its converter from one place.
//
// ⚠ `atEndOfDay` is REQUIRED, and it is not a formatting detail. A calendar date is a whole day, but
// a range bound is an instant — so the same "2026-08-15" means 00:00:00 as a lower bound and
// 23:59:59 as an upper one. Pass `false` on both ends of a range and every record made later that
// day falls outside it, which reads as data going missing rather than as an off-by-one.
export const UnitConversion: Story = {
  render: () => {
    const iso = "2026-08-15";

    return (
      <dl data-testid="conv">
        <dt>dateInputToUnix("{iso}", false) — a lower bound</dt>
        <dd>{dateInputToUnix(iso, false).toString()}</dd>
        <dt>dateInputToUnix("{iso}", true) — an upper bound</dt>
        <dd>{dateInputToUnix(iso, true).toString()}</dd>
        <dt>unixToDateInput(either)</dt>
        <dd>{unixToDateInput(dateInputToUnix(iso, true))}</dd>
        <dt>unixToDateInput(0n)</dt>
        <dd>{JSON.stringify(unixToDateInput(0n))}</dd>
      </dl>
    );
  },
  play: async () => {
    const start = dateInputToUnix("2026-08-15", false);
    const end = dateInputToUnix("2026-08-15", true);

    // One calendar date, two instants — a whole day apart, less a second.
    await expect(end - start).toBe(86_399n);

    // Either way it round-trips back to the same date a person sees.
    await expect(unixToDateInput(start)).toBe("2026-08-15");
    await expect(unixToDateInput(end)).toBe("2026-08-15");

    // 0 is UNSET, not the epoch.
    await expect(unixToDateInput(0n)).toBe("");
    await expect(dateInputToUnix("", false)).toBe(0n);
  },
};
