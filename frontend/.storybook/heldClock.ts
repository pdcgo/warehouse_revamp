import { dateInputToUnix, formatUnixDate } from "../src/lib/datetime";

// A CLOCK MOVED TO ONE INSTANT, for a story about WHOSE DAY a screen reads (a-table-date-is-short-and-every-time-is-wib:
// every date is Jakarta's, whatever the viewer's machine says). `new Date()` and `Date.now()` read the instant — ticking
// on from it, so nothing waiting on time stalls — until the returned function puts the real clock back. A Date built
// from a value is still that value.
//
// ⚠ THE BROWSER'S ZONE DECIDES WHETHER SUCH A STORY CAN FAIL. Each instant below parts the viewer's day from Jakarta's
// only for a viewer in the zone it names, and the machine these stories are written on is in WIB, where the two never
// part. So the story is also run as that viewer — `STORIES_TZ=UTC` and `STORIES_TZ=Asia/Makassar npx vitest run
// --project=storybook <files>` (vitest.config.ts) — and a story walks BOTH instants, so it fails under either zone.
export function moveTheClock(at: string): () => void {
  const Real = Date;
  const offset = Real.parse(at) - Real.now();

  class Moved extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(Real.now() + offset);
      else super(...(args as [string | number | Date]));
    }

    static now() {
      return Real.now() + offset;
    }
  }
  globalThis.Date = Moved as DateConstructor;

  return () => {
    globalThis.Date = Real;
  };
}

/** An instant where some viewer's day is not Jakarta's, and the Jakarta day a screen must read there. */
export interface SplitDay {
  at: string;
  jakartaDay: string;
}

/** 00:30 WIB on 30 Nov — a UTC viewer is still on the 29th (so from 00:00 to 07:00 WIB, every day). */
export const JAKARTA_AHEAD_OF_UTC: SplitDay = { at: "2026-11-29T17:30:00Z", jakartaDay: "2026-11-30" };

/** 23:30 WIB on 29 Nov — a Makassar (WITA, UTC+8) viewer is already on the 30th (so from 23:00 WIB, every day). */
export const JAKARTA_BEHIND_MAKASSAR: SplitDay = { at: "2026-11-29T16:30:00Z", jakartaDay: "2026-11-29" };

/** Both, in turn — one story fails under either viewer. */
export const SPLIT_DAYS: SplitDay[] = [JAKARTA_AHEAD_OF_UTC, JAKARTA_BEHIND_MAKASSAR];

/** A day as a DatePicker's trigger shows it — the picker's own label, so a story reads the field the way a person does. */
export function dayOnTheTrigger(day: string): string {
  return formatUnixDate(dateInputToUnix(day, false));
}
