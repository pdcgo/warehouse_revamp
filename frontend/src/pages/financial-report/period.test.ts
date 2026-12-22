import { describe, expect, it } from "vitest";

import type { DateRange } from "../../components/datetime/DateRangePicker";
import { dateRangeCodec } from "../../lib/urlState";
import { periodOf, rangeOf } from "./period";

// THE PERIOD AN ADDRESS NAMES (harian-is-a-period-beside-bulanan-and-tahunan, *As drawn* 4): on Harian the page takes
// the range only when it names ONE readable day up to today — anything else opens today. The page reads `?range=` with
// this MONTH's range as its default, so that is what a missing or unreadable range arrives as: its 1st must never be
// read as the day (#456's red, e2e_report/tester/20261215-214008-462-menu-sheet-sections.md).

const THIS_MONTH = "2026-12";
const TODAY = "2026-12-15";
const MONTH_DEFAULT = rangeOf({ grain: "month", key: THIS_MONTH });

/** What the page reads from `?range=<raw>` — the codec's answer, else the address's default (useUrlState's fallback). */
const fromAddress = (raw?: string): DateRange => (raw === undefined ? undefined : dateRangeCodec.decode(raw)) ?? MONTH_DEFAULT;

const dayOf = (raw?: string) => periodOf("day", fromAddress(raw), THIS_MONTH, TODAY);

describe("Harian reads one day from the address", () => {
  it("opens the day it names", () => {
    expect(dayOf("2026-12-12..2026-12-12")).toEqual({ grain: "day", key: "2026-12-12" });
    expect(dayOf("2025-02-28..2025-02-28")).toEqual({ grain: "day", key: "2025-02-28" });
    expect(dayOf(`${TODAY}..${TODAY}`)).toEqual({ grain: "day", key: TODAY });
  });

  it.each([
    ["an unreadable range", "not-a-day"],
    ["no range at all", undefined],
    ["this month's range", "2026-12-01..2026-12-31"],
    ["a span of days", "2026-12-03..2026-12-05"],
    ["a day after today", "2026-12-16..2026-12-16"],
    ["a day the calendar has not", "2026-02-30..2026-02-30"],
    ["a month that is not", "2026-13-01..2026-13-01"],
    ["an open end", "2026-12-12.."],
    ["a relative range", "7d"],
    ["every date", "all"],
  ])("opens today on %s", (_, raw) => {
    expect(dayOf(raw)).toEqual({ grain: "day", key: TODAY });
  });

  it("leaves Bulanan and Tahunan as they were", () => {
    expect(periodOf("month", fromAddress("not-a-day"), THIS_MONTH, TODAY)).toEqual({ grain: "month", key: THIS_MONTH });
    expect(periodOf("month", fromAddress("2026-11-01..2026-11-30"), THIS_MONTH, TODAY)).toEqual({ grain: "month", key: "2026-11" });
    expect(periodOf("year", fromAddress("2025-01-01..2025-12-31"), THIS_MONTH, TODAY)).toEqual({ grain: "year", key: "2025" });
    expect(periodOf("year", fromAddress(), THIS_MONTH, TODAY)).toEqual({ grain: "year", key: "2026" });
  });
});
