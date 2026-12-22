// ASSETS ▸ ONGOING STOCK's MADE-UP BOOK for Storybook — what the stub (inventoryAnalyticStub.ts) answers
// `metrics/inventory/ongoing` from, as inventory_service serves it (analytic-gains-an-assets-category). It is the book the
// owner accepted the prototype on (backlog #516, pictures in revamp_dev's accepts/516/), kept so the live stories draw the
// accepted pictures over the real wire path (backlog #518). The stories check the screen against its ONE pure fold,
// `ongoingReport`.
//
// WHAT IS ON THE WAY — a selling team's stock between two places (the decision's verdict):
//   · a RESTOCK from its create until it is accepted, cancelled or lost — arrived but not yet accepted still counts;
//   · a WAREHOUSE TRANSFER from its create until it is accepted, cancelled or lost;
//   · a RETURN from the order's *return* mark until the return warehouse accepts it.
// Each figure is a POSITION — what is on the way at a period's END, never summed across periods
// (a-position-is-its-own-stat-type): a day reads at its own end, a week at its Sunday, a month at its last day, a year at
// 31 December — each cut by the range and never a day still to come; an id row and the headline at the range's end.
//
// ⚠ My spec rows of the decision, drawn here:
//   · the warehouse a transaction is under is where the stock HEADS — a restock's warehouse, a transfer's receiving one,
//     a return's return warehouse; a WAREHOUSE reads what heads to it (a transfer it sent reads under the receiver, as
//     Transfer's in-transit does), a seller its own stock, the root team everything;
//   · a restock's supplier is the restock's; a transfer's or a return's units go by their batch's supplier;
//   · a restock is valued at its lines' estimated cost, a transfer at its total, a return at the batch price the order took;
//   · ONE TRANSACTION COUNTS ONCE IN EACH ROW IT TOUCHES — grouped by product or supplier, a restock of two products is a
//     transaction in both rows, so the rows' transaction counts need not add up to the headline;
//   · a warehouse is given the two counts, never the amount (a-warehouse-sees-no-seller-money) — left OUT of its answer,
//     as the server leaves an optional field unset, so the screen drops the column.
//
// THE WORKED FORTNIGHT (n = days ago, Jakarta) — Toko Melati (12) unless named; Gudang Pusat (11), Gudang Cabang (14):
//   R-1  restock  → Pusat   CV Cahaya Abadi (32)   30 × Kaos Polos Hitam + 10 × Kemeja Flanel   9 → accepted today (arrived 2 days ago: still on the way)
//   R-2  restock  → Cabang  PT Sumber Makmur (31)  12 × Sepatu Kanvas                           4 → on the way
//   R-3  restock  → Pusat   Toko Grosir Sinar (33) 50 × Botol Minum + 40 × Kotak Makan          1 → on the way
//   R-4  restock  → Pusat   PT Sumber Makmur (31)   8 × Tas Selempang                           8 → cancelled 5
//   R-5  restock  → Cabang  CV Cahaya Abadi (32)    6 × Kemeja Flanel                           7 → lost 3
//   T-1  transfer Pusat → Cabang                   10 × Kaos Polos Hitam                        3 → accepted 1
//   T-2  transfer Cabang → Pusat                    4 × Sepatu Kanvas                           2 → on the way
//   RT-1 return   → Pusat                           2 × Kemeja Flanel                           6 → accepted 3
//   RT-2 return   → Pusat                           1 × Tas Selempang + 1 × Kaos Polos Hitam     1 → on the way
//   R-6  restock  Toko Kenanga (13) → Pusat  Toko Grosir Sinar (33)  20 × Kotak Makan           5 → on the way
//   RT-3 return   Toko Kenanga (13) → Cabang    3 × Botol Minum                                 2 → on the way
// So Toko Melati's day ends read 4 · 3 · 4 · 3 · 4 · 5 · 4 transactions over the last seven days, and today 4
// transactions, 108 units, Rp 3.625.000 — R-2, T-2, R-3 and RT-2. Before the fortnight, a seeded year of background
// (restocks, a few transfers and returns, every one over before the fortnight starts) fills the months and the years.

import type { MetricDef, TableGroup, TimeGroup } from "../src/features/analytic/catalogue";
import type { MetricBody, ReportFilters, ReportKey, SortDirection } from "../src/features/analytic/provider";
import { SAMPLE_PRODUCTS } from "../src/features/analytic/sample";
import { addDays, jakartaToday } from "../src/lib/jakartaDay";

export const ONGOING_STOCK = "metrics/inventory/ongoing";

/** The three figures, by their proto names (backlog #517's InventoryOngoingMetric). */
export const ONGOING_FIELDS = ["ongoing_transaction_count", "ongoing_count", "ongoing_amount"] as const;

export type OngoingKind = "restock" | "transfer" | "return";

export interface OngoingLine {
  product: string;
  units: number;
  /** What one unit is worth on the way — a restock's estimated cost, a transfer's price, a return's batch price. */
  unitPrice: number;
  supplier: string;
}

export interface OngoingTxn {
  ref: string;
  kind: OngoingKind;
  /** The selling team that owns the stock — the *Penjual* group. */
  seller: string;
  /** Where the stock heads — the *Gudang* group. */
  warehouse: string;
  /** The day it went on the way: a restock's or transfer's create, a return's *return* mark. */
  from: string;
  /** The day it stopped being on the way (accepted, cancelled, lost) — not on the way at that day's end. Absent: still on the way. */
  until?: string;
  lines: OngoingLine[];
}

const ROOT = "1";
export const MELATI = "12";
export const KENANGA = "13";
export const PUSAT = "11";
export const CABANG = "14";

/** The sample's warehouses — a reader that is one of them is a WAREHOUSE caller. */
export const ONGOING_WAREHOUSES = new Set([PUSAT, CABANG]);

const product = (id: string) => SAMPLE_PRODUCTS.find((p) => p.id === id)!;

/** A line of `units` of a sample product at its sample price, under its own supplier unless one is named. */
const line = (id: string, units: number, supplier?: string): OngoingLine => ({
  product: id,
  units,
  unitPrice: product(id).price,
  supplier: supplier ?? product(id).supplier,
});

/** The worked fortnight, relative to `today` (see the header). */
function worked(today: string): OngoingTxn[] {
  const ago = (n: number) => addDays(today, -n);

  return [
    { ref: "R-1", kind: "restock", seller: MELATI, warehouse: PUSAT, from: ago(9), until: ago(0), lines: [line("201", 30), line("202", 10)] },
    { ref: "R-2", kind: "restock", seller: MELATI, warehouse: CABANG, from: ago(4), lines: [line("205", 12)] },
    { ref: "R-3", kind: "restock", seller: MELATI, warehouse: PUSAT, from: ago(1), lines: [line("203", 50), line("204", 40)] },
    { ref: "R-4", kind: "restock", seller: MELATI, warehouse: PUSAT, from: ago(8), until: ago(5), lines: [line("206", 8)] },
    { ref: "R-5", kind: "restock", seller: MELATI, warehouse: CABANG, from: ago(7), until: ago(3), lines: [line("202", 6)] },
    { ref: "T-1", kind: "transfer", seller: MELATI, warehouse: CABANG, from: ago(3), until: ago(1), lines: [line("201", 10)] },
    { ref: "T-2", kind: "transfer", seller: MELATI, warehouse: PUSAT, from: ago(2), lines: [line("205", 4)] },
    { ref: "RT-1", kind: "return", seller: MELATI, warehouse: PUSAT, from: ago(6), until: ago(3), lines: [line("202", 2)] },
    { ref: "RT-2", kind: "return", seller: MELATI, warehouse: PUSAT, from: ago(1), lines: [line("206", 1), line("201", 1)] },
    { ref: "R-6", kind: "restock", seller: KENANGA, warehouse: PUSAT, from: ago(5), lines: [line("204", 20)] },
    { ref: "RT-3", kind: "return", seller: KENANGA, warehouse: CABANG, from: ago(2), lines: [line("203", 3)] },
  ];
}

/** A number in [0, 1), the same for the same seed on every run — FNV-1a, then an avalanche (as sample.ts). */
function seeded(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  h = Math.imul(h, 3266489909);
  h ^= h >>> 16;

  return (h >>> 0) / 4294967296;
}

const between = (seed: string, low: number, high: number) => low + Math.floor(seeded(seed) * (high - low + 1));

/** Each supplier's sample products — a restock buys from one supplier. */
const PRODUCTS_OF: Record<string, string[]> = { "31": ["205", "206"], "32": ["201", "202"], "33": ["203", "204"] };

/**
 * THE BACKGROUND YEAR — a restock every few days (mostly Toko Melati's, now and then Toko Kenanga's), a transfer or a
 * return now and then, each on the way 1–12 days; every one over before the worked fortnight, so the last seven days
 * read exactly the worked transactions.
 */
function background(today: string): OngoingTxn[] {
  const out: OngoingTxn[] = [];
  const lastEnd = addDays(today, -11);

  for (let n = 365; n >= 25; n--) {
    const day = addDays(today, -n);
    const end = (days: number) => {
      const until = addDays(day, days);
      return until < lastEnd ? until : lastEnd;
    };
    const roll = seeded(`og|${day}`);

    if (roll < 0.22) {
      const supplier = ["31", "32", "33"][between(`ogs|${day}`, 0, 2)]!;
      const products = PRODUCTS_OF[supplier]!.filter((_, i) => i === 0 || seeded(`og2|${day}`) < 0.5);
      const cheap = supplier === "33";
      out.push({
        ref: `R-${day}`,
        kind: "restock",
        seller: MELATI,
        warehouse: seeded(`ogw|${day}`) < 0.75 ? PUSAT : CABANG,
        from: day,
        until: end(between(`ogd|${day}`, 3, 12)),
        lines: products.map((p, i) => line(p, cheap ? between(`ogu|${day}|${i}`, 30, 80) : between(`ogu|${day}|${i}`, 5, 30))),
      });
    } else if (roll < 0.27) {
      const p = SAMPLE_PRODUCTS[between(`ogtp|${day}`, 0, SAMPLE_PRODUCTS.length - 1)]!.id;
      out.push({
        ref: `T-${day}`,
        kind: "transfer",
        seller: MELATI,
        warehouse: seeded(`ogtw|${day}`) < 0.5 ? PUSAT : CABANG,
        from: day,
        until: end(between(`ogtd|${day}`, 1, 4)),
        lines: [line(p, between(`ogtu|${day}`, 5, 15))],
      });
    } else if (roll < 0.33) {
      const p = SAMPLE_PRODUCTS[between(`ogrp|${day}`, 0, SAMPLE_PRODUCTS.length - 1)]!.id;
      out.push({
        ref: `RT-${day}`,
        kind: "return",
        seller: MELATI,
        warehouse: PUSAT,
        from: day,
        until: end(between(`ogrd|${day}`, 3, 9)),
        lines: [line(p, between(`ogru|${day}`, 1, 3))],
      });
    }

    if (seeded(`ogk|${day}`) < 0.07) {
      out.push({
        ref: `RK-${day}`,
        kind: "restock",
        seller: KENANGA,
        warehouse: PUSAT,
        from: day,
        until: end(between(`ogkd|${day}`, 3, 10)),
        lines: [line(seeded(`ogkp|${day}`) < 0.5 ? "203" : "204", between(`ogku|${day}`, 20, 60))],
      });
    }
  }

  return out;
}

let cache: { today: string; book: OngoingTxn[] } | undefined;

/** Every made-up transaction — the background year, then the worked fortnight. Built once per day. */
export function ongoingBook(today: string = jakartaToday()): OngoingTxn[] {
  if (cache?.today !== today) cache = { today, book: [...background(today), ...worked(today)] };

  return cache.book;
}

// ── the fold, as the server will read it ─────────────────────────────────────────────────────────

const isTime = (group: TableGroup | "summary"): group is TimeGroup =>
  group === "daily" || group === "weekly" || group === "monthly" || group === "yearly";

/** The Monday a day's week starts on (a-week-is-monday-to-sunday-jakarta). */
function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  return addDays(day, -((d.getUTCDay() + 6) % 7));
}

/** A day's period at a time group, by its first day. */
export function periodOf(day: string, group: TimeGroup): string {
  if (group === "weekly") return mondayOf(day);
  if (group === "monthly") return `${day.slice(0, 7)}-01`;
  if (group === "yearly") return `${day.slice(0, 4)}-01-01`;

  return day;
}

/** The last day of a period, by its first. */
function lastDayOf(first: string, group: TimeGroup): string {
  if (group === "weekly") return addDays(first, 6);
  if (group === "yearly") return `${first.slice(0, 4)}-12-31`;
  if (group === "monthly") {
    const next = new Date(`${first}T00:00:00Z`);
    next.setUTCMonth(next.getUTCMonth() + 1);
    next.setUTCDate(0);

    return next.toISOString().slice(0, 10);
  }

  return first;
}

/** THE EDGE A POSITION IS READ AT — a period's last day, cut by the range, never a day still to come. */
export function edgeOf(group: TableGroup | "summary", key: ReportKey, to: string, today: string = jakartaToday()): string {
  const end = isTime(group) ? lastDayOf(key, group) : to;
  const cut = end < to ? end : to;

  return cut < today ? cut : today;
}

/** On the way at the END of `edge`: gone on the way by then, not yet stopped. */
export const onTheWayAt = (t: OngoingTxn, edge: string) => t.from <= edge && (t.until === undefined || t.until > edge);

/** May `reader` read it? A seller its own stock, a warehouse what heads to it, the root team everything. */
function readable(t: OngoingTxn, reader: string | undefined): boolean {
  if (reader === undefined || reader === ROOT) return true;

  return ONGOING_WAREHOUSES.has(reader) ? t.warehouse === reader : t.seller === reader;
}

/** The lines the filters keep — the seller and warehouse filters narrow the transaction, product and supplier its lines. */
function linesInScope(t: OngoingTxn, f: ReportFilters): OngoingLine[] {
  if (f.team && t.seller !== f.team) return [];
  if (f.warehouse && t.warehouse !== f.warehouse) return [];

  return t.lines.filter((l) => (!f.product || l.product === f.product) && (!f.supplier || l.supplier === f.supplier));
}

function keyOf(t: OngoingTxn, l: OngoingLine, group: TableGroup | "summary"): ReportKey | undefined {
  if (group === "summary") return "";
  if (group === "product") return l.product;
  if (group === "supplier") return l.supplier;
  if (group === "team") return t.seller;
  if (group === "warehouse") return t.warehouse;

  return undefined;
}

export interface OngoingFigures {
  transactions: number;
  units: number;
  amount: number;
}

/**
 * THE ONE PURE FOLD every figure of the stub's Ongoing stock comes from — and what its stories check the screen against. Time
 * groups: one position per period of the range (a quiet one 0). Id groups and the headline: the position at the range's
 * end, a key only when something of it is on the way then; a transaction counted ONCE in each row it touches.
 */
export function ongoingReport(
  reader: string | undefined,
  group: TableGroup | "summary",
  filters: ReportFilters,
  today: string = jakartaToday(),
): Map<ReportKey, OngoingFigures> {
  const book = ongoingBook(today).filter((t) => readable(t, reader));
  const out = new Map<ReportKey, OngoingFigures>();

  const fold = (edge: string, keyed: (t: OngoingTxn, l: OngoingLine) => ReportKey | undefined) => {
    const refs = new Map<ReportKey, Set<string>>();
    for (const t of book) {
      if (!onTheWayAt(t, edge)) continue;
      for (const l of linesInScope(t, filters)) {
        const key = keyed(t, l);
        if (key === undefined) continue;
        const row = out.get(key) ?? { transactions: 0, units: 0, amount: 0 };
        row.units += l.units;
        row.amount += l.units * l.unitPrice;
        out.set(key, row);
        refs.set(key, (refs.get(key) ?? new Set()).add(t.ref));
      }
    }
    for (const [key, set] of refs) out.get(key)!.transactions = set.size;
  };

  if (isTime(group)) {
    const periods: string[] = [];
    for (let day = filters.from; day <= filters.to && day <= today; day = addDays(day, 1)) {
      const p = periodOf(day, group);
      if (periods[periods.length - 1] !== p) periods.push(p);
    }
    for (const p of periods) {
      out.set(p, { transactions: 0, units: 0, amount: 0 });
      fold(edgeOf(group, p, filters.to, today), () => p);
    }

    return out;
  }

  fold(edgeOf(group, "", filters.to, today), (t, l) => keyOf(t, l, group));

  return out;
}

/** The body a reader is given — a warehouse never the amount: the field LEFT OUT, as the server leaves it unset. */
function given(fig: OngoingFigures | undefined, reader: string | undefined): MetricBody {
  const f = fig ?? { transactions: 0, units: 0, amount: 0 };
  const body: MetricBody = { ongoing_transaction_count: f.transactions, ongoing_count: f.units };
  if (reader === undefined || !ONGOING_WAREHOUSES.has(reader)) body.ongoing_amount = f.amount;

  return body;
}

/** The figure a sort names, by its proto name. */
const sortValue = (f: OngoingFigures, field: string) =>
  field === "ongoing_transaction_count" ? f.transactions : field === "ongoing_count" ? f.units : f.amount;

/**
 * THE STUB'S SOURCE — the two steps and the headline over the made-up book, shaped as the provider's sampleService
 * (SampleSource); inventoryAnalyticStub.ts answers MetricSearch / MetricData from it.
 */
export const ongoingSampleSource = {
  /** STEP 1 — the keys with figures, ranked by one field, the key DESC on a tie; limit + 1. */
  search(
    _def: MetricDef,
    req: { groupBy: TableGroup; filters: ReportFilters; field: string; dir: SortDirection; offset: number; limit: number; reader?: string },
  ): { keys: ReportKey[]; hasNext: boolean } {
    const rows = [...ongoingReport(req.reader, req.groupBy, req.filters).entries()];
    const sign = req.dir === "desc" ? -1 : 1;
    const byKey = (a: ReportKey, b: ReportKey) => (isTime(req.groupBy) ? (a < b ? -1 : a > b ? 1 : 0) : Number(a) - Number(b));
    rows.sort(([ka, a], [kb, b]) => sign * (sortValue(a, req.field) - sortValue(b, req.field)) || -byKey(ka, kb));

    const taken = rows.slice(req.offset, req.offset + req.limit + 1);

    return { keys: taken.slice(0, req.limit).map(([key]) => key), hasNext: taken.length > req.limit };
  },

  /** STEP 2 — every asked key, all zero where nothing is on the way. */
  data(_def: MetricDef, groupBy: TableGroup, filters: ReportFilters, keys: ReportKey[], reader?: string): Record<ReportKey, MetricBody> {
    const rolled = ongoingReport(reader, groupBy, filters);

    return Object.fromEntries(keys.map((key) => [key, given(rolled.get(key), reader)]));
  },

  /** THE HEADLINE — the position at the range's end, each transaction once. */
  summary(_def: MetricDef, filters: ReportFilters, reader?: string): MetricBody {
    return given(ongoingReport(reader, "summary", filters).get(""), reader);
  },
};
