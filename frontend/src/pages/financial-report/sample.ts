import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { type Figures, statementRows, statementTotals } from "./statement";

// LAPORAN KEUANGAN's MADE-UP BOOK — the figures the #449 prototype was accepted on (the-financial-report-prototype-is-
// accepted, pictures 01–18), kept for the page's stories: Storybook's stub of the server read
// (.storybook/financialReportStub.ts) answers from it, through the statements' own rows and rule (./statement.ts), so a
// story drives the real page over the real wire shape. Nothing in the app reads it.

// ── The made-up book ─────────────────────────────────────────────────────────────────────────────────────────────────

/** Both statements' LINES for one period — or null: the team did not exist yet (or recorded nothing at all). */
export interface PeriodFigures {
  labaRugi: Figures;
  neraca: Figures;
}

/** A team's whole book, asked by period — what #450's server read answers. */
export type FiguresFor = (period: { grain: "month" | "year"; key: string }) => PeriodFigures | null;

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

  return (period) => {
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
    // KAS & BANK is the line the made-up book derives, so the book balances as a real one would: what Kewajiban and
    // Ekuitas hold, less every other Aset — computed by the same rule, never typed. The HELD sample adds its gap.
    const short = statementTotals(neraca, { ...position, kasBank: 0 });
    const kasBank = (short.jumlahKewajiban ?? 0) + (short.jumlahEkuitas ?? 0) - (short.jumlahAset ?? 0) + (team.gap?.(end) ?? 0);

    return { labaRugi, neraca: { ...position, kasBank } };
  };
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
