// THE 6-MONTH LINE OF A TABLE CELL'S DATE, as the app draws it (lib/datetime.ts `pastHalfYear` behind the four short
// formatters — a-table-date-is-short-and-every-time-is-wib, 🔄 2026-12-12, owner A on #397). Not a spec file — it holds
// no test — so Playwright never runs it.
//
// A short table date carries its YEAR only when its Jakarta day is more than 183 days from Jakarta's today, either way;
// past that line a date-and-time cell also drops its clock (`14 Jun 2026`, no `09:10`). Within it `30 Dec 10:00` /
// `30 Dec` — whatever the year. The old line (the year whenever it was not this year's) made every spec copy of it
// disagree with the app from late December to early January.

/** The app's `HALF_YEAR_DAYS`: more than this many Jakarta days from today, either way, and a cell shows its year. */
export const HALF_YEAR_DAYS = 183;

/** The Jakarta calendar day (`yyyy-mm-dd`) an instant falls on — ms since the epoch, as `Date.now()` gives it. */
export const jakartaDayOfMs = (ms: number): string =>
  new Date(ms).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

const dayNumber = (day: string): number => Date.parse(day.slice(0, 10)) / 86_400_000;

/** True when the Jakarta day `day` (`yyyy-mm-dd…`) is past the 6-month line from today: its cell carries the year. */
export function pastHalfYear(day: string): boolean {
  return Math.abs(dayNumber(day) - dayNumber(jakartaDayOfMs(Date.now()))) > HALF_YEAR_DAYS;
}
