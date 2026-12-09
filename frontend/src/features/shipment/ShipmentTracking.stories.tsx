import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { TrackingChip, TrackingTrail, trackingReadTime } from "./ShipmentTracking";
import type { TrackingEvent, TrackingRead } from "./tracking";

// THE TRACKING CHIP AND TRAIL, EVERY STATE ON ITS OWN (the-biteship-tracking-design-is-accepted) — the pieces the order
// pages draw (Pages/Order/OrderDetailPage/Tracking reads them through the stub), pinned here with the read handed in:
//
//   chip    in transit blue · delivered green · returned red · cancelled and disposed grey (the decision's ⚠ my-spec
//           rows) — `<status> · <time>`; no chip without a status
//   trail   the rail newest first + *Read … from Biteship*; a kept copy after a failed lookup: ⚠ *showing the data from*
//   lines   not trackable (with / without the courier's ↗), not found yet, failed with nothing kept
//   time    the read line's clock alone today, the day and the clock before today

const now = BigInt(Math.floor(Date.now() / 1000));
const minutesAgo = (m: number) => now - BigInt(m * 60);

const TRAIL: TrackingEvent[] = [
  { at: minutesAgo(180), status: "in_transit", note: "Berangkat dari gudang sortir JNE Bekasi menuju Bandung" },
  { at: minutesAgo(840), status: "in_transit", note: "Diproses di gudang sortir JNE Bekasi" },
  { at: minutesAgo(1160), status: "picked", note: "Paket diterima di JNE Cikarang" },
];

const tracked = (status: string, history: TrackingEvent[] = TRAIL, stale = false, readAt = minutesAgo(10)): TrackingRead => ({
  kind: "trail",
  status,
  history: history.map((e, i) => (i === 0 ? { ...e, status } : e)),
  readAt,
  stale,
});

function Both({ read, href = null }: { read: TrackingRead; href?: string | null }) {
  return (
    <Stack gap="4" maxW="lg">
      <div data-testid="chip-slot">
        <TrackingChip read={read} />
      </div>
      <TrackingTrail read={read} trackingHref={href} testId="trail" />
    </Stack>
  );
}

const meta = {
  title: "Features/Shipment/Tracking",
  component: Both,
  args: { read: tracked("in_transit") },
} satisfies Meta<typeof Both>;

export default meta;
type Story = StoryObj<typeof meta>;

/** IN TRANSIT — a blue chip with the newest event's time, the rail newest first, and the *Read* line. */
export const InTransit: Story = {
  name: "In transit",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const chip = canvas.getByTestId("tracking-chip");

    await expect(chip).toHaveAttribute("data-status", "in_transit");
    await expect(chip.textContent).toMatch(/^In transit · /);
    await expect(getComputedStyle(chip).backgroundColor).not.toBe(getComputedStyle(canvasElement).backgroundColor);
    await expect(canvas.getAllByTestId(/^trail-event-/)).toHaveLength(3);
    await expect(canvas.getByTestId("trail-event-0")).toHaveTextContent("In transit");
    await expect(canvas.getByTestId("trail-read")).toHaveTextContent(/^Read .+ from Biteship$/);
  },
};

/** The chip's colour by status — the order status badge's way: a categorical colour per kind of answer. */
export const ChipColours: Story = {
  name: "Chip colours by status",
  render: () => (
    <Stack gap="2" align="start">
      {["in_transit", "on_hold", "delivered", "returned", "cancelled", "disposed", "something_new"].map((status) => (
        <div key={status} data-testid={`slot-${status}`}>
          <TrackingChip read={tracked(status)} />
        </div>
      ))}
    </Stack>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bg = (status: string) =>
      getComputedStyle(within(canvas.getByTestId(`slot-${status}`)).getByTestId("tracking-chip")).backgroundColor;

    // Delivered, returned and cancelled each read in their own colour; in transit and on hold share the moving blue.
    await expect(bg("delivered")).not.toBe(bg("in_transit"));
    await expect(bg("returned")).not.toBe(bg("in_transit"));
    await expect(bg("returned")).not.toBe(bg("delivered"));
    await expect(bg("cancelled")).not.toBe(bg("in_transit"));
    await expect(bg("cancelled")).toBe(bg("disposed"));
    await expect(bg("on_hold")).toBe(bg("in_transit"));
    // A status this build does not know is shown as Biteship sent it, spaced — never a raw key.
    await expect(within(canvas.getByTestId("slot-something_new")).getByTestId("tracking-chip")).toHaveTextContent(
      /^something new · /,
    );
  },
};

/** A KEPT COPY AFTER A FAILED LOOKUP — the chip and the rail stay; ⚠ *showing the data from HH.MM* replaces *Read*. */
export const FailedWithAKeptCopy: Story = {
  name: "Lookup failed, a copy kept",
  args: { read: tracked("in_transit", TRAIL, true, minutesAgo(45)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("tracking-chip")).toBeVisible();
    await expect(canvas.getByTestId("trail-stale")).toHaveTextContent(/^Could not read the latest — showing the data from /);
    await expect(canvas.queryByTestId("trail-read")).toBeNull();
  },
};

/** NOT TRACKABLE, WITH THE COURIER'S PAGE — the line and the ↗; no chip. */
export const NotTrackable: Story = {
  name: "Not trackable — with the courier's link",
  args: { read: { kind: "notTrackable" }, href: "https://www.jne.co.id/en/tracking/trace?awb=AJ0876206209" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expect(canvas.getByTestId("trail-message")).toHaveTextContent(
      "This courier is not tracked in the app — open on the courier's site",
    );
    await expect(canvas.getByTestId("trail-courier-link")).toHaveAttribute("target", "_blank");
  },
};

/** NOT TRACKABLE, NO COURIER PAGE — the line alone. */
export const NotTrackableNoLink: Story = {
  name: "Not trackable — no link",
  args: { read: { kind: "notTrackable" }, href: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("trail-message")).toHaveTextContent(/^This courier is not tracked in the app$/);
    await expect(canvas.queryByTestId("trail-courier-link")).toBeNull();
  },
};

/** NOT FOUND YET — one line, no chip. */
export const NotFound: Story = {
  name: "Not found yet",
  args: { read: { kind: "notFound" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("trail-message")).toHaveAttribute("data-state", "notFound");
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** FAILED, NOTHING KEPT — one line, no chip. */
export const FailedNothingKept: Story = {
  name: "Lookup failed, nothing kept",
  args: { read: { kind: "failed" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("trail-message")).toHaveTextContent(
      "Could not read the courier's data — try opening it again later",
    );
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** LOADING — two quiet skeleton lines in the trail's place, no chip yet. */
export const Loading: Story = {
  name: "Loading",
  args: { read: { kind: "loading" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("trail-loading")).toBeInTheDocument();
    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
  },
};

/** NOTHING TO DRAW (no key, no resi, a refused read) — neither piece draws; the page keeps its own empty state. */
export const NotConfiguredDrawsNothing: Story = {
  name: "Not configured — nothing drawn",
  args: { read: { kind: "notConfigured" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("tracking-chip")).toBeNull();
    await expect(canvas.queryByTestId("trail-message")).toBeNull();
    await expect(canvas.queryByTestId("trail")).toBeNull();
  },
};

/** A COPY READ BEFORE TODAY (a final status is kept for good) — the read line names the day as well as the clock. */
export const ReadBeforeToday: Story = {
  name: "Read before today — the day in the read line",
  args: { read: tracked("delivered", TRAIL, false, minutesAgo(60 * 24 * 3)) },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const readAt = minutesAgo(60 * 24 * 3);

    await expect(trackingReadTime(readAt)).toMatch(/^\d{1,2} \w{3}/);
    await expect(canvas.getByTestId("trail-read")).toHaveTextContent(`Read ${trackingReadTime(readAt)} from Biteship`);
  },
};
