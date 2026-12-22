import { type DateRange } from "../../components/datetime/DateRangePicker";
import { ExpenseKind } from "../../gen/warehouse/expense/v1/expense_pb";
import { dateInputToUnix, formatPeriod, formatUnixDate } from "../../lib/datetime";
import { addDays } from "../../lib/jakartaDay";
import { monthRange } from "../../lib/period";
import { dateRangeCodec, oneOfCodec, useUrlState } from "../../lib/urlState";

// LAPORAN KEUANGAN's PERIOD and where each line's rows are (the-financial-report-is-laba-rugi-and-neraca, its rows
// *period* and *a line opens its rows*; accepted as drawn in #449, the-financial-report-prototype-is-accepted).
//
//   Harian    a day   — the Laba Rugi of that day, the Neraca at its end; beside the day before (today: so far, *berjalan*)
//   Bulanan   a month — the Laba Rugi over it, the Neraca at its last day; beside the month before
//   Tahunan   a year  — the same, beside the year before (SAK shows two periods)
//
// Harian is a PERIOD, not a tab (harian-is-a-period-beside-bulanan-and-tahunan; drawn in #454, read by #455, live in
// #456). The address carries it with the account report's own keys — `?grain=day|month|year` and `?range=<from>..<to>`
// (its `dateRangeCodec`) — so a link to the page reads the same as a link to Laporan Akun; this month is the default and
// leaves both out.

/** How long a period is — PeriodGrainPicker's three grains, Harian first (the shortest, as the picker orders them). */
export type ReportGrain = "day" | "month" | "year";
export const REPORT_GRAINS: ReportGrain[] = ["day", "month", "year"];

/** One period: `2026-12-15` for a day, `2026-12` for a month, `2026` for a year. */
export interface ReportPeriod {
  grain: ReportGrain;
  key: string;
}

/** Its first and last day, `yyyy-mm-dd`. */
export function periodRange(period: ReportPeriod): { from: string; to: string } {
  if (period.grain === "day") return { from: period.key, to: period.key };
  if (period.grain === "year") return { from: `${period.key}-01-01`, to: `${period.key}-12-31` };

  return monthRange(period.key);
}

// ── The address ──────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page's two tabs, as the address names them. */
export const REPORT_TABS = ["laba-rugi", "neraca"] as const;
export type ReportTab = (typeof REPORT_TABS)[number];

/** What the address holds — the tab and the period — and how the page moves them. */
export interface ReportAddress {
  tab: ReportTab;
  setTab: (tab: ReportTab) => void;
  period: ReportPeriod;
  pick: (next: ReportPeriod) => void;
}

/**
 * THE TAB AND THE PERIOD LIVE IN THE ADDRESS (a-lists-filters-live-in-the-url, *As drawn* 9): `?tab=`, and the account
 * report's own period keys and codecs, `?grain=` and `?range=` — Laba Rugi and this month are the defaults, left out
 * (the page still opens on Bulanan, this month — harian-is-a-period-beside-bulanan-and-tahunan). Read once, by the page,
 * which reads the statement for it and hands it to the view. `today` (Jakarta) is the last day there is.
 */
export function useReportAddress(thisMonth: string, today: string): ReportAddress {
  const [tab, setTab] = useUrlState<ReportTab>("tab", "laba-rugi", oneOfCodec(REPORT_TABS));
  const [grain, setGrain] = useUrlState<ReportGrain>("grain", "month", oneOfCodec(REPORT_GRAINS));
  const [range, setRange] = useUrlState("range", rangeOf({ grain: "month", key: thisMonth }), dateRangeCodec);

  return {
    tab,
    setTab,
    period: periodOf(grain, range, thisMonth, today),
    pick: (next) => {
      setGrain(next.grain);
      setRange(rangeOf(next));
    },
  };
}

/** The period before it — the day before, the month before, or the year before. */
export function previousPeriod(period: ReportPeriod): ReportPeriod {
  if (period.grain === "day") return { grain: "day", key: addDays(period.key, -1) };
  if (period.grain === "year") return { grain: "year", key: String(Number(period.key) - 1) };

  const [y, m] = period.key.split("-").map(Number) as [number, number];
  return { grain: "month", key: m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}` };
}

/** What the Laba Rugi's column says — `15 Des 2026`, `Desember 2026`, or `2026`. */
export function periodLabel(period: ReportPeriod): string {
  if (period.grain === "day") return periodEndLabel(period);

  return formatPeriod(period.key, period.grain);
}

/** What the Neraca's column says — its last day, `31 Des 2026` (a day's: the day itself, at its end). */
export function periodEndLabel(period: ReportPeriod): string {
  return formatUnixDate(dateInputToUnix(periodRange(period).to, false));
}

/**
 * The period a grain switch lands on (⚠ my spec, harian-is-a-period-beside-bulanan-and-tahunan, *As drawn* 9): a DAY
 * opens on today in this month (or this year), else on the month's (the year's) last day; a month or a year opens on
 * the one the day is in. Month ↔ year keep #451's rule: a year on the month's year, a month on this month in this year,
 * else on that year's December.
 */
export function switchedPeriod(period: ReportPeriod, next: ReportGrain, thisMonth: string, today: string): ReportPeriod {
  if (next === period.grain) return period;
  if (next === "day") {
    if (period.grain === "year") return { grain: "day", key: period.key === today.slice(0, 4) ? today : `${period.key}-12-31` };
    return { grain: "day", key: period.key === thisMonth ? today : monthRange(period.key).to };
  }
  if (period.grain === "day") return { grain: next, key: next === "year" ? period.key.slice(0, 4) : period.key.slice(0, 7) };
  if (next === "year") return { grain: "year", key: period.key.slice(0, 4) };

  return { grain: "month", key: period.key === thisMonth.slice(0, 4) ? thisMonth : `${period.key}-12` };
}

/** The address's `range` for a period — absolute, its first to its last day. */
export function rangeOf(period: ReportPeriod): DateRange {
  return { kind: "absolute", ...periodRange(period) };
}

/**
 * The period an address names — its grain, and the day (month, year) the range starts in. A range the page cannot read
 * as one whole period (a relative `1m`, a hand-typed span) opens this month, as a bare link does; on Harian anything but
 * ONE readable day up to today — a day it cannot read, a span, one after today, or no range at all — opens today
 * (*As drawn* 4). The range a bad `?range=` decodes to is this MONTH's (the address's default), so a day's range is
 * taken only when it starts and ends on the same real calendar day: its 1st is never read as the day.
 */
export function periodOf(grain: ReportGrain, range: DateRange, thisMonth: string, today: string): ReportPeriod {
  const from = range.kind === "absolute" ? range.from : "";
  if (grain === "year") return { grain, key: /^\d{4}-/.test(from) ? from.slice(0, 4) : thisMonth.slice(0, 4) };
  if (grain === "day") {
    const oneDay = range.kind === "absolute" && range.to === from && isCalendarDay(from) && from <= today;
    return { grain, key: oneDay ? from : today };
  }

  return { grain: "month", key: /^\d{4}-\d{2}-/.test(from) ? from.slice(0, 7) : thisMonth };
}

/** `yyyy-mm-dd` naming a day the calendar has — `2026-02-30` and `2026-13-01` are not. */
function isCalendarDay(day: string): boolean {
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!parts) return false;
  const [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const at = new Date(Date.UTC(y, m - 1, d));

  return at.getUTCFullYear() === y && at.getUTCMonth() === m - 1 && at.getUTCDate() === d;
}

// ── A line's rows ────────────────────────────────────────────────────────────────────────────────────────────────────

/** The page a line opens (a-line-opens-its-rows). */
export type RowsPage =
  | "settlementReport"
  | "settlementAwaiting"
  | "expenses"
  | "expensesAds"
  | "expensesPayroll"
  | "expensesOperational"
  | "expensesOther"
  | "expensesStockLoss"
  | "analytic"
  | "accountReport"
  | "accounts"
  | "liability"
  | "statement"
  | "products"
  | "labaRugi";

/** Each page's name, for the line's hint — the menu's own words. */
export const ROWS_PAGE_NAME: Record<RowsPage, string> = {
  settlementReport: "nav.settlementReport",
  settlementAwaiting: "financialReport.pages.settlementAwaiting",
  expenses: "nav.expenses",
  expensesAds: "nav.expenses",
  expensesPayroll: "nav.expenses",
  expensesOperational: "nav.expenses",
  expensesOther: "nav.expenses",
  expensesStockLoss: "nav.expenses",
  analytic: "nav.analytic",
  accountReport: "nav.accountsReport",
  accounts: "nav.financialAccounts",
  liability: "nav.liability",
  statement: "nav.statement",
  products: "nav.products",
  labaRugi: "financialReport.tabs.labaRugi",
};

const EXPENSE_KIND: Partial<Record<RowsPage, ExpenseKind>> = {
  expensesAds: ExpenseKind.ADS,
  expensesPayroll: ExpenseKind.PAYROLL,
  expensesOperational: ExpenseKind.OPERATIONAL,
  expensesOther: ExpenseKind.OTHER,
  expensesStockLoss: ExpenseKind.STOCK_LOSS,
};

/**
 * Where a line's rows are, carrying the period wherever that page reads one from its address:
 *   Laporan Penyelesaian, Laporan Akun, Laporan (the daily statement) — `?range=<from>..<to>`, by month over a year
 *   Biaya                — `?month=yyyy-mm` (and `?kind=` for a group); it has no year, so a year opens its December
 *   Analitik             — `?r=<from>..<to>` (its own key)
 *   Kewajiban, Penyelesaian's Belum cair, Produk, Akun Keuangan — a position today, no period to carry
 *   Laba Rugi            — this page's own tab, the same period
 *
 * On a DAY (⚠ my spec, harian-is-a-period-beside-bulanan-and-tahunan *a link to another page*): a page that reads days
 * opens on that same day — Laporan Penyelesaian, Laporan Akun and Laporan read `?range=` by day (their default grain),
 * Analitik its `?r=`, and Biaya its `?range=` (the order list's date range since #460, so it reads a day too: the 🔄
 * line under that decision). Its month and year links keep #451's `?month=` (an old link Biaya still opens).
 */
export function rowsPageHref(page: RowsPage, period: ReportPeriod): string {
  const { from, to } = periodRange(period);
  const range = `range=${from}..${to}`;
  const byMonth = period.grain === "year" ? "&grain=month" : "";
  const grainParam = period.grain === "month" ? "" : `&grain=${period.grain}`;

  switch (page) {
    case "settlementReport":
      return `/settlement/report?${range}${byMonth}`;
    case "settlementAwaiting":
      return "/settlement?tab=awaiting";
    case "analytic":
      return `/analytic?r=${from}..${to}`;
    case "accountReport":
      return `/financial-accounts/report?${range}${byMonth}`;
    case "statement":
      return `/statement?${range}${byMonth}`;
    case "accounts":
      return "/financial-accounts";
    case "liability":
      return "/liability";
    case "products":
      return "/products";
    case "labaRugi":
      return `/financial-report?tab=laba-rugi${grainParam}&${range}`;
    default: {
      const kind = EXPENSE_KIND[page];
      const kindParam = kind !== undefined ? `&kind=${kind}` : "";
      if (period.grain === "day") return `/expenses?${range}${kindParam}`;
      const month = period.grain === "year" ? `${period.key}-12` : period.key.slice(0, 7);
      return `/expenses?month=${month}${kindParam}`;
    }
  }
}
