import { FinancialReportLine, type FinancialReportPeriod } from "../../gen/warehouse/financial_report/v1/financial_report_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { RowsPage } from "./period";

// LAPORAN KEUANGAN's STATEMENTS — their rows, in SAK EMKM's order, and the one rule every subtotal and total is computed
// by (the-financial-report-is-laba-rugi-and-neraca; drawn and accepted in #449, the-financial-report-prototype-is-accepted).
// The server read (#450, financial_report_service `rows.go`) mirrors these rows and this rule and sends every row's figure;
// the page draws them in this order, each row's look (indent, caps, link) its own here. A line with no source yet is
// DRAWN (`noSource`) and counts as 0 in every total — never left out silently.

/** Which statement — the page's two tabs. */
export type StatementKind = "labaRugi" | "neraca";

/** One term of a computed line: another line's figure, added or taken away. */
export interface Term {
  key: string;
  sign: 1 | -1;
}

const plus = (key: string): Term => ({ key, sign: 1 });
const minus = (key: string): Term => ({ key, sign: -1 });

/**
 * A row of a statement, in the order it is drawn.
 *   heading   a section's name in caps — PENDAPATAN, BEBAN, ASET, KEWAJIBAN, EKUITAS — no figure
 *   line      a figure read from the service that owns it; `noSource` when nothing records it yet (drawn, counted 0)
 *   subtotal  a section's sum — bold, a rule above (Jumlah Pendapatan, Jumlah Aset)
 *   result    a step of the statement (Laba Kotor) — bold, a rule above; `bottom` = THE line (Laba Bersih; Jumlah
 *             Kewajiban dan Ekuitas), emphasised
 *   selisih   what Aset exceeds Kewajiban + Ekuitas by — drawn only when it is not 0
 *             (a-neraca-that-does-not-balance-shows-its-selisih)
 */
export type StatementRow =
  | { kind: "heading"; key: string }
  | {
      kind: "line";
      key: string;
      /** 1 under its heading, 2 under the line above it (Admin & komisi under Biaya marketplace). */
      indent?: 1 | 2;
      /** A line that is a section of its own (HARGA POKOK PENJUALAN) — written in caps, with its figure. */
      caps?: boolean;
      /** Nothing in the app records it yet: drawn with *belum ada sumber*, counted as 0. */
      noSource?: boolean;
      /** The page that lists its rows (a-line-opens-its-rows). */
      link?: RowsPage;
    }
  | { kind: "subtotal"; key: string; sum: Term[] }
  | { kind: "result"; key: string; sum: Term[]; bottom?: boolean }
  | { kind: "selisih"; key: "selisih"; sum: Term[] };

/** A period's figures, by line key — only `line` rows have one; a key that is absent reads 0. */
export type Figures = Record<string, number>;

/** Every row's value — a line's figure (0 with no source), every subtotal, result and the Selisih. */
export type Totals = Record<string, number>;

/**
 * THE ONE RULE EVERY SUBTOTAL AND TOTAL IS COMPUTED BY — no total is typed anywhere. Lines take their figure (0 with no
 * source); subtotals, results and the Selisih add their terms, in the order drawn, so a term is always a row above.
 * Pure: the same rows and figures give the same totals — the server read mirrors it (`rows.go`), and the made-up book
 * of the stories (./sample.ts) is drawn through it.
 */
export function statementTotals(rows: StatementRow[], figures: Figures): Totals {
  const totals: Totals = {};
  for (const row of rows) {
    if (row.kind === "line") totals[row.key] = row.noSource ? 0 : (figures[row.key] ?? 0);
  }
  const sum = (terms: Term[]) => terms.reduce((acc, term) => acc + term.sign * (totals[term.key] ?? 0), 0);

  for (const row of rows) {
    if (row.kind === "subtotal" || row.kind === "result" || row.kind === "selisih") totals[row.key] = sum(row.sum);
  }

  return totals;
}

// ── The statements' rows ─────────────────────────────────────────────────────────────────────────────────────────────

const EXPENSE_LINES = ["gaji", "operasional", "lainnya"] as const;
const EXPENSE_LINK: Record<(typeof EXPENSE_LINES)[number], RowsPage> = {
  gaji: "expensesPayroll",
  operasional: "expensesOperational",
  lainnya: "expensesOther",
};
const expenseLines = (): StatementRow[] =>
  EXPENSE_LINES.map((key) => ({ kind: "line", key, indent: 1, link: EXPENSE_LINK[key] }));

/** A SELLING TEAM'S LABA RUGI — SAK EMKM's order: Pendapatan − HPP = Laba Kotor; − Beban = Laba Bersih. */
const SELLING_LABA_RUGI: StatementRow[] = [
  { kind: "heading", key: "pendapatan" },
  { kind: "line", key: "penjualan", indent: 1, link: "settlementReport" },
  { kind: "line", key: "pendapatanLain", indent: 1, link: "expenses" },
  { kind: "subtotal", key: "jumlahPendapatan", sum: [plus("penjualan"), plus("pendapatanLain")] },
  { kind: "line", key: "hpp", caps: true, link: "analytic" },
  { kind: "result", key: "labaKotor", sum: [plus("jumlahPendapatan"), minus("hpp")] },
  { kind: "heading", key: "beban" },
  // Only the fees the platform NAMES (affiliate, adjustments); admin and commission stay inside its balance unnamed.
  { kind: "line", key: "biayaMarketplace", indent: 1, link: "settlementReport" },
  { kind: "line", key: "adminKomisi", indent: 2, noSource: true },
  { kind: "line", key: "iklan", indent: 1, link: "expensesAds" },
  { kind: "line", key: "ongkosKirim", indent: 1, link: "accountReport" },
  { kind: "line", key: "biayaGudang", indent: 1, link: "liability" },
  ...expenseLines(),
  {
    kind: "subtotal",
    key: "jumlahBeban",
    sum: ["biayaMarketplace", "adminKomisi", "iklan", "ongkosKirim", "biayaGudang", ...EXPENSE_LINES].map(plus),
  },
  { kind: "result", key: "labaBersih", bottom: true, sum: [plus("labaKotor"), minus("jumlahBeban")] },
];

/** A WAREHOUSE'S LABA RUGI — it sells no goods: no HPP, no Laba Kotor. Its income is the handling fees it charged. */
const WAREHOUSE_LABA_RUGI: StatementRow[] = [
  { kind: "heading", key: "pendapatan" },
  { kind: "line", key: "jasaGudang", indent: 1, link: "statement" },
  { kind: "line", key: "pendapatanLain", indent: 1, link: "expenses" },
  { kind: "subtotal", key: "jumlahPendapatan", sum: [plus("jasaGudang"), plus("pendapatanLain")] },
  { kind: "heading", key: "beban" },
  ...expenseLines(),
  { kind: "line", key: "stokHilang", indent: 1, link: "expensesStockLoss" },
  { kind: "subtotal", key: "jumlahBeban", sum: [...EXPENSE_LINES, "stokHilang"].map(plus) },
  { kind: "result", key: "labaBersih", bottom: true, sum: [plus("jumlahPendapatan"), minus("jumlahBeban")] },
];

/**
 * THE ROOT TEAM'S LABA RUGI — the warehouse's WITHOUT Jasa gudang (the-financial-report-prototype-is-accepted, *Not
 * drawn*: the root team's statement; `rows.go` `rootLabaRugi`): it charges no handling fee, so Jumlah Pendapatan is its
 * other income alone.
 */
const ROOT_LABA_RUGI: StatementRow[] = WAREHOUSE_LABA_RUGI.filter((row) => row.key !== "jasaGudang").map((row) =>
  row.key === "jumlahPendapatan" && row.kind === "subtotal" ? { ...row, sum: [plus("pendapatanLain")] } : row,
);

/** Ekuitas, the Selisih and the bottom line — the same for every team type. Modal is READ, never stretched. */
const EQUITY: StatementRow[] = [
  { kind: "heading", key: "ekuitas" },
  // Setoran modal − prive + the accounts' opening balances, to the period's last day — read by the server.
  { kind: "line", key: "modal", indent: 1, link: "accounts" },
  // Every Laba Rugi line from the books' start to the period's start — computed by the server read.
  { kind: "line", key: "labaDitahan", indent: 1 },
  // The Laba Rugi's Laba Bersih of the same period — it opens that tab.
  { kind: "line", key: "labaPeriodeIni", indent: 1, link: "labaRugi" },
  { kind: "subtotal", key: "jumlahEkuitas", sum: [plus("modal"), plus("labaDitahan"), plus("labaPeriodeIni")] },
  { kind: "selisih", key: "selisih", sum: [plus("jumlahAset"), minus("jumlahKewajiban"), minus("jumlahEkuitas")] },
  {
    kind: "result",
    key: "jumlahKewajibanEkuitas",
    bottom: true,
    sum: [plus("jumlahKewajiban"), plus("jumlahEkuitas"), plus("selisih")],
  },
];

/** A SELLING TEAM'S NERACA at a period's last day. */
const SELLING_NERACA: StatementRow[] = [
  { kind: "heading", key: "aset" },
  { kind: "line", key: "kasBank", indent: 1, link: "accountReport" },
  { kind: "line", key: "saldoMarketplace", indent: 1, noSource: true },
  { kind: "line", key: "piutangAntarTim", indent: 1, link: "liability" },
  { kind: "line", key: "piutangMarketplace", indent: 1, link: "settlementAwaiting" },
  { kind: "line", key: "persediaan", indent: 1, link: "products" },
  {
    kind: "subtotal",
    key: "jumlahAset",
    sum: ["kasBank", "saldoMarketplace", "piutangAntarTim", "piutangMarketplace", "persediaan"].map(plus),
  },
  { kind: "heading", key: "kewajiban" },
  { kind: "line", key: "utangAntarTim", indent: 1, link: "liability" },
  { kind: "line", key: "utangPemasok", indent: 1, noSource: true },
  { kind: "subtotal", key: "jumlahKewajiban", sum: [plus("utangAntarTim"), plus("utangPemasok")] },
  ...EQUITY,
];

/** A WAREHOUSE'S NERACA — no Persediaan: the goods it holds are other teams'. Its Utang is the goods it broke or lost. */
const WAREHOUSE_NERACA: StatementRow[] = [
  { kind: "heading", key: "aset" },
  { kind: "line", key: "kasBank", indent: 1, link: "accountReport" },
  { kind: "line", key: "piutangAntarTim", indent: 1, link: "liability" },
  { kind: "subtotal", key: "jumlahAset", sum: [plus("kasBank"), plus("piutangAntarTim")] },
  { kind: "heading", key: "kewajiban" },
  { kind: "line", key: "utangAntarTimBarang", indent: 1, link: "liability" },
  { kind: "subtotal", key: "jumlahKewajiban", sum: [plus("utangAntarTimBarang")] },
  ...EQUITY,
];

/**
 * The rows a team type's statement draws — as the server picks them (`rows.go` `statementRows`): a warehouse its own; the
 * root team the warehouse's Laba Rugi without Jasa gudang and the warehouse's Neraca; every other team a selling team's.
 */
export function statementRows(teamType: TeamType | undefined, kind: StatementKind): StatementRow[] {
  if (teamType === TeamType.WAREHOUSE) return kind === "labaRugi" ? WAREHOUSE_LABA_RUGI : WAREHOUSE_NERACA;
  if (teamType === TeamType.ROOT) return kind === "labaRugi" ? ROOT_LABA_RUGI : WAREHOUSE_NERACA;

  return kind === "labaRugi" ? SELLING_LABA_RUGI : SELLING_NERACA;
}

/**
 * The footnotes under a statement — each an i18n key under `financialReport.footnotes`. The root team's (⚠ my spec, not
 * drawn): no courier note on its Laba Rugi (it bills no courier fees), and on its Neraca only *each column is the
 * balance at its period's last day*.
 */
export function statementFootnotes(teamType: TeamType | undefined, kind: StatementKind): string[] {
  if (teamType === TeamType.ROOT) return kind === "labaRugi" ? [] : ["asOf"];
  const warehouse = teamType === TeamType.WAREHOUSE;
  if (kind === "labaRugi") return warehouse ? ["warehouseCourier"] : ["sellingTiming"];

  return warehouse ? ["warehouseNoStock", "asOf"] : ["asOf"];
}

// ── The server's answer ──────────────────────────────────────────────────────────────────────────────────────────────

/**
 * Each FinancialReportLine of the read (#450) → its row key here. The proto names its values for these keys
 * (financial_report.proto: *named for the accepted prototype's row keys*), so the map is 1:1; a unit test proves every
 * value has a key and every row of every statement has a value.
 */
export const LINE_KEY: Record<Exclude<FinancialReportLine, FinancialReportLine.UNSPECIFIED>, string> = {
  [FinancialReportLine.PENJUALAN]: "penjualan",
  [FinancialReportLine.PENDAPATAN_LAIN]: "pendapatanLain",
  [FinancialReportLine.JUMLAH_PENDAPATAN]: "jumlahPendapatan",
  [FinancialReportLine.HPP]: "hpp",
  [FinancialReportLine.LABA_KOTOR]: "labaKotor",
  [FinancialReportLine.BIAYA_MARKETPLACE]: "biayaMarketplace",
  [FinancialReportLine.ADMIN_KOMISI]: "adminKomisi",
  [FinancialReportLine.IKLAN]: "iklan",
  [FinancialReportLine.ONGKOS_KIRIM]: "ongkosKirim",
  [FinancialReportLine.BIAYA_GUDANG]: "biayaGudang",
  [FinancialReportLine.GAJI]: "gaji",
  [FinancialReportLine.OPERASIONAL]: "operasional",
  [FinancialReportLine.LAINNYA]: "lainnya",
  [FinancialReportLine.JUMLAH_BEBAN]: "jumlahBeban",
  [FinancialReportLine.LABA_BERSIH]: "labaBersih",
  [FinancialReportLine.JASA_GUDANG]: "jasaGudang",
  [FinancialReportLine.STOK_HILANG]: "stokHilang",
  [FinancialReportLine.KAS_BANK]: "kasBank",
  [FinancialReportLine.SALDO_MARKETPLACE]: "saldoMarketplace",
  [FinancialReportLine.PIUTANG_ANTAR_TIM]: "piutangAntarTim",
  [FinancialReportLine.PIUTANG_MARKETPLACE]: "piutangMarketplace",
  [FinancialReportLine.PERSEDIAAN]: "persediaan",
  [FinancialReportLine.JUMLAH_ASET]: "jumlahAset",
  [FinancialReportLine.UTANG_ANTAR_TIM]: "utangAntarTim",
  [FinancialReportLine.UTANG_PEMASOK]: "utangPemasok",
  [FinancialReportLine.UTANG_ANTAR_TIM_BARANG]: "utangAntarTimBarang",
  [FinancialReportLine.JUMLAH_KEWAJIBAN]: "jumlahKewajiban",
  [FinancialReportLine.MODAL]: "modal",
  [FinancialReportLine.LABA_DITAHAN]: "labaDitahan",
  [FinancialReportLine.LABA_PERIODE_INI]: "labaPeriodeIni",
  [FinancialReportLine.JUMLAH_EKUITAS]: "jumlahEkuitas",
  [FinancialReportLine.SELISIH]: "selisih",
  [FinancialReportLine.JUMLAH_KEWAJIBAN_EKUITAS]: "jumlahKewajibanEkuitas",
};

/**
 * One column of the answer as the page draws it: every row's figure as the SERVER sent it (its totals included — the
 * page never re-adds them), or null for a period the team had recorded nothing by (`recorded` false → the column reads
 * `—`). A figure is exact (the-backend-never-rounds-money): the screen rounds it, the file does not.
 */
export function totalsOf(period: FinancialReportPeriod | undefined): Totals | null {
  if (!period?.recorded) return null;
  const totals: Totals = {};
  for (const figure of period.figures) {
    const key = LINE_KEY[figure.line as keyof typeof LINE_KEY];
    if (key !== undefined) totals[key] = figure.noSource ? 0 : figure.amount;
  }

  return totals;
}
