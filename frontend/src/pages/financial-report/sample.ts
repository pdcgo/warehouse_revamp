import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { jakartaToday } from "../../lib/jakartaDay";
import { daySpine, monthRange } from "../../lib/period";
import { type Figures, statementRows, statementTotals } from "./statement";

// LAPORAN KEUANGAN's MADE-UP BOOK — the figures the #449 prototype was accepted on (the-financial-report-prototype-is-
// accepted, pictures 01–18), kept for the page's stories: Storybook's stub of the server read
// (.storybook/financialReportStub.ts) answers from it, through the statements' own rows and rule (./statement.ts), so a
// story drives the real page over the real wire shape. Nothing in the app reads it.
//
// It answers a DAY too (harian-is-a-period-beside-bulanan-and-tahunan, drawn in #454): each month's lines split over
// its days, so a month's days add up to exactly its Bulanan figures (see THE DAYS, below).

// ── The made-up book ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Both statements' LINES for one period — or null: the team did not exist yet (or recorded nothing at all). */
export interface PeriodFigures {
  labaRugi: Figures;
  neraca: Figures;
}

/** A team's whole book, asked by period — what #450's server read answers (a day: #455's). */
export type FiguresFor = (period: { grain: "day" | "month" | "year"; key: string }) => PeriodFigures | null;

interface SampleTeam {
  teamType: TeamType;
  /** The first month the team recorded anything. */
  firstMonth: string;
  /** A month's Laba Rugi lines. */
  month: (m: string, i: number) => Figures;
  /** The Neraca lines read as of a month's last day — every one but Kas & Bank and the two laba lines. */
  position: (m: string, i: number) => Figures;
  /** What Aset exceeds Kewajiban + Ekuitas by, as of a month's last day (the HELD sample) — 0 for a book that balances. */
  gap?: (m: string) => number;
  /** The days the team recorded nothing at all. */
  quiet?: string[];
}

/** `yyyy-mm` + n months. */
function addMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const at = y * 12 + (m - 1) + n;

  return `${Math.floor(at / 12)}-${String((at % 12) + 1).padStart(2, "0")}`;
}

/** Every month from `from` to `to`, both ends kept. */
function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to; m = addMonth(m, 1)) out.push(m);

  return out;
}

/** Rounded to the thousand, as a figure on a statement reads. */
const k = (n: number) => Math.round(n / 1000) * 1000;
/** A small, steady wave over the months — so no two months read the same. */
const wave = (i: number, depth: number) => 1 + depth * Math.sin(i * 1.7) + 0.012 * i;

const sum = (a: Figures, b: Figures): Figures => {
  const out: Figures = { ...a };
  for (const [key, value] of Object.entries(b)) out[key] = (out[key] ?? 0) + value;

  return out;
};

/** A team's book over periods: a month or a year of Laba Rugi, and the Neraca at the period's last day. */
function bookOf(team: SampleTeam, lastMonth: string): FiguresFor {
  const index = (m: string) => monthsBetween(team.firstMonth, m).length - 1;
  const laba = statementRows(team.teamType, "labaRugi");
  const neraca = statementRows(team.teamType, "neraca");
  const labaBersih = (m: string) => statementTotals(laba, team.month(m, index(m))).labaBersih ?? 0;

  // KAS & BANK is the line the made-up book derives, so the book balances as a real one would: what Kewajiban and
  // Ekuitas hold, less every other Aset — computed by the same rule, never typed. The HELD sample adds its gap.
  const balanced = (position: Figures, gap: number): Figures => {
    const short = statementTotals(neraca, { ...position, kasBank: 0 });
    const kasBank = (short.jumlahKewajiban ?? 0) + (short.jumlahEkuitas ?? 0) - (short.jumlahAset ?? 0) + gap;

    return { ...position, kasBank };
  };

  // ONE DAY: its share of its month's lines (splitMonth), and the Neraca at its END — the position
  // moved from the month before's end toward this month's by the share of the month's business done by then (a quiet day
  // moves nothing), Modal as the month's; Laba ditahan every earlier month's and day's Laba Bersih, Laba periode ini the
  // day's own. So the last day's Neraca is the month's, and its days' Laba Rugi add up to the month's.
  const dayOf = (day: string): PeriodFigures | null => {
    const m = day.slice(0, 7);
    if (m < team.firstMonth || m > lastMonth) return null;
    const split = splitMonth(team.month(m, index(m)), m, jakartaToday(), team.quiet ?? []);
    const i = split.days.indexOf(day);
    if (i < 0) return null;

    const labaRugi = split.lines[i]!;
    const end = team.position(m, index(m));
    const start = m > team.firstMonth ? team.position(addMonth(m, -1), index(m) - 1) : {};
    const position: Figures = { modal: end.modal ?? 0 };
    for (const [key, value] of Object.entries(end)) {
      if (key !== "modal") position[key] = k((start[key] ?? 0) + (value - (start[key] ?? 0)) * split.reached[i]!);
    }
    const before = monthsBetween(team.firstMonth, addMonth(m, -1)).reduce((acc, mm) => acc + labaBersih(mm), 0);
    const earlierDays = split.lines.slice(0, i).reduce((acc, lines) => acc + (statementTotals(laba, lines).labaBersih ?? 0), 0);

    return {
      labaRugi,
      neraca: balanced(
        { ...position, labaDitahan: before + earlierDays, labaPeriodeIni: statementTotals(laba, labaRugi).labaBersih ?? 0 },
        team.gap?.(m) ?? 0,
      ),
    };
  };

  return (period) => {
    if (period.grain === "day") return dayOf(period.key);
    const months = period.grain === "year" ? monthsBetween(`${period.key}-01`, `${period.key}-12`) : [period.key];
    const held = months.filter((m) => m >= team.firstMonth && m <= lastMonth);
    if (held.length === 0) return null;

    const end = held[held.length - 1]!;
    const labaRugi = held.reduce((acc, m) => sum(acc, team.month(m, index(m))), {} as Figures);
    const before = monthsBetween(team.firstMonth, addMonth(held[0]!, -1));
    const position: Figures = {
      ...team.position(end, index(end)),
      labaDitahan: before.reduce((acc, m) => acc + labaBersih(m), 0),
      labaPeriodeIni: statementTotals(laba, labaRugi).labaBersih ?? 0,
    };

    return { labaRugi, neraca: balanced(position, team.gap?.(end) ?? 0) };
  };
}

// ── THE DAYS (#454) ──────────────────────────────────────────────────────────────────────────────────────────────────
//
// A month's lines split over its days — made up, but shaped like a shop's month:
//   every day, by the day's weight    Penjualan, HPP, Biaya marketplace, Iklan, Biaya gudang · Jasa gudang
//                                      — weekends heavier, the platforms' sale days (10.10, 11.11, 12.12) much heavier
//   on its own days                   Gaji the 1st · Operasional every fifth day from the 3rd · Ongkos kirim every third
//                                      day · Lainnya the 6th and 20th · Pendapatan lain-lain the 10th and 24th · Stok
//                                      hilang/rusak the 9th and (three times as much) the 18th
//   today                             about half a day — the stories' clock stands at noon
//   a quiet day                       nothing at all (Toko Melati paused its shops on Sunday 15 November 2026)
// Rounded to the thousand; what rounding leaves goes to the line's heaviest day, so a month's days sum exactly to it.
// This month is split over the days up to today, so they add up to the month's figure as the book holds it.

/** Which day of the week weighs what — a shop sells most at the weekend. 0 = Sunday. */
const WEEKDAY = [1.18, 1.06, 0.94, 0.92, 0.96, 1.0, 1.12];
/** The platforms' sale days. */
const SALE_DAY: Record<string, number> = { "10-10": 1.8, "11-11": 2.4, "12-12": 3.1 };
const EVERY_DAY = new Set(["penjualan", "hpp", "biayaMarketplace", "iklan", "biayaGudang", "jasaGudang"]);
/** The lines booked on their own days of the month — each day's share of the line. */
const ON_DAYS: Record<string, Record<number, number>> = {
  gaji: { 1: 1 },
  operasional: { 3: 1, 8: 1, 13: 1, 18: 1, 23: 1, 28: 1 },
  ongkosKirim: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [2 + 3 * i, 1])),
  lainnya: { 6: 1, 20: 1 },
  pendapatanLain: { 10: 1, 24: 1 },
  stokHilang: { 9: 1, 18: 3 },
};

const weekdayOf = (day: string) => new Date(`${day}T00:00:00Z`).getUTCDay();

function dayWeight(day: string, today: string): number {
  const d = Number(day.slice(8));
  const w = WEEKDAY[weekdayOf(day)]! * (SALE_DAY[day.slice(5)] ?? 1) * (1 + 0.06 * Math.sin(d * 1.3));

  return day === today ? w * 0.45 : w;
}

/** `total` split over `weights` in whole thousands; what rounding leaves goes to the heaviest day. */
function splitTotal(total: number, weights: number[]): number[] {
  const all = weights.reduce((a, b) => a + b, 0);
  if (all === 0) return weights.map(() => 0);
  const out = weights.map((w) => Math.floor((total * w) / all / 1000) * 1000);
  const heaviest = weights.indexOf(Math.max(...weights));
  out[heaviest] = (out[heaviest] ?? 0) + total - out.reduce((a, b) => a + b, 0);

  return out;
}

/**
 * A month's lines over its days that have begun by `today`: each day's lines, and how much of the month's business was
 * done by each day's end (0 → 1, the last day 1) — what the made-up Neraca moves by.
 */
function splitMonth(month: Figures, m: string, today: string, quietDays: string[]) {
  const { from, to } = monthRange(m);
  const days = daySpine(from, to < today ? to : today);
  const quiet = new Set(quietDays);
  const lines: Figures[] = days.map(() => ({}));
  for (const [line, total] of Object.entries(month)) {
    const own = ON_DAYS[line];
    let weights = days.map((day) => {
      if (quiet.has(day)) return 0;
      if (EVERY_DAY.has(line) || !own) return dayWeight(day, today);
      return own[Number(day.slice(8))] ?? 0;
    });
    // A line whose own days have not come yet this month falls on the days that have.
    if (weights.every((w) => w === 0)) weights = days.map((day) => (quiet.has(day) ? 0 : 1));
    splitTotal(total, weights).forEach((amount, i) => {
      lines[i]![line] = amount;
    });
  }
  const business = days.map((day) => (quiet.has(day) ? 0 : dayWeight(day, today)));
  const all = business.reduce((a, b) => a + b, 0);
  let done = 0;
  const reached = business.map((w) => {
    done += w;
    return all === 0 ? 1 : done / all;
  });

  return { days, lines, reached };
}

/** The month every sample book runs to — the stories' "this month". */
export const SAMPLE_THIS_MONTH = "2026-12";

/** A selling team's month, scaled to its size: what it sold drives what it paid for the goods and to sell them. */
const sellingMonth =
  (baseSales: number, payroll: number) =>
  (_m: string, i: number): Figures => {
    const sales = k(baseSales * wave(i, 0.06));
    return {
      penjualan: sales,
      pendapatanLain: k(baseSales * 0.0115 * wave(i + 3, 0.3)),
      hpp: k(sales * 0.62),
      biayaMarketplace: k(sales * 0.041),
      iklan: k(sales * 0.088),
      ongkosKirim: k(baseSales * 0.0152 * wave(i + 1, 0.2)),
      biayaGudang: k(sales * 0.028),
      gaji: payroll,
      operasional: k(baseSales * 0.0239 * wave(i + 2, 0.15)),
      lainnya: k(baseSales * 0.0051 * wave(i + 5, 0.4)),
    };
  };

/** A selling team's position at a month's end, scaled the same way. */
const sellingPosition = (baseSales: number, i: number): Figures => ({
  piutangAntarTim: k(baseSales * 0.0067 * wave(i, 0.5)),
  piutangMarketplace: k(baseSales * 0.3475 * wave(i + 4, 0.1)),
  persediaan: k(baseSales * 0.9187 * wave(i + 1, 0.08)),
  utangAntarTim: k(baseSales * 0.0248 * wave(i + 2, 0.25)),
});

/** Toko Melati (selling, team 12) — trading since March 2025, a book that balances. */
const MELATI: SampleTeam = {
  teamType: TeamType.SELLING,
  firstMonth: "2025-03",
  month: sellingMonth(186_450_000, 12_000_000),
  // It paused its shops on Sunday 15 November 2026 — a day with nothing recorded.
  quiet: ["2026-11-15"],
  position: (m, i) => ({
    ...sellingPosition(186_450_000, i),
    // Setoran modal 100 jt + the accounts' opening balances 25 jt (⚠ as drawn: opening balances are equity), 20 jt
    // more in June 2026, a prive of 7,5 jt in November 2026.
    modal: 125_000_000 + (m >= "2026-06" ? 20_000_000 : 0) - (m >= "2026-11" ? 7_500_000 : 0),
  }),
};

/** Gudang Pusat (warehouse, team 11) — since January 2025; November 2026 is a loss (a costly write-off). */
const GUDANG_PUSAT: SampleTeam = {
  teamType: TeamType.WAREHOUSE,
  firstMonth: "2025-01",
  month: (m, i) => ({
    jasaGudang: k(28_640_000 * wave(i, 0.05)),
    pendapatanLain: k(450_000 * wave(i + 2, 0.4)),
    gaji: 16_500_000,
    operasional: k(6_850_000 * wave(i + 1, 0.1)),
    lainnya: k(400_000 * wave(i + 3, 0.5)),
    stokHilang: m === "2026-11" ? 14_750_000 : k(1_250_000 * wave(i + 4, 0.6)),
  }),
  position: (m, i) => ({
    piutangAntarTim: k(31_500_000 * wave(i, 0.08)),
    // The goods it broke or lost — November's write-off still owed at the month's end.
    utangAntarTimBarang: m === "2026-11" ? 16_200_000 : k(2_100_000 * wave(i + 1, 0.3)),
    modal: 58_000_000,
  }),
};

/** Toko Kenanga (selling, team 13) — the HELD sample: its Aset exceeds Kewajiban + Ekuitas by a round figure. */
const KENANGA: SampleTeam = {
  teamType: TeamType.SELLING,
  firstMonth: "2025-08",
  month: sellingMonth(124_300_000, 9_000_000),
  position: (_m, i) => ({ ...sellingPosition(124_300_000, i), modal: 130_000_000 }),
  // Read from separate services, the figures do not meet yet: 12,5 jt at the end of December, 8 jt at November's.
  gap: (m) => (m === "2026-12" ? 12_500_000 : m === "2026-11" ? 8_000_000 : 0),
};

/**
 * The ROOT team (1) — its own money (#451's ⚠ not-drawn row: the warehouse's lines without Jasa gudang): no handling
 * fee, a little other income, its office's costs; on its Neraca only its accounts — no liability names the root team.
 */
const KANTOR_PUSAT: SampleTeam = {
  teamType: TeamType.ROOT,
  firstMonth: "2025-06",
  month: (_m, i) => ({
    pendapatanLain: k(850_000 * wave(i, 0.3)),
    gaji: 9_500_000,
    operasional: k(4_200_000 * wave(i + 1, 0.1)),
    lainnya: k(300_000 * wave(i + 2, 0.5)),
    stokHilang: 0,
  }),
  position: () => ({ piutangAntarTim: 0, utangAntarTimBarang: 0, modal: 250_000_000 }),
};

/** Each sample team's book, by team id — the stories' data. */
export const SAMPLE_BOOKS: Record<string, FiguresFor> = {
  "1": bookOf(KANTOR_PUSAT, SAMPLE_THIS_MONTH),
  "12": bookOf(MELATI, SAMPLE_THIS_MONTH),
  "11": bookOf(GUDANG_PUSAT, SAMPLE_THIS_MONTH),
  "13": bookOf(KENANGA, SAMPLE_THIS_MONTH),
};

/** A NEW TEAM (Toko Anggrek, team 15) — nothing recorded anywhere: every period answers null. */
export const EMPTY_BOOK: FiguresFor = () => null;
