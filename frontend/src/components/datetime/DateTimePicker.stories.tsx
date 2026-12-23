import { useState } from "react";

import type { Meta, StoryObj } from "@storybook/react-vite";
import { Field, Stack, Text } from "@chakra-ui/react";
import { expect, fireEvent, fn, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { escapeFrom, layerHears } from "../chrome/layerStory";
import {
  DateTimePicker,
  dateTimeInputToUnix,
  description,
  unixToDateTimeInput,
} from "./DateTimePicker";
import { formatUnixDateTime } from "../../lib/datetime";

const meta = {
  title: "Components/Date & Time/DateTimePicker",
  component: DateTimePicker,
  parameters: {
    docs: { description: { component: description } },
  },
  args: { value: "", onChange: fn(), testId: "datetime" },
} satisfies Meta<typeof DateTimePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const WithValue: Story = { args: { value: "2026-08-15T09:30" } };

export const Clearable: Story = { args: { value: "2026-08-15T09:30", clearable: true } };

export const Disabled: Story = { args: { value: "2026-08-15T09:30", disabled: true } };

export const InsideAField: Story = {
  render: (args) => {
    const [value, setValue] = useState("2026-08-15T09:30");

    return (
      <Field.Root w="72">
        <Field.Label>Received at</Field.Label>
        <DateTimePicker {...args} value={value} onChange={setValue} clearable />
        <Field.HelperText>Minute precision, Jakarta time.</Field.HelperText>
      </Field.Root>
    );
  },
};

export const ClearEmitsTheEmptyString: Story = {
  args: { value: "2026-08-15T09:30", clearable: true },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("datetime-clear"));

    await expect(args.onChange).toHaveBeenCalledWith("");
  },
};

// ⚠ JAKARTA TIME, never the viewer's and never UTC (a-table-date-is-short-and-every-time-is-wib, backlog #169). A
// warehouse records "the lorry came at 09:30", and 09:30 has to keep meaning 09:30 WIB on every machine that reads or
// writes it — 02:30 UTC, written as the seconds rather than computed by the helper under test.
export const UnitConversionIsJakartaTime: Story = {
  render: () => {
    const iso = "2026-08-15T09:30";
    const unix = dateTimeInputToUnix(iso);

    return (
      <dl data-testid="conv">
        <dt>dateTimeInputToUnix("{iso}")</dt>
        <dd>{unix.toString()}</dd>
        <dt>round trip</dt>
        <dd>{unixToDateTimeInput(unix)}</dd>
        <dt>unixToDateTimeInput(0n)</dt>
        <dd>{JSON.stringify(unixToDateTimeInput(0n))}</dd>
      </dl>
    );
  },
  play: async () => {
    await expect(dateTimeInputToUnix("2026-08-15T09:30")).toBe(1_786_761_000n);
    await expect(unixToDateTimeInput(1_786_761_000n)).toBe("2026-08-15T09:30");
    await expect(unixToDateTimeInput(dateTimeInputToUnix("2026-08-15T09:30"))).toBe("2026-08-15T09:30");
    // 0 is UNSET, not the epoch.
    await expect(unixToDateTimeInput(0n)).toBe("");
    await expect(dateTimeInputToUnix("")).toBe(0n);
  },
};

// A TYPED 15:00 IS 15:00 WIB (a-table-date-is-short-and-every-time-is-wib, backlog #169): the button reads back what was
// typed, and the value is 15:00 WIB's unix second — whatever the viewer's zone. Before, the clock was the VIEWER's: a
// laptop on UTC typed 15:00 and the button read 22:00; a CS in Makassar's 15:00 was 14:00 WIB. On this WIB machine
// the two agree, so the story is also run as those viewers (STORIES_TZ=UTC / STORIES_TZ=Asia/Makassar,
// vitest.config.ts).
const AT_15_WIB = 1_795_161_600n; // 2026-11-20T08:00:00Z

export const ATypedClockIsWib: Story = {
  name: "Typed 15:00 is WIB",
  render: (args) => {
    const [value, setValue] = useState("2026-11-20T09:30");

    return (
      <Stack w="72">
        <DateTimePicker {...args} value={value} onChange={setValue} />
        {/* What a caller sends for it — the field's own conversion. */}
        <Text data-testid="datetime-sent">{dateTimeInputToUnix(value).toString()}</Text>
      </Stack>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("datetime"));
    const content = await screen.findByTestId("datetime-content");
    // Typed once the popover hears (layerHears): the focus it moves in a frame after it opens took keys from the time
    // row, and an Esc before its layer armed went to the page — red under the batched late-frame probe (#409).
    await layerHears(content);

    const time = within(content).getByTestId<HTMLInputElement>("datetime-time");
    await userEvent.type(time, "15:00", { initialSelectionStart: 0, initialSelectionEnd: time.value.length });
    await waitFor(() => expect(time).toHaveValue("15:00"));
    await escapeFrom(content);

    // SHOWN: 15:00, read back in WIB. SENT: 15:00 WIB's second.
    await waitFor(() => expect(canvas.getByTestId("datetime")).toHaveTextContent(formatUnixDateTime(AT_15_WIB)));
    await expect(canvas.getByTestId("datetime-sent")).toHaveTextContent(AT_15_WIB.toString());
  },
};

// ⚠ THE CLOCK LIVES IN THE POPOVER NOW, under the calendar — not in a second native field beside it.
// That is the whole difference between this component and `DatePicker`: one flag, one extra row, and
// a value that grows its `Thh:mm` tail. Typing a time keeps the day that was already chosen.
export const TheTimeRowIsUnderTheCalendar: Story = {
  args: { value: "2026-08-15T09:30" },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(canvas.getByTestId("datetime"));

    const content = await screen.findByTestId("datetime-content");
    await waitFor(() => expect(content).toBeVisible());

    const time = within(content).getByTestId("datetime-time");
    await expect(time).toHaveValue("09:30");

    // `fireEvent`, not `type`: the value is pinned by the story's args, so a controlled input would
    // fight every keystroke and emit half-typed times on the way.
    fireEvent.change(time, { target: { value: "14:05" } });

    await waitFor(() => expect(args.onChange).toHaveBeenCalledWith("2026-08-15T14:05"));
  },
};
