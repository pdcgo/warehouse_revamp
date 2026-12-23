import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { orderDrafts } from "../../../../.storybook/fixtures";
import { JAKARTA_AHEAD_OF_UTC, JAKARTA_BEHIND_MAKASSAR, moveTheClock } from "../../../../.storybook/heldClock";
import type { SplitDay } from "../../../../.storybook/heldClock";
import { orderClient } from "../../../api/clients";
import { formatUnixDateTime } from "../../../lib/datetime";
import { addDays } from "../../../lib/jakartaDay";
import { userEvent } from "../../../lib/userEventStory";
import {
  ORDER_CREATE_META,
  RoutedFromDraft202,
  asMelatiWithMaps,
  calendarOpened,
  closeCalendar,
  fillPlaceableOrder,
  mapDraftLines,
  submitPastTheChecks,
} from "./kit";

// ORDER CREATE — THE TWO DATES, the marketplace's order date and its ship-by deadline, each with its clock: every one is
// JAKARTA TIME (a-table-date-is-short-and-every-time-is-wib, backlog #169). A typed 15:00 is 15:00 WIB — the button
// reads it back as 15:00 and the order carries 15:00 WIB's unix second, whatever the viewer's machine says — and the
// calendars' limits are Jakarta's day.
//
// ⚠ ONLY A VIEWER OUTSIDE WIB CAN FAIL THESE, and the machine they are written on is in WIB. So they are also run AS
// those viewers — `STORIES_TZ=UTC` and `STORIES_TZ=Asia/Makassar npx vitest run --project=storybook <this file>`
// (vitest.config.ts): before #169 the typed clock was the VIEWER's, so a laptop on UTC typed 15:00 and the button read
// 22:00 (the order carried 22:00 WIB), and a CS in Makassar's 15:00 went out as 14:00 WIB.

const meta = {
  title: "Pages/Selling/Orders/Form/Dates",
  ...ORDER_CREATE_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// The clock these stories hold: 17:00 WIB on 20 Nov 2026, so the order date's day is the 20th and 15:00 is behind us.
const HELD = "2026-11-20T10:00:00Z";
// 15:00 WIB on 20 Nov — 08:00 UTC — and on 21 Nov. Written as the seconds, not computed: the helpers that compute them
// are what these stories check.
const ORDER_AT_15_WIB = 1_795_161_600n;
const DEADLINE_AT_15_WIB = 1_795_248_000n;

// What OrderCreate was sent — the RPC's own request, recorded on its way through to the stub.
let sent: Array<Parameters<typeof orderClient.orderCreate>[0]> = [];

function recordTheOrderSent() {
  sent = [];
  const real = orderClient.orderCreate.bind(orderClient);
  const spy = spyOn(orderClient, "orderCreate").mockImplementation(async (req, options) => {
    sent.push(req);
    return real(req, options);
  });

  return () => spy.mockRestore();
}

/** The clock held and the request recorded, both put back after the story. */
function heldAndRecorded(at: string) {
  return () => {
    const clockBack = moveTheClock(at);
    const recordBack = recordTheOrderSent();

    return () => {
      recordBack();
      clockBack();
    };
  };
}

/** One day in an open calendar, by the date it carries. */
function dayCell(content: HTMLElement, day: string): HTMLElement {
  const cell = content.querySelector<HTMLElement>(`[data-part="table-cell-trigger"][data-value="${day}"]`);
  if (!cell) throw new Error(`no calendar cell for ${day}`);

  return cell;
}

/**
 * Opens a date-and-time field's calendar and hands back its popover — once it has opened (kit.tsx's `calendarOpened`):
 * zag moves the focus onto a day a frame after the calendar opens, so a time typed before that frame lost its keys to
 * the day and the row kept 00:00 (*Order date typed in WIB*, #411).
 */
async function openThePicker(canvasElement: HTMLElement, testId: string): Promise<HTMLElement> {
  await userEvent.click(within(canvasElement).getByTestId(testId));
  const content = await screen.findByTestId(`${testId}-content`);
  await calendarOpened(content);

  return content;
}

/**
 * Types a clock into the open picker's time row — over whatever it held — the way a person does: once the row takes
 * keys. It is off until the field holds a day, and the day just clicked turns it on a render later; typed before that
 * render, the keys went nowhere and the row kept 00:00 (*Deadline typed in WIB*, #411 — with React's scheduled renders
 * 30 or 60 ms late).
 */
async function typeTheTime(content: HTMLElement, testId: string, time: string) {
  const field = within(content).getByTestId<HTMLInputElement>(`${testId}-time`);
  await waitFor(() => expect(field).toBeEnabled());
  await userEvent.type(field, time, { initialSelectionStart: 0, initialSelectionEnd: field.value.length });
  await waitFor(() => expect(field).toHaveValue(time));
}

async function placeTheOrder(create: HTMLElement) {
  await submitPastTheChecks(create);
  await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument());
  await expect(sent).toHaveLength(1);
}

// THE ORDER DATE, TYPED: today picked off the calendar, 15:00 typed into its time row. The button reads 15:00 WIB, and
// OrderCreate carries 15:00 WIB's second.
export const TheOrderDateIsTypedInWib: Story = {
  name: "Order date typed in WIB",
  beforeEach: heldAndRecorded(HELD),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const create = await fillPlaceableOrder(canvasElement, "SP-WIB-0001");

    const content = await openThePicker(canvasElement, "order-create-order-date");
    await typeTheTime(content, "order-create-order-date", "15:00");
    await closeCalendar(content);

    // SHOWN: the typed clock, read back in WIB.
    await waitFor(() =>
      expect(canvas.getByTestId("order-create-order-date")).toHaveTextContent(formatUnixDateTime(ORDER_AT_15_WIB)),
    );

    // SENT: 15:00 WIB's second, whatever the viewer's zone.
    await placeTheOrder(create);
    await expect(sent[0]?.platformCreatedAtUnix).toBe(ORDER_AT_15_WIB);
    await expect(sent[0]?.platformShipmentDeadlineUnix).toBe(0n);
  },
};

// THE DEADLINE, TYPED: tomorrow picked, 15:00 typed. The same — 15:00 WIB on the button and on the wire.
export const TheDeadlineIsTypedInWib: Story = {
  name: "Deadline typed in WIB",
  beforeEach: heldAndRecorded(HELD),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const create = await fillPlaceableOrder(canvasElement, "SP-WIB-0002");

    const content = await openThePicker(canvasElement, "order-create-deadline");
    await userEvent.click(dayCell(content, "2026-11-21"));
    await typeTheTime(content, "order-create-deadline", "15:00");
    await closeCalendar(content);

    await waitFor(() =>
      expect(canvas.getByTestId("order-create-deadline")).toHaveTextContent(formatUnixDateTime(DEADLINE_AT_15_WIB)),
    );

    await placeTheOrder(create);
    await expect(sent[0]?.platformShipmentDeadlineUnix).toBe(DEADLINE_AT_15_WIB);
  },
};

// A DRAFT'S DATES OPEN ON THEIR WIB CLOCK — the app pushed 15:00 WIB for both (draft 202, patched for this story): the
// time rows read 15:00 and the buttons 15:00 WIB on any machine, and placing it untouched sends the same two seconds
// back. Before, the field held the VIEWER's clock of that instant (08:00 on a laptop on UTC).
export const ADraftsDatesOpenOnTheirWibClock: Story = {
  name: "Draft dates open in WIB",
  render: () => <RoutedFromDraft202 />,
  beforeEach: () => {
    const draft = orderDrafts.find((d) => d.id === 202n)!;
    const was = { created: draft.platformCreatedAtUnix, deadline: draft.platformShipmentDeadlineUnix };
    draft.platformCreatedAtUnix = ORDER_AT_15_WIB;
    draft.platformShipmentDeadlineUnix = DEADLINE_AT_15_WIB;
    asMelatiWithMaps();
    const back = heldAndRecorded(HELD)();

    return () => {
      back();
      draft.platformCreatedAtUnix = was.created;
      draft.platformShipmentDeadlineUnix = was.deadline;
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("order-create-customer-name")).toHaveValue("Pak Mamat"), {
      timeout: 4000,
    });

    for (const [testId, at] of [
      ["order-create-order-date", ORDER_AT_15_WIB],
      ["order-create-deadline", DEADLINE_AT_15_WIB],
    ] as const) {
      await waitFor(() => expect(canvas.getByTestId(testId)).toHaveTextContent(formatUnixDateTime(at)));
      const content = await openThePicker(canvasElement, testId);
      await expect(within(content).getByTestId(`${testId}-time`)).toHaveValue("15:00");
      await closeCalendar(content);
    }

    await mapDraftLines(canvasElement);
    const create = canvas.getByTestId("order-create-save");
    await waitFor(() => expect(create).toBeEnabled(), { timeout: 4000 });
    await placeTheOrder(create);
    await expect(sent[0]?.platformCreatedAtUnix).toBe(ORDER_AT_15_WIB);
    await expect(sent[0]?.platformShipmentDeadlineUnix).toBe(DEADLINE_AT_15_WIB);
  },
};

// THE LIMITS ARE JAKARTA'S DAY — the order date no later than today (never in the future), the deadline no earlier
// (never in the past) — at a clock where the viewer's day is not Jakarta's (.storybook/heldClock.ts). At 00:30 WIB on
// 30 Nov a UTC viewer is still on the 29th: before, the order date refused Jakarta's today and the deadline offered
// Jakarta's yesterday. At 23:30 WIB on the 29th a Makassar viewer is on the 30th: the order date offered Jakarta's
// tomorrow and the deadline refused Jakarta's today.
async function expectTheLimitsOnJakartasDay(canvasElement: HTMLElement, { jakartaDay }: SplitDay) {
  await waitFor(() => expect(within(canvasElement).getByTestId("order-create-order-date")).toBeEnabled());

  const orderDate = await openThePicker(canvasElement, "order-create-order-date");
  await expect(dayCell(orderDate, jakartaDay)).not.toHaveAttribute("data-disabled");
  await expect(dayCell(orderDate, addDays(jakartaDay, 1))).toHaveAttribute("data-disabled");
  await closeCalendar(orderDate);

  const deadline = await openThePicker(canvasElement, "order-create-deadline");
  await expect(dayCell(deadline, addDays(jakartaDay, -1))).toHaveAttribute("data-disabled");
  await expect(dayCell(deadline, jakartaDay)).not.toHaveAttribute("data-disabled");
}

export const TheLimitsAreJakartasDayUtcBehind: Story = {
  name: "Limits on Jakarta's day (UTC)",
  beforeEach: () => moveTheClock(JAKARTA_AHEAD_OF_UTC.at),
  play: async ({ canvasElement }) => expectTheLimitsOnJakartasDay(canvasElement, JAKARTA_AHEAD_OF_UTC),
};

export const TheLimitsAreJakartasDayMakassarAhead: Story = {
  name: "Limits on Jakarta's day (Makassar)",
  beforeEach: () => moveTheClock(JAKARTA_BEHIND_MAKASSAR.at),
  play: async ({ canvasElement }) => expectTheLimitsOnJakartasDay(canvasElement, JAKARTA_BEHIND_MAKASSAR),
};
