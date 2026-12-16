// Shared date/time math for the picker family (DatePicker, DateTimePicker, DateRangePicker,
// DateTimeRangePicker). One place so every picker agrees on two things that are easy to get subtly
// wrong: LOCAL time (never UTC) and the unix-SECONDS, 0-is-an-open-end convention the RPC filters use.
//
// Why local, not UTC: `new Date("2026-01-01")` parses as UTC midnight, which is the day BEFORE for
// anyone behind UTC (all of Indonesia is UTC+7/8/9). A warehouse filter that silently shifts a day is
// the exact bug these helpers exist to prevent, so every parse builds the Date from parts in local time.

import i18next from "i18next";
import {
  jakartaDayEndUnix,
  jakartaDayOf,
  jakartaDayOfUnix,
  jakartaDayStartUnix,
  jakartaDaysSince,
  jakartaToday,
  jakartaWallClockOfUnix,
  jakartaWallClockUnix,
} from "./jakartaDay";
import type { PeriodGrain } from "./period";

// THE APP'S LANGUAGE, NOT THE BROWSER'S, for every human date below (owner: *"yesterday tidak ikut i18n?"*). They all
// passed `undefined` as the locale, which is the browser's: an English browser printed "yesterday" and "Oct 7, 2026"
// on a screen switched to Bahasa Indonesia. Read per call, so a switch of language reads the new one on the next
// render — every caller re-renders on a switch anyway, through its own `t`.
const appLocale = (): string | undefined => i18next.language || undefined;

// JAKARTA TIME, NOT THE VIEWER'S, for every date and time this file FORMATS (a-table-date-is-short-and-every-time-is-wib).
// Indonesia has three zones: on the viewer's own clock a customer service agent in Makassar read a deadline as 16:00 while
// the warehouse in Jakarta read 15:00. The analytic reports already count days in Jakarta time, so a row's "29 Okt" is the
// report's. The DAY math moved too (backlog #37): a `yyyy-mm-dd` ↔ unix bound (`dateInputToUnix`, `unixToDateInput`), the
// calendar-day count and every range window are Jakarta days, from lib/jakartaDay.ts. So did the CLOCK (backlog #169):
// a date-and-time field's `yyyy-mm-ddThh:mm` is a JAKARTA wall clock both ways (`dateTimeInputToUnix`,
// `unixToDateTimeInput`), so a typed 15:00 is 15:00 WIB on any machine. What stays LOCAL is only the calendar GRID (a
// Date standing for a cell, `parseLocalDate` / `toDateInputValue` / `monthGrid`), which no zone can move.
export const APP_TIME_ZONE = "Asia/Jakarta";

export function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
}

export function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
}

/** A Date → unix SECONDS (the RPC unit). */
export function unixSeconds(d: Date): bigint {
  return BigInt(Math.floor(d.getTime() / 1000));
}

/**
 * How many CALENDAR DAYS ago a unix timestamp was — 0 for today, 1 for yesterday. `0n` (the RPC's
 * "never") and anything in the future return 0.
 *
 * Calendar days, not elapsed 24-hour periods, and the difference is the whole point of a "waiting
 * since" figure: a delivery raised at 23:00 last night has been waiting *since yesterday* to the crew
 * reading it at 08:00, even though barely nine hours have passed. Flooring the elapsed milliseconds
 * would call that 0 days and report a box that has already survived a shift change as "today".
 *
 * JAKARTA calendar days (the-system-runs-on-jakarta-time) — the warehouse's yesterday, not the viewer's: a laptop on
 * UTC or in Makassar would move the day boundary by hours, which is exactly where the off-by-one lives.
 */
export function daysSinceUnix(unix: bigint): number {
  return jakartaDaysSince(unix);
}

/**
 * CALENDAR DAYS FROM TODAY TO `unix`, on Jakarta's calendar — signed: 18 is eighteen days ahead, 0 today, -3 three days
 * past. For a limit coming up (an expiry, an-expiry-says-how-long-is-left): every reader counts from the same day,
 * whatever their machine's zone (a-table-date-is-short-and-every-time-is-wib).
 */
export function daysUntilUnix(unix: bigint): number {
  const dayNumber = (at: Date) => {
    const p = Object.fromEntries(
      new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone: APP_TIME_ZONE })
        .formatToParts(at)
        .map((x) => [x.type, x.value]),
    );
    return Date.UTC(Number(p.year), Number(p.month) - 1, Number(p.day)) / 86_400_000;
  };

  return dayNumber(new Date(Number(unix) * 1000)) - dayNumber(new Date());
}

/** A `<input type="date">` value (`yyyy-mm-dd`) parsed at LOCAL midnight. `""`/malformed → null. */
export function parseLocalDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return Number.isNaN(d.getTime()) ? null : d;
}

// Zero-pad to width 2 — building input strings by hand, because toISOString would convert to UTC.
function pad(n: number): string {
  return String(n).padStart(2, "0");
}

/** A Date → the `yyyy-mm-dd` a `type="date"` input wants (local). */
export function toDateInputValue(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * TODAY as a `yyyy-mm-dd` string IN JAKARTA TIME (a-table-date-is-short-and-every-time-is-wib) — the day a form
 * pre-fills when the day it asks for is the business's, not the viewer's, and the one both ends of a date rule read
 * (an order dated no later than today, a deadline no earlier — backlog #169), so the two cannot drift at midnight.
 * There is no viewer's-today beside it any more: the order form's two limits were the last to read one.
 *
 * ⚠ Never `new Date().toISOString().slice(0, 10)`: that is the UTC day, which is YESTERDAY in Jakarta from 00:00 to
 * 07:00 — and on the 1st of a month, last month's last day, so a cost recorded at 06:00 landed in a month the screen
 * was not showing. `now` is a parameter so the boundary can be pinned without faking the clock.
 */
export function todayWibDateInput(now: Date = new Date()): string {
  return jakartaToday(now);
}

/**
 * THE 6-MONTH LINE of a table cell's date (a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12 — owner A on
 * #397): the cell carries its YEAR only when its Jakarta day is more than 6 months from today's, either way — more than
 * {@link HALF_YEAR_DAYS} days (⚠ my spec). Within it a day and a month name exactly one date, the nearest, so `30 Des`
 * read on 2 January is last week's. The old line — the year whenever it was not this one — gave every December row its
 * year from 1 January, and the wider dates cut Pesanan's shops and margins and Order Gudang's names at 1440 beside the
 * sidebar. Past the line a MOMENT drops its clock for the year (`14 Jun 2026`, no wider than `14 Jun 09:10`, its full
 * form on hover — {@link formatUnixDateTimeShortHover}), so a table of old rows keeps the 1440 fit too. `day` is a
 * Jakarta `yyyy-mm-dd`; today is read per call, so a held clock moves it.
 */
export const HALF_YEAR_DAYS = 183;

function pastHalfYear(day: string): boolean {
  const dayNumber = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 86_400_000;

  return Math.abs(dayNumber(day) - dayNumber(todayWibDateInput())) > HALF_YEAR_DAYS;
}

/**
 * A CALENDAR DAY (`yyyy-mm-dd`, as an RPC carries a day with no clock) → the table cell's short date, “5 Nov”,
 * with the year only past the 6-month line (“3 Des 2025”, {@link HALF_YEAR_DAYS}) — {@link formatUnixDateTimeShort}'s
 * date half (a-table-date-is-short-and-every-time-is-wib). The day is a LABEL, not an instant, so it is formatted as it
 * stands — no timezone can move it. Anything malformed falls back to itself; `""` is the em dash.
 */
export function formatDayShort(day: string): string {
  if (!day) return "—";

  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!m) return day;

  const p = Object.fromEntries(
    new Intl.DateTimeFormat(appLocale(), { day: "numeric", month: "short", timeZone: "UTC" })
      .formatToParts(new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))))
      .map((part) => [part.type, part.value]),
  );
  const year = pastHalfYear(day) ? ` ${m[1]}` : "";

  return `${p.day} ${p.month}${year}`;
}

/** unix seconds → the JAKARTA day it falls on, as a `type="date"` value; `0n` → `""` (unset). */
export function unixToDateInput(unix: bigint): string {
  return jakartaDayOfUnix(unix);
}

/**
 * unix seconds → a date-and-time field's value, `yyyy-mm-ddThh:mm` — the JAKARTA wall clock that instant reads
 * (a-table-date-is-short-and-every-time-is-wib), never the viewer's: a draft's 15:00 WIB opens as 15:00 on a laptop on
 * UTC too. `0n` → `""` (unset).
 */
export function unixToDateTimeInput(unix: bigint): string {
  return jakartaWallClockOfUnix(unix);
}

/**
 * A `type="date"` value → unix seconds, the day read as a JAKARTA day. `atEndOfDay` takes 23:59:59 WIB of that day
 * (so a same-day record falls inside a range's upper bound); otherwise 00:00:00 WIB. `""` → `0n` (an open end).
 *
 * ⚠ Jakarta, not the viewer's midnight: `formatUnixDate(dateInputToUnix(day, false))` labels a day on several screens,
 * and a viewer's midnight in Makassar (WITA) is 23:00 WIB the day before — the label read a day early.
 */
export function dateInputToUnix(s: string, atEndOfDay: boolean): bigint {
  return atEndOfDay ? jakartaDayEndUnix(s) : jakartaDayStartUnix(s);
}

/**
 * A date-and-time field's value (`yyyy-mm-ddThh:mm`) → unix seconds (to the minute), the clock read as JAKARTA's
 * (a-table-date-is-short-and-every-time-is-wib): a typed 15:00 is 15:00 WIB, the same second on every machine. `""` →
 * `0n` (an open end).
 *
 * ⚠ Never `new Date(y, m, d, hh, mm)` — that is the VIEWER's 15:00. A laptop on UTC sent 22:00 WIB for it, and the
 * picker, formatting in WIB, read the typed time back as 22:00; a CS in Makassar sent 14:00 WIB (backlog #169).
 */
export function dateTimeInputToUnix(s: string): bigint {
  return jakartaWallClockUnix(s);
}

// ── Calendar-grid helpers (the RangeCalendar month view) ────────────────────────────────────────
// yyyy-mm-dd strings compare lexically the same as chronologically (fixed width, zero-padded), so the
// pickers order a range with plain `<`/`>` on the strings — no Date round-trip, no timezone risk.

/** First day of d's month, at local midnight. */
export function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

/** d shifted by n whole months (n may be negative), landing on the 1st (so a short month can't clamp). */
export function addMonths(d: Date, n: number): Date {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

/**
 * The fixed 6-week (42-day) grid covering `viewMonth`, each week starting Sunday. Leading/trailing days
 * spill into the neighbouring months so the grid is always the same height — no layout jump month to
 * month. All dates are local.
 */
export function monthGrid(viewMonth: Date): Date[] {
  const first = startOfMonth(viewMonth);
  const start = new Date(first.getFullYear(), first.getMonth(), 1 - first.getDay());
  return Array.from(
    { length: 42 },
    (_, i) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + i),
  );
}

/**
 * unix seconds → a short human date ("25 Jul 2026"). `0n` (and anything below) is the RPC's "never",
 * and renders as an em dash — the same glyph an UNKNOWN uses, because to a reader both mean "there
 * is no date here", and the caller that needs to tell them apart already knows which it is holding.
 */
/**
 * A series bucket's label at its grain (owner: *"untuk bulanan tahun dan nama bulan, untuk tahun cuma tahun saja"*,
 * `a-period-reads-as-its-grain`) — the bucket's first day, `yyyy-mm-dd`, as an RPC series returns it:
 *
 *   day     `2026-10-07` → `2026-10-07`     unchanged
 *   month   `2026-10-01` → `Oktober 2026`   the month's NAME and its year, in the app's language
 *   year    `2026-01-01` → `2026`           the year alone
 *
 * A `yyyy-mm` or `yyyy` bucket reads the same — the month is built from its 1st through the one local-date parser.
 */
export function formatPeriod(at: string, grain: PeriodGrain): string {
  if (grain === "year") return at.slice(0, 4);
  if (grain === "day") return at;

  const d = parseLocalDate(`${at.slice(0, 7)}-01`);
  if (!d) return at.slice(0, 7);

  return d.toLocaleDateString(appLocale(), { month: "long", year: "numeric" });
}

export function formatUnixDate(unix: bigint): string {
  if (unix <= 0n) return "—";

  return new Date(Number(unix) * 1000).toLocaleDateString(appLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: APP_TIME_ZONE,
  });
}

/**
 * unix seconds → a short human date AND TIME ("25 Jul 2026, 14:30"). Same "never" contract as
 * {@link formatUnixDate}.
 *
 * Use it where the CLOCK matters and not only the day: two restocks raised the same morning, or a
 * delivery accepted at 17:55 that somebody remembers arriving "at the end of the day". Where only
 * the day is meaningful, prefer formatUnixDate — a time nobody needs is noise in a table cell.
 *
 * ⚠ IN A TABLE CELL use {@link formatUnixDateTimeShort} — this full form is for detail pages, timelines and hover titles.
 */
export function formatUnixDateTime(unix: bigint): string {
  if (unix <= 0n) return "—";

  return new Date(Number(unix) * 1000).toLocaleString(appLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}

/**
 * A WIDE TIMELINE's date and time — "16 Desember 2026 11:11": the month spelled out, the year always, the clock `HH:mm`
 * with a colon in both languages (as {@link formatUnixDateTimeShort}'s, never Indonesian's "11.11"). A narrow one — a
 * phone, a side column, a popup — reads {@link formatUnixDateTimeShort} (a-timeline-step-is-headed-by-its-date-and-person).
 * `0n` and below render as an em dash.
 */
export function formatUnixDateTimeLong(unix: bigint): string {
  if (unix <= 0n) return "—";

  const p = Object.fromEntries(
    new Intl.DateTimeFormat(appLocale(), {
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
      timeZone: APP_TIME_ZONE,
    })
      .formatToParts(new Date(Number(unix) * 1000))
      .map((part) => [part.type, part.value]),
  );

  return `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
}

/**
 * The TABLE CELL's date and time — "29 Okt 13:05" within 6 months of today, either way, whatever the year; past that
 * line the day and its YEAR with no clock, "14 Jun 2026" (a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12 —
 * {@link HALF_YEAR_DAYS}). A filtered order row carries three dates in one cell, and three full ones wrap. The clock is
 * `HH:mm` with a colon in both languages — Indonesian's own "13.05" reads as a decimal in a column of numbers. A cell
 * gives the dropped clock back on hover with {@link formatUnixDateTimeShortHover}. Same "never" contract: `0n` and below
 * render as an em dash.
 */
export function formatUnixDateTimeShort(unix: bigint): string {
  if (unix <= 0n) return "—";

  return shortDateTime(new Date(Number(unix) * 1000));
}

/**
 * The HOVER of a table cell showing {@link formatUnixDateTimeShort}: the full form (`14 Jun 2026, 09.10`) when the short
 * one dropped its clock past the 6-month line, else nothing — within it the cell already says everything
 * (a-table-date-is-short-and-every-time-is-wib, ⚠ my spec on #397). `undefined`, `0n` and below → nothing.
 */
export function formatUnixDateTimeShortHover(unix: bigint | undefined): string | undefined {
  if (unix === undefined || unix <= 0n) return undefined;

  return pastHalfYear(jakartaDayOfUnix(unix)) ? formatUnixDateTime(unix) : undefined;
}

/**
 * A table cell's DAY, no clock — `29 Okt`, the year only past the 6-month line ({@link HALF_YEAR_DAYS}) — for a date
 * whose time means nothing (an expiry). The short form of {@link formatUnixDate}, as {@link formatUnixDateTimeShort} is
 * of the full date and time (a-table-date-is-short-and-every-time-is-wib, a-day-without-a-time-is-shown-alone). `0n` and
 * below render as an em dash.
 */
export function formatUnixDateShort(unix: bigint): string {
  if (unix <= 0n) return "—";

  const p = Object.fromEntries(
    new Intl.DateTimeFormat(appLocale(), { day: "numeric", month: "short", year: "numeric", timeZone: APP_TIME_ZONE })
      .formatToParts(new Date(Number(unix) * 1000))
      .map((part) => [part.type, part.value]),
  );
  const year = pastHalfYear(jakartaDayOfUnix(unix)) ? ` ${p.year}` : "";

  return `${p.day} ${p.month}${year}`;
}

/** {@link formatUnixDateTimeShort} for an RFC3339 string, with {@link formatRfc3339DateTime}'s fallbacks. */
export function formatRfc3339DateTimeShort(rfc3339: string): string {
  if (!rfc3339) return "—";

  const d = new Date(rfc3339);
  if (Number.isNaN(d.getTime())) return rfc3339;

  return shortDateTime(d);
}

/**
 * {@link formatUnixDateTimeShortHover} for an RFC3339 string — the HOVER of a cell showing
 * {@link formatRfc3339DateTimeShort} (the stock movements' `created_at`): the full form ({@link formatRfc3339DateTime})
 * when the short one dropped its clock past the 6-month line, else nothing (a-table-date-is-short-and-every-time-is-wib,
 * backlog #403). `""`, `undefined` and an unparseable string → nothing: the cell already shows what arrived.
 */
export function formatRfc3339DateTimeShortHover(rfc3339: string | undefined): string | undefined {
  if (!rfc3339) return undefined;

  const d = new Date(rfc3339);
  if (Number.isNaN(d.getTime())) return undefined;

  return pastHalfYear(jakartaDayOf(d)) ? formatRfc3339DateTime(rfc3339) : undefined;
}

function shortDateTime(d: Date): string {
  const parts = (at: Date) =>
    Object.fromEntries(
      new Intl.DateTimeFormat(appLocale(), {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
        timeZone: APP_TIME_ZONE,
      })
        .formatToParts(at)
        .map((p) => [p.type, p.value]),
    );

  const p = parts(d);
  if (pastHalfYear(jakartaDayOf(d))) return `${p.day} ${p.month} ${p.year}`;

  return `${p.day} ${p.month} ${p.hour}:${p.minute}`;
}

/**
 * An RFC3339 timestamp STRING → the same "25 Jul 2026, 14:30" rendering as
 * {@link formatUnixDateTime}. The stock RPCs send a movement's `created_at` as a string rather than
 * unix seconds, and a ledger needs the clock: two movements on one morning are indistinguishable by
 * date alone, and "when did this stock move" is the whole point of the row.
 *
 * `""` is "no timestamp" and renders as the em dash the rest of this file uses. An UNPARSEABLE string
 * falls back to itself — showing the raw server value beats showing "Invalid Date", because it is at
 * least evidence of what arrived.
 */
export function formatRfc3339DateTime(rfc3339: string): string {
  if (!rfc3339) return "—";

  const d = new Date(rfc3339);
  if (Number.isNaN(d.getTime())) return rfc3339;

  return d.toLocaleString(appLocale(), {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}

const RELATIVE_STEPS: Array<{ unit: Intl.RelativeTimeFormatUnit; seconds: number }> = [
  { unit: "year", seconds: 31_536_000 },
  { unit: "month", seconds: 2_592_000 },
  { unit: "day", seconds: 86_400 },
  { unit: "hour", seconds: 3_600 },
  { unit: "minute", seconds: 60 },
];

/**
 * unix seconds → a RELATIVE description of the time since ("3 hours ago", "in 2 days").
 *
 * This is for the recency question — "was this scanned just now or this morning?" — which an
 * absolute timestamp answers only after the reader does arithmetic. It is deliberately coarse: the
 * largest unit that fits, one number, no compound "1h 20m".
 *
 * ⚠ Relative time GOES STALE ON SCREEN. A component showing it must re-render on a timer (see
 * `DateText`), or the row will still claim "a minute ago" twenty minutes later — which is worse
 * than an absolute time, because it reads as fresh.
 *
 * Same "never" contract as the rest of this file: `0n` and below render as an em dash.
 */
export function formatUnixRelative(unix: bigint, now: Date = new Date()): string {
  if (unix <= 0n) return "—";

  const deltaSeconds = Number(unix) - Math.floor(now.getTime() / 1000);
  const abs = Math.abs(deltaSeconds);

  const fmt = new Intl.RelativeTimeFormat(appLocale(), { numeric: "auto" });

  for (const { unit, seconds } of RELATIVE_STEPS) {
    if (abs >= seconds) {
      return fmt.format(Math.round(deltaSeconds / seconds), unit);
    }
  }

  // Under a minute. "now" rather than "in 0 seconds".
  return fmt.format(0, "second");
}

/**
 * unix seconds → the CLOCK only ("14:30"), no date.
 *
 * Paired with {@link formatUnixDate} by `StackedDateText`, where the day is on one line and the
 * time on the next — repeating the date on the second line would defeat the point of splitting it.
 * Same "never" contract: `0n` and below render as an em dash.
 */
export function formatUnixTime(unix: bigint): string {
  if (unix <= 0n) return "—";

  return new Date(Number(unix) * 1000).toLocaleTimeString(appLocale(), {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: APP_TIME_ZONE,
  });
}
