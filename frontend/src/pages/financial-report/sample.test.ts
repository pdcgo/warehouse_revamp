import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { daySpine } from "../../lib/period";
import { SAMPLE_BOOKS } from "./sample";
import { type Figures, statementRows, statementTotals } from "./statement";

// THE MADE-UP DAYS ADD UP (harian-is-a-period-beside-bulanan-and-tahunan, drawn in #454): the stories' book answers
// a day from its month's lines split over the month's days, so a month's days sum, line by line, to exactly its Bulanan
// figures, and the last day's Neraca is the month's. The clock stands where the stories' does: 15 December 2026, noon.

const MELATI = SAMPLE_BOOKS["12"]!;
const GUDANG = SAMPLE_BOOKS["11"]!;

beforeAll(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T05:00:00Z"));
});
afterAll(() => {
  vi.useRealTimers();
});

const summed = (days: Figures[]): Figures => {
  const out: Figures = {};
  for (const lines of days) for (const [key, value] of Object.entries(lines)) out[key] = (out[key] ?? 0) + value;

  return out;
};

const daysOf = (book: typeof MELATI, from: string, to: string) =>
  daySpine(from, to).map((day) => {
    const held = book({ grain: "day", key: day });
    if (!held) throw new Error(`no ${day}`);
    return held;
  });

describe("the stories' made-up days", () => {
  it("a past month's days sum to its Bulanan Laba Rugi, line by line", () => {
    for (const [book, m, last] of [
      [MELATI, "2026-11", "30"],
      [GUDANG, "2026-11", "30"],
      [MELATI, "2026-02", "28"],
    ] as const) {
      const days = daysOf(book, `${m}-01`, `${m}-${last}`);
      expect(summed(days.map((d) => d.labaRugi))).toEqual(book({ grain: "month", key: m })!.labaRugi);
    }
  });

  it("this month's days so far sum to the month as the book holds it", () => {
    const days = daysOf(MELATI, "2026-12-01", "2026-12-15");
    expect(summed(days.map((d) => d.labaRugi))).toEqual(MELATI({ grain: "month", key: "2026-12" })!.labaRugi);
  });

  it("the last day's Neraca is the month's — and today's is this month's so far", () => {
    const rows = statementRows(TeamType.SELLING, "neraca");
    for (const [d, m] of [
      ["2026-11-30", "2026-11"],
      ["2026-12-15", "2026-12"],
    ] as const) {
      const onTheDay = statementTotals(rows, MELATI({ grain: "day", key: d })!.neraca);
      const month = statementTotals(rows, MELATI({ grain: "month", key: m })!.neraca);
      expect({ aset: onTheDay.jumlahAset, kas: onTheDay.kasBank, bottom: onTheDay.jumlahKewajibanEkuitas }).toEqual({
        aset: month.jumlahAset,
        kas: month.kasBank,
        bottom: month.jumlahKewajibanEkuitas,
      });
    }
  });

  it("every day's Neraca balances, and its Laba periode ini is the day's Laba Bersih", () => {
    const laba = statementRows(TeamType.SELLING, "labaRugi");
    const neraca = statementRows(TeamType.SELLING, "neraca");
    for (const held of daysOf(MELATI, "2026-11-01", "2026-12-15")) {
      const n = statementTotals(neraca, held.neraca);
      expect(n.jumlahKewajibanEkuitas).toBe(n.jumlahAset);
      expect(held.neraca.labaPeriodeIni).toBe(statementTotals(laba, held.labaRugi).labaBersih);
    }
  });

  it("a quiet day records nothing, and its Neraca stands as the day before's", () => {
    const quiet = MELATI({ grain: "day", key: "2026-11-15" })!;
    expect(Object.values(quiet.labaRugi).every((v) => v === 0)).toBe(true);
    const rows = statementRows(TeamType.SELLING, "neraca");
    const before = statementTotals(rows, MELATI({ grain: "day", key: "2026-11-14" })!.neraca);
    expect(statementTotals(rows, quiet.neraca).jumlahAset).toBe(before.jumlahAset);
  });

  it("no day after today, none before the team began", () => {
    expect(MELATI({ grain: "day", key: "2026-12-16" })).toBeNull();
    expect(MELATI({ grain: "day", key: "2025-02-28" })).toBeNull();
  });
});
