import { describe, expect, it } from "vitest";

import type { DateRange } from "../../components/datetime/DateRangePicker";
import { DEFAULT_RANGE, formatReportState, parseReportState } from "./url";

// THE PERIOD IN A REPORT'S LINK (the-report-lives-in-the-url, the-quick-ranges-are-days-then-months-then-years; backlog
// #457). A month preset — Last 1 month up to Last 1 year — used to be written `r=undefinedd`, which nothing reads, so the
// report snapped back to the last 30 days. It is `r=<n>m` now; the day and fixed-window links read as before.

const rangeOf = (r: string) => parseReportState(new URLSearchParams({ g: "product", r })).range;
const linkOf = (range: DateRange) =>
  formatReportState({ ...parseReportState(new URLSearchParams("g=product")), range }).get("r");

describe("the period in the link", () => {
  it.each([1, 3, 6, 12])("keeps the last %i months as months, and reads them back as the same months", (months) => {
    const range: DateRange = { kind: "relative", months };

    expect(linkOf(range)).toBe(`${months}m`);
    expect(rangeOf(`${months}m`)).toEqual(range);
    expect(rangeOf(linkOf(range)!)).toEqual(range);
  });

  it("reads an old day link as before — 30d is the last 30 days, still the default", () => {
    expect(rangeOf("30d")).toEqual({ kind: "relative", days: 30 });
    expect(rangeOf("30d")).toEqual(DEFAULT_RANGE);
    expect(rangeOf("7d")).toEqual({ kind: "relative", days: 7 });
    expect(linkOf({ kind: "relative", days: 7 })).toBe("7d");
  });

  it("reads a fixed window as before", () => {
    expect(rangeOf("2026-10-01..2026-10-31")).toEqual({ kind: "absolute", from: "2026-10-01", to: "2026-10-31" });
    expect(linkOf({ kind: "absolute", from: "2026-10-01", to: "2026-10-31" })).toBe("2026-10-01..2026-10-31");
  });

  it("opens on the default for what a report cannot read — All dates, an open end, a reversed window, no count", () => {
    for (const r of ["all", "..2026-10-31", "2026-10-01..", "2026-10-31..2026-10-01", "0m", "m", "12y", "undefinedd"]) {
      expect(rangeOf(r), r).toEqual(DEFAULT_RANGE);
    }
  });

  it("a month is never read as the default's 30 days", () => {
    expect(rangeOf("1m")).not.toEqual(DEFAULT_RANGE);
  });
});
