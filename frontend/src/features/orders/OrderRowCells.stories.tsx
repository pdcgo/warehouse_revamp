import type { Meta, StoryObj } from "@storybook/react-vite";
import { Stack } from "@chakra-ui/react";
import { expect, within } from "storybook/test";

import { moveTheClock } from "../../../.storybook/heldClock";
import { formatUnixDateTime } from "../../lib/datetime";
import { CreatedCell, DateAgoCell, DateCell, MpDateCell } from "./OrderRowCells";

// AN ORDER ROW'S DATES — the cells Pesanan, Order Gudang, the drafts, the returns and the settlement lists all draw.
// A table date carries its year only past 6 months from today, either way, and then drops its clock, given back on
// hover (a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12 — owner A on #397). TODAY IS HELD at 10:00 WIB on
// 2 Jan 2027, the year turn where the old line (the year whenever it was not this one) widened every December row and
// cut Pesanan's shops and margins at 1440.

const at = (iso: string) => BigInt(Date.parse(iso) / 1000);
/** 30 Dec 2026, 10:00 WIB — last week, last year. */
const LAST_WEEK = at("2026-12-30T03:00:00Z");
/** 14 Jun 2026, 09:10 WIB — 202 days back, past the line. */
const OLD = at("2026-06-14T02:10:00Z");

/** Every date cell of a row, on one day. */
function AllFour({ unix }: { unix: bigint }) {
  return (
    <Stack gap="3" align="start">
      <CreatedCell unix={unix} by="Ani" />
      <MpDateCell unix={unix} />
      <DateCell unix={unix} testId="order-date" />
      <DateAgoCell unix={unix} testId="order-date-ago" />
    </Stack>
  );
}

const CELLS = ["order-placed-at", "order-placed-mp", "order-date", "order-date-ago"];

const meta = {
  title: "Features/Orders/OrderRowCells",
  component: AllFour,
  args: { unix: LAST_WEEK },
  beforeEach: () => moveTheClock("2027-01-02T03:00:00Z"),
} satisfies Meta<typeof AllFour>;

export default meta;
type Story = StoryObj<typeof meta>;

// LAST WEEK, LAST YEAR — no year, its clock, nothing on hover: within 6 months a day and a month name one date.
export const WithinSixMonths: Story = {
  name: "A date within 6 months — no year, its clock",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const id of CELLS) {
      const cell = canvas.getByTestId(id);
      await expect(cell).toHaveTextContent(/^30 Dec 10:00$/);
      await expect(cell).not.toHaveAttribute("title");
    }
  },
};

// PAST 6 MONTHS — the day and its year, no clock (no wider than `14 Jun 09:10`, so the 1440 fit holds), and the full
// moment on hover.
export const PastSixMonths: Story = {
  name: "A date past 6 months — its year, the clock on hover",
  args: { unix: OLD },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    for (const id of CELLS) {
      const cell = canvas.getByTestId(id);
      await expect(cell).toHaveTextContent(/^14 Jun 2026$/);
      await expect(cell).toHaveAttribute("title", formatUnixDateTime(OLD));
    }
    await expect(formatUnixDateTime(OLD)).toMatch(/09:10/);
  },
};
