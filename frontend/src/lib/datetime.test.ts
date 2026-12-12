import i18next from "i18next";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import {
  HALF_YEAR_DAYS,
  formatDayShort,
  formatRfc3339DateTime,
  formatRfc3339DateTimeShort,
  formatRfc3339DateTimeShortHover,
  formatUnixDateShort,
  formatUnixDateTime,
  formatUnixDateTimeShort,
  formatUnixDateTimeShortHover,
} from "./datetime";

// A TABLE DATE CARRIES ITS YEAR ONLY PAST THE 6-MONTH LINE, AND THEN DROPS ITS CLOCK (a-table-date-is-short-and-every-
// time-is-wib, 🔄 2026-12-12 — owner A on #397). `npm run test:unit` (vitest.unit.config.ts — plain Node, no browser).
//
// Today is held at 10:00 WIB on 2 Jan 2027 — the year turn that cut Pesanan and Order Gudang at 1440 under the old line
// (the year whenever it was not this one). 183 days either side of it is 3 Jul 2026 and 4 Jul 2027: inside, no year;
// one more day, the year and no clock. The edges are the ⚠ my spec *more than 183 Jakarta days*.

const TODAY = "2027-01-02T03:00:00Z"; // 10:00 WIB, 2 Jan 2027

/** 10:00 WIB (03:00 UTC) on a Jakarta day, in unix seconds. */
const at10 = (day: string): bigint => BigInt(Date.parse(`${day}T03:00:00Z`) / 1000);

beforeAll(async () => {
  await i18next.init({ resources: {}, lng: "en", fallbackLng: "en" });
});

afterEach(async () => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  await i18next.changeLanguage("en");
});

function holdToday(instant = TODAY) {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(instant));
}

describe("the 6-month line", () => {
  it("is 183 days", () => {
    expect(HALF_YEAR_DAYS).toBe(183);
  });

  // [the day, a moment's short form, a day's short form]
  const CASES: Array<[string, string, string]> = [
    ["2026-07-02", "2 Jul 2026", "2 Jul 2026"], // 184 days back — the year, no clock
    ["2026-07-03", "3 Jul 10:00", "3 Jul"], // 183 days back — inside
    ["2026-12-30", "30 Dec 10:00", "30 Dec"], // last week, last year — no year (the old line added it)
    ["2027-01-02", "2 Jan 10:00", "2 Jan"], // today
    ["2027-07-04", "4 Jul 10:00", "4 Jul"], // 183 days ahead — inside
    ["2027-07-05", "5 Jul 2027", "5 Jul 2027"], // 184 days ahead — the year, no clock
  ];

  it.each(CASES)("%s reads as %s, and as %s for a day", (day, moment, dayOnly) => {
    holdToday();
    const unix = at10(day);

    expect(formatUnixDateTimeShort(unix)).toBe(moment);
    expect(formatRfc3339DateTimeShort(`${day}T10:00:00+07:00`)).toBe(moment);
    expect(formatUnixDateShort(unix)).toBe(dayOnly);
    expect(formatDayShort(day)).toBe(dayOnly);
  });

  it("is counted in Jakarta days, whatever the viewer's zone", () => {
    // 00:30 WIB on 3 Jul 2026 is still 2 Jul in Los Angeles — Jakarta's day is the one inside the line.
    vi.stubEnv("TZ", "America/Los_Angeles");
    holdToday();

    expect(formatUnixDateTimeShort(BigInt(Date.parse("2026-07-02T17:30:00Z") / 1000))).toBe("3 Jul 00:30");
    // …and 23:30 WIB on 2 Jul 2026, already 3 Jul in Jayapura (WIT), is past it.
    vi.stubEnv("TZ", "Asia/Jayapura");
    expect(formatUnixDateTimeShort(BigInt(Date.parse("2026-07-02T16:30:00Z") / 1000))).toBe("2 Jul 2026");
  });

  it("speaks the app's language", async () => {
    holdToday();
    await i18next.changeLanguage("id");

    expect(formatUnixDateTimeShort(at10("2026-12-30"))).toBe("30 Des 10:00");
    expect(formatUnixDateTimeShort(at10("2026-06-14"))).toBe("14 Jun 2026");
    expect(formatDayShort("2026-12-30")).toBe("30 Des");
  });
});

describe("the hover gives the dropped clock back", () => {
  it("is the full form past the line, nothing inside it", () => {
    holdToday();

    const old = at10("2026-06-14");
    expect(formatUnixDateTimeShortHover(old)).toBe(formatUnixDateTime(old));
    expect(formatUnixDateTimeShortHover(old)).toMatch(/2026/);
    expect(formatUnixDateTimeShortHover(at10("2026-12-30"))).toBeUndefined();
    expect(formatUnixDateTimeShortHover(0n)).toBeUndefined();
    expect(formatUnixDateTimeShortHover(undefined)).toBeUndefined();
  });

  // Its RFC3339 twin (#403), for the stock movements' `created_at`: the same line, Jakarta's day.
  it("is the same for an RFC3339 string", () => {
    holdToday();

    const old = "2026-06-14T09:10:00+07:00";
    expect(formatRfc3339DateTimeShortHover(old)).toBe(formatRfc3339DateTime(old));
    expect(formatRfc3339DateTimeShortHover(old)).toMatch(/2026.*09:10/);
    expect(formatRfc3339DateTimeShortHover("2026-12-30T10:00:00+07:00")).toBeUndefined();
    // 184 days back by Jakarta's day, though 2 Jul in UTC is 183: 00:30 WIB on 3 Jul is inside, 23:30 WIB on 2 Jul past.
    expect(formatRfc3339DateTimeShortHover("2026-07-02T17:30:00Z")).toBeUndefined();
    expect(formatRfc3339DateTimeShortHover("2026-07-02T16:30:00Z")).toBe(formatRfc3339DateTime("2026-07-02T16:30:00Z"));
    expect(formatRfc3339DateTimeShortHover("")).toBeUndefined();
    expect(formatRfc3339DateTimeShortHover(undefined)).toBeUndefined();
    expect(formatRfc3339DateTimeShortHover("not a time")).toBeUndefined();
  });
});

describe("never wider than inside the line", () => {
  // The 1440 fit (#223) holds every day of the year only if a year-dated cell is no longer than a clock-dated one: the
  // year's four digits against the clock's four and a colon.
  it("is no longer than the clock form, in both languages", async () => {
    holdToday();
    for (const lang of ["en", "id"]) {
      await i18next.changeLanguage(lang);
      for (let month = 0; month < 12; month++) {
        const day = `2026-${String(month + 1).padStart(2, "0")}-28`;
        const past = formatUnixDateTimeShort(at10(day).valueOf() - BigInt(365 * 86_400));
        const inside = formatUnixDateTimeShort(at10(day.replace("2026", month < 6 ? "2027" : "2026")));
        expect(past).toMatch(/^\d{1,2} \S+ \d{4}$/);
        expect(inside).toMatch(/^\d{1,2} \S+ \d{2}:\d{2}$/);
        expect(past.length).toBeLessThan(inside.length);
      }
    }
  });
});

describe("the em dash and fallbacks are unchanged", () => {
  it("keeps the never and the malformed", () => {
    holdToday();

    expect(formatUnixDateTimeShort(0n)).toBe("—");
    expect(formatUnixDateShort(-1n)).toBe("—");
    expect(formatDayShort("")).toBe("—");
    expect(formatDayShort("2026-7-3")).toBe("2026-7-3");
    expect(formatRfc3339DateTimeShort("")).toBe("—");
    expect(formatRfc3339DateTimeShort("not a time")).toBe("not a time");
  });
});
