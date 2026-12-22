// ASSETS ▸ READY STOCK's MADE-UP BOOK for Storybook — what the stub (inventoryAnalyticStub.ts) answers
// `metrics/inventory/ready` from, as inventory_service serves it with its change fields
// (ready-stock-moves-to-assets-with-its-change). It is the book the owner accepted the prototype on (backlog #516,
// pictures in revamp_dev's accepts/516/), kept so the live stories draw the accepted pictures over the real wire path
// (backlog #518). The stories check the screen against its ONE pure fold, `readyReport`.
//
// READY STOCK — a team's stock on the shelf, now under Assets, FIRST (what is on the shelf, then what is on the way):
//   · on_hand_count / on_hand_value — units on hand and their value at a period's END: POSITIONS, never summed
//     (a-position-is-its-own-stat-type) — a day at its own end, a week at its Sunday, a month at its last day, a year at
//     31 December, each cut by the range and never a day still to come; an id row and the headline at the range's end;
//   · change_count / change_amount — NEW: the position at the period's END minus at its START — a movement within the
//     period, so it adds up (a month's change is its days' changes added up); an id row and the headline over the range.
//     A revaluation (a batch's price corrected) moves the change amount and not the change count.
// Every reader is given all four: a warehouse reads both amounts (a-warehouse-sees-ready-value-but-a-shelf-only-units).
// A seller reads its own stock in every warehouse, a warehouse the stock sitting in it (every seller's), the root team
// everything; the supplier is the batch's.
//
// THE WORKED WEEK (n = days ago, Jakarta) — Toko Melati (12) unless named; Gudang Pusat (11), Gudang Cabang (14). It is
// the same week as Ongoing stock's book (ongoingStockFixtures.ts): what ARRIVES there is accepted onto the shelf here.
//   n6  sold      Pusat  8 Kaos Polos Hitam · 12 Botol Minum        Cabang 3 Sepatu Kanvas          −23 units
//   n5  sold      Pusat  4 Kemeja Flanel · 10 Kotak Makan           Cabang 5 Kaos Polos Hitam       −19
//   n4  sold      Pusat  6 Kaos Polos Hitam · 2 Tas Selempang                                        −8   (Toko Kenanga: Pusat 5 Kotak Makan sold)
//   n3  RT-1 accepted Pusat +2 Kemeja Flanel · T-1 sent Pusat −10 Kaos Polos Hitam · sold Pusat 9 Botol Minum    −17
//   n2  REVALUED  Pusat  Kaos Polos Hitam +Rp 150.000, no unit · T-2 sent Cabang −4 Sepatu Kanvas · sold Pusat 6 Kotak Makan  −10
//   n1  T-1 accepted Cabang +10 Kaos Polos Hitam · sold Pusat 7 Kaos Polos Hitam                     +3   (Toko Kenanga: Pusat 3 Botol Minum sold)
//   n0  R-1 accepted Pusat +30 Kaos Polos Hitam · +10 Kemeja Flanel · sold Pusat 5 Botol Minum       +35
// So Toko Melati's week changes −23 · −19 · −8 · −17 · −10 · +3 · +35 units (−39 for the week) and −Rp 978.000 ·
// −Rp 775.000 · −Rp 460.000 · −Rp 268.500 · −Rp 612.000 · +Rp 135.000 · +Rp 2.517.500 (−Rp 441.000). Before the week, a
// seeded stretch of sales and restocks from an opening 420 days ago fills the months and the years.

import type { MetricDef, TableGroup, TimeGroup } from "../src/features/analytic/catalogue";
import type { MetricBody, ReportFilters, ReportKey, SortDirection } from "../src/features/analytic/provider";
import { SAMPLE_PRODUCTS } from "../src/features/analytic/sample";
import { addDays, jakartaToday } from "../src/lib/jakartaDay";
import { CABANG, KENANGA, MELATI, ONGOING_WAREHOUSES, PUSAT, edgeOf, periodOf } from "./ongoingStockFixtures";

export const READY_STOCK = "metrics/inventory/ready";

/** The four figures, by their proto names — the two positions, then the two change fields (backlog #517). */
export const READY_FIELDS = ["on_hand_count", "on_hand_value", "change_count", "change_amount"] as const;

export type ReadyWhy = "opening" | "sold" | "restock" | "transfer" | "return" | "revalued";

/** One change to a shelf on one day — units and their value; a revaluation moves the value only. */
export interface ReadyMove {
  day: string;
  why: ReadyWhy;
  /** The selling team that owns the stock — the *Penjual* group. */
  seller: string;
  /** Where it sits — the *Gudang* group. */
  warehouse: string;
  product: string;
  /** The batch's supplier — the *Pemasok* group. */
  supplier: string;
  units: number;
  value: number;
}

const ROOT = "1";

const product = (id: string) => SAMPLE_PRODUCTS.find((p) => p.id === id)!;

/** A move of `units` (negative: out) of a sample product at its sample price. */
const move = (day: string, why: ReadyWhy, seller: string, warehouse: string, id: string, units: number): ReadyMove => ({
  day,
  why,
  seller,
  warehouse,
  product: id,
  supplier: product(id).supplier,
  units,
  value: units * product(id).price,
});

/** The worked week, relative to `today` (see the header). */
function worked(today: string): ReadyMove[] {
  const ago = (n: number) => addDays(today, -n);
  const m = (n: number, why: ReadyWhy, warehouse: string, id: string, units: number) => move(ago(n), why, MELATI, warehouse, id, units);

  return [
    m(6, "sold", PUSAT, "201", -8),
    m(6, "sold", PUSAT, "203", -12),
    m(6, "sold", CABANG, "205", -3),
    m(5, "sold", PUSAT, "202", -4),
    m(5, "sold", PUSAT, "204", -10),
    m(5, "sold", CABANG, "201", -5),
    m(4, "sold", PUSAT, "201", -6),
    m(4, "sold", PUSAT, "206", -2),
    move(ago(4), "sold", KENANGA, PUSAT, "204", -5),
    m(3, "return", PUSAT, "202", 2),
    m(3, "transfer", PUSAT, "201", -10),
    m(3, "sold", PUSAT, "203", -9),
    { ...m(2, "revalued", PUSAT, "201", 0), value: 150_000 },
    m(2, "transfer", CABANG, "205", -4),
    m(2, "sold", PUSAT, "204", -6),
    m(1, "transfer", CABANG, "201", 10),
    m(1, "sold", PUSAT, "201", -7),
    move(ago(1), "sold", KENANGA, PUSAT, "203", -3),
    m(0, "restock", PUSAT, "201", 30),
    m(0, "restock", PUSAT, "202", 10),
    m(0, "sold", PUSAT, "203", -5),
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

/** Every shelf of the book: a seller's product in a warehouse, and the most it sells in a day. */
const SHELVES: { seller: string; warehouse: string; product: string; most: number }[] = [
  { seller: MELATI, warehouse: PUSAT, product: "201", most: 4 },
  { seller: MELATI, warehouse: PUSAT, product: "202", most: 3 },
  { seller: MELATI, warehouse: PUSAT, product: "203", most: 12 },
  { seller: MELATI, warehouse: PUSAT, product: "204", most: 10 },
  { seller: MELATI, warehouse: PUSAT, product: "205", most: 2 },
  { seller: MELATI, warehouse: PUSAT, product: "206", most: 2 },
  { seller: MELATI, warehouse: CABANG, product: "201", most: 3 },
  { seller: MELATI, warehouse: CABANG, product: "202", most: 2 },
  { seller: MELATI, warehouse: CABANG, product: "205", most: 2 },
  { seller: KENANGA, warehouse: PUSAT, product: "203", most: 8 },
  { seller: KENANGA, warehouse: PUSAT, product: "204", most: 8 },
  { seller: KENANGA, warehouse: CABANG, product: "203", most: 6 },
];

/** Below it a shelf is restocked the same day — so no shelf runs dry before the worked week takes its units. */
const RESTOCK_BELOW = 40;

/**
 * THE BACKGROUND — each shelf opens 420 days ago, then sells most days and is restocked whenever it runs low, up to the
 * end of 7 days ago: the worked week's opening position.
 */
function background(today: string): ReadyMove[] {
  const out: ReadyMove[] = [];

  for (const s of SHELVES) {
    const tag = `${s.seller}|${s.warehouse}|${s.product}`;
    let stock = between(`rdo|${tag}`, 60, 160);
    out.push(move(addDays(today, -420), "opening", s.seller, s.warehouse, s.product, stock));

    for (let n = 419; n >= 7; n--) {
      const day = addDays(today, -n);
      if (seeded(`rds|${tag}|${day}`) < 0.6) {
        const sold = Math.min(stock, between(`rdu|${tag}|${day}`, 1, s.most));
        stock -= sold;
        out.push(move(day, "sold", s.seller, s.warehouse, s.product, -sold));
      }
      if (stock < RESTOCK_BELOW) {
        const bought = between(`rdr|${tag}|${day}`, 60, 140);
        stock += bought;
        out.push(move(day, "restock", s.seller, s.warehouse, s.product, bought));
      }
    }
  }

  return out;
}

let cache: { today: string; book: ReadyMove[] } | undefined;

/** Every made-up move — the background, then the worked week. Built once per day. */
export function readyBook(today: string = jakartaToday()): ReadyMove[] {
  if (cache?.today !== today) cache = { today, book: [...background(today), ...worked(today)] };

  return cache.book;
}

// ── the fold, as the server will read it ─────────────────────────────────────────────────────────

const isTime = (group: TableGroup | "summary"): group is TimeGroup =>
  group === "daily" || group === "weekly" || group === "monthly" || group === "yearly";

/** May `reader` read it? A seller its own stock, a warehouse the stock sitting in it, the root team everything. */
function readable(m: ReadyMove, reader: string | undefined): boolean {
  if (reader === undefined || reader === ROOT) return true;

  return ONGOING_WAREHOUSES.has(reader) ? m.warehouse === reader : m.seller === reader;
}

function inScope(m: ReadyMove, f: ReportFilters): boolean {
  return (
    (!f.team || m.seller === f.team) &&
    (!f.warehouse || m.warehouse === f.warehouse) &&
    (!f.product || m.product === f.product) &&
    (!f.supplier || m.supplier === f.supplier)
  );
}

function keyOf(m: ReadyMove, group: TableGroup | "summary"): ReportKey | undefined {
  if (group === "summary") return "";
  if (group === "product") return m.product;
  if (group === "supplier") return m.supplier;
  if (group === "team") return m.seller;
  if (group === "warehouse") return m.warehouse;

  return undefined;
}

export interface ReadyFigures {
  units: number;
  value: number;
  changeUnits: number;
  changeValue: number;
}

const empty = (): ReadyFigures => ({ units: 0, value: 0, changeUnits: 0, changeValue: 0 });

/**
 * THE ONE PURE FOLD every figure of the stub's Ready stock comes from — and what its stories check the screen against. Time
 * groups: one row per period of the range — the position at its end, the change from its start (cut by the range) to
 * that end. Id groups and the headline: the position at the range's end and the change over the range, a key only when
 * it has stock then or its stock moved in the range.
 */
export function readyReport(
  reader: string | undefined,
  group: TableGroup | "summary",
  filters: ReportFilters,
  today: string = jakartaToday(),
): Map<ReportKey, ReadyFigures> {
  const book = readyBook(today).filter((m) => readable(m, reader) && inScope(m, filters));
  const out = new Map<ReportKey, ReadyFigures>();

  const fold = (start: string, edge: string, keyed: (m: ReadyMove) => ReportKey | undefined) => {
    for (const m of book) {
      if (m.day > edge) continue;
      const key = keyed(m);
      if (key === undefined) continue;
      const row = out.get(key) ?? empty();
      row.units += m.units;
      row.value += m.value;
      if (m.day >= start) {
        row.changeUnits += m.units;
        row.changeValue += m.value;
      }
      out.set(key, row);
    }
  };

  if (isTime(group)) {
    const periods: string[] = [];
    for (let day = filters.from; day <= filters.to && day <= today; day = addDays(day, 1)) {
      const p = periodOf(day, group);
      if (periods[periods.length - 1] !== p) periods.push(p);
    }
    for (const p of periods) {
      out.set(p, empty());
      fold(p > filters.from ? p : filters.from, edgeOf(group, p, filters.to, today), () => p);
    }

    return out;
  }

  fold(filters.from, edgeOf(group, "", filters.to, today), (m) => keyOf(m, group));
  for (const [key, row] of out) {
    if (row.units === 0 && row.value === 0 && row.changeUnits === 0 && row.changeValue === 0) out.delete(key);
  }

  return out;
}

/** The body a reader is given — all four figures, to a warehouse too. */
function given(fig: ReadyFigures | undefined): MetricBody {
  const f = fig ?? empty();

  return { on_hand_count: f.units, on_hand_value: f.value, change_count: f.changeUnits, change_amount: f.changeValue };
}

/** The figure a sort names, by its proto name. */
const sortValue = (f: ReadyFigures, field: string) =>
  field === "on_hand_count" ? f.units : field === "on_hand_value" ? f.value : field === "change_count" ? f.changeUnits : f.changeValue;

/**
 * THE STUB'S SOURCE — the two steps and the headline over the made-up book, shaped as the provider's sampleService
 * (SampleSource); inventoryAnalyticStub.ts answers MetricSearch / MetricData from it.
 */
export const readySampleSource = {
  /** STEP 1 — the keys with figures, ranked by one field, the key DESC on a tie; limit + 1. */
  search(
    _def: MetricDef,
    req: { groupBy: TableGroup; filters: ReportFilters; field: string; dir: SortDirection; offset: number; limit: number; reader?: string },
  ): { keys: ReportKey[]; hasNext: boolean } {
    const rows = [...readyReport(req.reader, req.groupBy, req.filters).entries()];
    const sign = req.dir === "desc" ? -1 : 1;
    const byKey = (a: ReportKey, b: ReportKey) => (isTime(req.groupBy) ? (a < b ? -1 : a > b ? 1 : 0) : Number(a) - Number(b));
    rows.sort(([ka, a], [kb, b]) => sign * (sortValue(a, req.field) - sortValue(b, req.field)) || -byKey(ka, kb));

    const taken = rows.slice(req.offset, req.offset + req.limit + 1);

    return { keys: taken.slice(0, req.limit).map(([key]) => key), hasNext: taken.length > req.limit };
  },

  /** STEP 2 — every asked key, all zero where the reader holds nothing of it. */
  data(_def: MetricDef, groupBy: TableGroup, filters: ReportFilters, keys: ReportKey[], reader?: string): Record<ReportKey, MetricBody> {
    const rolled = readyReport(reader, groupBy, filters);

    return Object.fromEntries(keys.map((key) => [key, given(rolled.get(key))]));
  },

  /** THE HEADLINE — the position at the range's end, the change over the range. */
  summary(_def: MetricDef, filters: ReportFilters, reader?: string): MetricBody {
    return given(readyReport(reader, "summary", filters).get(""));
  },
};
