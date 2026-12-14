import { afterEach, describe, expect, it, vi } from "vitest";

import { dateTimeInputToUnix, unixToDateTimeInput } from "./datetime";

// A DATE-AND-TIME FIELD IS A JAKARTA WALL CLOCK ON ANY MACHINE (a-table-date-is-short-and-every-time-is-wib, backlog
// #169). `npm run test:unit` (vitest.unit.config.ts — plain Node, no browser).
//
// The viewer's zone is played by Node's, as in jakartaDay.test.ts: vi.stubEnv sets process.env.TZ, which Node applies to
// every Date at once. Every case runs under zones on both sides of WIB, and `theOldViewerClock` — the parse the fields
// used before, `new Date(y, m, d, hh, mm)` — runs beside it to prove the zones really differ: this file fails for a
// viewer's-clock parse even on a machine sitting in Jakarta.

const ZONES = ["UTC", "America/Los_Angeles", "Asia/Makassar", "Asia/Jayapura", "Asia/Jakarta"] as const;

afterEach(() => {
  vi.unstubAllEnvs();
});

const unix = (iso: string): bigint => BigInt(Math.floor(new Date(iso).getTime() / 1000));

// The old parse, kept here only as the mutant: the typed clock read on the viewer's machine.
function theOldViewerClock(typed: string): bigint {
  const [day, clock] = typed.split("T");
  const [y, m, d] = day!.split("-").map(Number);
  const [hh, mm] = clock!.split(":").map(Number);
  return BigInt(Math.floor(new Date(y!, m! - 1, d!, hh!, mm!).getTime() / 1000));
}

// What a person types, and the one instant it must mean.
const CASES: Array<{ name: string; typed: string; at: string }> = [
  { name: "15:00 WIB", typed: "2026-11-20T15:00", at: "2026-11-20T08:00:00Z" },
  // 00:30 WIB on 30 Nov — a UTC viewer is still on the 29th
  { name: "00:30 WIB, UTC a day behind", typed: "2026-11-30T00:30", at: "2026-11-29T17:30:00Z" },
  // 23:30 WIB on 29 Nov — a Makassar viewer is already on the 30th
  { name: "23:30 WIB, Makassar a day ahead", typed: "2026-11-29T23:30", at: "2026-11-29T16:30:00Z" },
  // 03:00 WIB on New Year's Day — still last year in UTC
  { name: "a new year in Jakarta first", typed: "2027-01-01T03:00", at: "2026-12-31T20:00:00Z" },
];

describe.each(ZONES)("a date-and-time field, the viewer in %s", (zone) => {
  it.each(CASES)("$name: the typed clock is Jakarta's, both ways", ({ typed, at }) => {
    vi.stubEnv("TZ", zone);

    expect(dateTimeInputToUnix(typed)).toBe(unix(at));
    expect(unixToDateTimeInput(unix(at))).toBe(typed);
  });

  it("unset stays unset, and a malformed value is unset", () => {
    vi.stubEnv("TZ", zone);

    expect(dateTimeInputToUnix("")).toBe(0n);
    expect(dateTimeInputToUnix("2026-11-20")).toBe(0n);
    expect(dateTimeInputToUnix("15:00")).toBe(0n);
    expect(unixToDateTimeInput(0n)).toBe("");
  });

  it("seconds, when a value carries them, are kept", () => {
    vi.stubEnv("TZ", zone);

    expect(dateTimeInputToUnix("2026-11-20T15:00:30")).toBe(unix("2026-11-20T08:00:30Z"));
  });
});

describe("the zones really differ", () => {
  it.each(ZONES.filter((zone) => zone !== "Asia/Jakarta"))("the old viewer's-clock parse is wrong in %s", (zone) => {
    vi.stubEnv("TZ", zone);

    for (const { typed, at } of CASES) {
      expect(theOldViewerClock(typed)).not.toBe(unix(at));
    }
  });
});
