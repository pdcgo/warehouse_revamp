// HUTANG & PIUTANG on the Analytic composer — LiabilityAnalyticService as Storybook's stub (analytic-gains-a-hutang-and-
// piutang-category, live since 2026-12-21 — the-hutang-piutang-prototype-is-accepted; the contract is
// liability_analytic.proto, its header comment the spec).
//
// It plays the rules liability_service keeps, from made-up pairs that ADD UP, so the pictures can be checked:
//   - a pair's position at a day's end is the sum of its legs up to that day (the ledger's `balance_after`);
//   - A PAIR COUNTS ON ONE SIDE ONLY, BY ITS NET (the-grain-is-the-team-pair): split PER PAIR at each edge — Hutang is
//     what the team owes on the pairs it owes, Piutang what it is owed on the others — then summed, never netted across
//     pairs, so a pair that turns over leaves one side and enters the other;
//   - Awal / Akhir are POSITIONS at the key's two edges (a-position-is-its-own-stat-type) — Awal at the end of the day
//     before its first day in the window, Akhir at the end of its last; a period cut by the range has its edges at the
//     range; Perubahan = Akhir − Awal; a week is Monday to Sunday (a-week-is-monday-to-sunday-jakarta);
//   - a team reads its OWN pairs, by COUNTERPARTY a row per other team; the ROOT team reads EVERY team, by COUNTERPARTY a
//     row per TEAM with that team's own totals, by time the totals of every team (its 🔄 2026-12-21, owner B) — so its
//     Hutang and its Piutang are always equal;
//   - the date range is the only filter; a CS or a warehouse's staff is REFUSED, as the request's policy refuses them.
//
// ONE exported pure function, `liabilityReport`, is the rule: the stub answers with it and the stories assert with it,
// and liability_service reads it in SQL (metric_query.go).

import { getOption } from "@bufbuild/protobuf";
import { Code, ConnectError, type ServiceImpl } from "@connectrpc/connect";

import { GroupType, SortType } from "../src/gen/warehouse/analytic_base/v1/analytic_pb";
import { LiabilityAnalyticService, MetricDataRequestSchema } from "../src/gen/warehouse/liability/v1/liability_analytic_pb";
import { Role, request_policy } from "../src/gen/warehouse/role_base/v1/role_pb";
import { timeSpine } from "../src/features/analytic/provider";
import { addDays, jakartaToday } from "../src/lib/jakartaDay";
import { sessionScenario } from "./sessionScenario";

export const PAYABLE = "metrics/liabilities/payable";
export const RECEIVABLE = "metrics/liabilities/receivable";
export const ROOT_TEAM = 1n;

// ── The pairs ──────────────────────────────────────────────────────────────────────────────────

/** A leg, `daysAgo` days before today: `amount` > 0 — the seller owes the warehouse more (a fee), < 0 — less (a payment
 *  the warehouse accepted, or the warehouse coming to owe the seller: broken stock at a count). */
interface Leg {
  daysAgo: number;
  amount: number;
}

interface PairFixture {
  seller: bigint;
  warehouse: bigint;
  legs: Leg[];
}

/** A fee a day from `start` days ago to yesterday, each week's paid down to nothing on the week's payment day. */
function feesPaidWeekly(start: number, feeOf: (d: number) => number, paidOn: (d: number) => boolean) {
  const legs: Leg[] = [];
  let unpaid = 0;

  for (let d = start; d >= 1; d--) {
    const fee = feeOf(d);
    if (fee !== 0) {
      legs.push({ daysAgo: d, amount: fee });
      unpaid += fee;
    }
    if (paidOn(d) && unpaid > 0) {
      legs.push({ daysAgo: d, amount: -unpaid });
      unpaid = 0;
    }
  }

  return { legs, unpaid };
}

/**
 * TOKO MELATI (12) ↔ GUDANG PUSAT (11) — Melati owes Pusat its warehouse fees, paid each week. It stands at Rp 1.000.000
 * at yesterday's end and a Rp 200.000 fee posts today (acceptance given 1).
 */
function melatiPusat(): Leg[] {
  const { legs, unpaid } = feesPaidWeekly(400, (d) => 100_000 + ((d * 37) % 7) * 25_000, (d) => d % 7 === 3);

  return [{ daysAgo: 401, amount: 1_000_000 - unpaid }, ...legs, { daysAgo: 0, amount: 200_000 }];
}

/**
 * TOKO MELATI (12) ↔ GUDANG CABANG (14) — THE PAIR THAT TURNS OVER (acceptance given 4): Melati owes Cabang Rp 300.000 at
 * yesterday's end, nothing moved this week, and today a count finds Rp 500.000 of Melati's stock broken in Cabang — so
 * Cabang owes Melati Rp 200.000 at today's end.
 */
function melatiCabang(): Leg[] {
  const { legs, unpaid } = feesPaidWeekly(
    400,
    (d) => (d % 10 === 0 ? 150_000 : 0),
    (d) => d % 30 === 15,
  );

  return [{ daysAgo: 401, amount: 300_000 - unpaid }, ...legs, { daysAgo: 0, amount: -500_000 }];
}

/** TOKO KENANGA (13) ↔ GUDANG PUSAT (11) — fees every other day, paid every two weeks, one more fee today. */
function kenangaPusat(): Leg[] {
  const { legs } = feesPaidWeekly(
    400,
    (d) => (d % 2 === 0 ? 120_000 + (d % 3) * 30_000 : 0),
    (d) => d % 14 === 6,
  );

  return [{ daysAgo: 401, amount: 400_000 }, ...legs, { daysAgo: 0, amount: 90_000 }];
}

const PAIRS = (): PairFixture[] => [
  { seller: 12n, warehouse: 11n, legs: melatiPusat() },
  { seller: 12n, warehouse: 14n, legs: melatiCabang() },
  { seller: 13n, warehouse: 11n, legs: kenangaPusat() },
  // A QUIET PAIR — Anggrek owes Pusat Rp 450.000 since two months ago, nothing since: a key, shown with its position.
  { seller: 15n, warehouse: 11n, legs: [{ daysAgo: 60, amount: 450_000 }] },
  // A WAREHOUSE THAT OWES — Cabang owes Kenanga Rp 150.000 for stock broken at a count three weeks ago.
  { seller: 13n, warehouse: 14n, legs: [{ daysAgo: 20, amount: -150_000 }] },
  // A SQUARE PAIR — Anggrek ran up Rp 300.000 with Cabang and paid it: still a key, at Rp 0.
  {
    seller: 15n,
    warehouse: 14n,
    legs: [
      { daysAgo: 90, amount: 300_000 },
      { daysAgo: 75, amount: -300_000 },
    ],
  },
];

/**
 * ONE TEAM'S SIDE OF A PAIR — the other team, the day of the pair's first leg, and the pair's position at a day's end
 * from this team's side: POSITIVE = the other team owes this one (Piutang), negative = this one owes it (Hutang).
 */
export interface PairSide {
  team: bigint;
  counterparty: bigint;
  firstDay: string;
  balanceAt: (day: string) => number;
}

/** Every pair from both of its sides, dated from today (Jakarta). */
export function pairSides(): PairSide[] {
  const today = jakartaToday();

  return PAIRS().flatMap((pair) => {
    const legs = pair.legs.map((l) => ({ day: addDays(today, -l.daysAgo), amount: l.amount }));
    const owedByTheSeller = (day: string) => legs.reduce((s, l) => (l.day <= day ? s + l.amount : s), 0);
    const firstDay = legs.reduce((min, l) => (l.day < min ? l.day : min), legs[0]!.day);

    return [
      { team: pair.seller, counterparty: pair.warehouse, firstDay, balanceAt: (day: string) => -owedByTheSeller(day) },
      { team: pair.warehouse, counterparty: pair.seller, firstDay, balanceAt: (day: string) => owedByTheSeller(day) },
    ];
  });
}

// ── The rule ───────────────────────────────────────────────────────────────────────────────────

/** A key's figures, by the metric messages' JS field names. */
export interface LiabilityFigures {
  payableOpening: number;
  payableClosing: number;
  payableChange: number;
  receivableOpening: number;
  receivableClosing: number;
  receivableChange: number;
}

/**
 * THE FIGURES OF SOME PAIRS OVER A WINDOW — each pair's position at the window's two edges (Awal: the end of the day
 * before `from`; Akhir: the end of `to`), SPLIT PER PAIR — Hutang = Σ max(−balance, 0), Piutang = Σ max(balance, 0) —
 * and Perubahan = Akhir − Awal.
 */
export function liabilityFigures(sides: PairSide[], from: string, to: string): LiabilityFigures {
  const before = addDays(from, -1);
  let payableOpening = 0;
  let payableClosing = 0;
  let receivableOpening = 0;
  let receivableClosing = 0;

  for (const side of sides) {
    const opening = side.balanceAt(before);
    const closing = side.balanceAt(to);
    payableOpening += Math.max(-opening, 0);
    payableClosing += Math.max(-closing, 0);
    receivableOpening += Math.max(opening, 0);
    receivableClosing += Math.max(closing, 0);
  }

  return {
    payableOpening,
    payableClosing,
    payableChange: payableClosing - payableOpening,
    receivableOpening,
    receivableClosing,
    receivableChange: receivableClosing - receivableOpening,
  };
}

export type LiabilityGroup = "summary" | "daily" | "weekly" | "monthly" | "yearly" | "counterparty";

/** The last day of the period starting on `key`. */
function periodEnd(key: string, group: "daily" | "weekly" | "monthly" | "yearly"): string {
  const d = new Date(`${key}T00:00:00Z`);
  if (group === "weekly") d.setUTCDate(d.getUTCDate() + 6);
  if (group === "monthly") d.setUTCMonth(d.getUTCMonth() + 1, 0);
  if (group === "yearly") d.setUTCFullYear(d.getUTCFullYear(), 11, 31);

  return d.toISOString().slice(0, 10);
}

/**
 * THE REPORT A READER IS GIVEN — every key of `group` over [from, to] with its figures, in key order:
 *   summary        one key, "" — the window's edges over every pair the reader reads (the headline);
 *   a time group   every period the window touches, a quiet one included, its edges cut by the range;
 *   counterparty   a team reader: one row per OTHER team of its pairs; the ROOT team: one row per TEAM, its own totals.
 * A pair is a key once it has a leg before the window's end — a quiet or a square one included. The reader's pairs
 * only, never another team's; the root team reads every team's.
 */
export function liabilityReport(reader: bigint, group: LiabilityGroup, from: string, to: string): Map<string, LiabilityFigures> {
  const sides = pairSides().filter((s) => reader === ROOT_TEAM || s.team === reader);
  const out = new Map<string, LiabilityFigures>();

  if (group === "summary") {
    out.set("", liabilityFigures(sides, from, to));
    return out;
  }

  if (group === "counterparty") {
    const keyOf = (s: PairSide) => (reader === ROOT_TEAM ? s.team : s.counterparty);
    const held = sides.filter((s) => s.firstDay <= to);
    for (const key of [...new Set(held.map(keyOf))].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))) {
      out.set(
        key.toString(),
        liabilityFigures(
          held.filter((s) => keyOf(s) === key),
          from,
          to,
        ),
      );
    }

    return out;
  }

  for (const key of timeSpine(from, to, group)) {
    const end = periodEnd(key, group);
    out.set(key, liabilityFigures(sides, key < from ? from : key, end < to ? end : to));
  }

  return out;
}

// ── LiabilityAnalyticService ─────────────────────────────────────────────────────────────────────

/**
 * What the stub was ASKED, so a story can read the DATA a reader received — a story resets it in its own beforeEach. A
 * call is recorded BEFORE the role check, so a refused one shows too: a role the request refuses is never to be asked at
 * all (the-hutang-piutang-prototype-is-accepted, *a link a role may not read*), and a story pins that with `length 0`.
 */
export const liabilityAnalyticCalls: { rpc: "metricSearch" | "metricData"; teamId: bigint; groupBy: GroupType; metricIds: string[] }[] =
  [];

export function resetLiabilityAnalyticCalls() {
  liabilityAnalyticCalls.length = 0;
}

const GROUP_OF: Partial<Record<GroupType, LiabilityGroup>> = {
  [GroupType.SUMMARY]: "summary",
  [GroupType.DAILY]: "daily",
  [GroupType.WEEKLY]: "weekly",
  [GroupType.MONTHLY]: "monthly",
  [GroupType.YEARLY]: "yearly",
  [GroupType.COUNTERPARTY]: "counterparty",
};

/** The request's policy, read off the contract: the Kewajiban menu's readers and the root team. The admin team's monitor
 *  reads too (the-admin-team-monitors-read-only) — its role here is the monitored team's owner on screen. */
const READERS = getOption(MetricDataRequestSchema, request_policy).roles;
const MONITORS = [Role.ADMIN_OWNER, Role.ADMIN_ADMINISTRATOR];

function mayRead() {
  if (!READERS.includes(sessionScenario.role) && !MONITORS.includes(sessionScenario.role)) {
    throw new ConnectError("permission denied", Code.PermissionDenied);
  }
}

type AnyFilter = { f: { case: string | undefined; value?: unknown } };

/** The date range — the only filter, and a required one. */
function rangeOf(filters: AnyFilter[]): { from: string; to: string } {
  let range: { from: string; to: string } | undefined;
  for (const item of filters) {
    if (item.f.case !== "dateRangeFilter") {
      throw new ConnectError(`the Hutang & Piutang metrics do not support ${item.f.case}`, Code.InvalidArgument);
    }
    const value = item.f.value as { dateMin: string; dateMax: string };
    range = { from: value.dateMin, to: value.dateMax };
  }
  if (!range || !range.from || !range.to) {
    throw new ConnectError("the Hutang & Piutang metrics require a date range", Code.InvalidArgument);
  }

  return range;
}

function groupOf(group: GroupType): LiabilityGroup {
  const g = GROUP_OF[group];
  if (!g) throw new ConnectError(`the Hutang & Piutang metrics cannot be grouped by ${GroupType[group]}`, Code.InvalidArgument);

  return g;
}

function checkMetrics(ids: string[]) {
  for (const id of ids) {
    if (id !== PAYABLE && id !== RECEIVABLE) throw new ConnectError(`this service does not serve "${id}"`, Code.InvalidArgument);
  }
}

const payableOf = (f: LiabilityFigures) => ({
  payableOpening: f.payableOpening,
  payableClosing: f.payableClosing,
  payableChange: f.payableChange,
});
const receivableOf = (f: LiabilityFigures) => ({
  receivableOpening: f.receivableOpening,
  receivableClosing: f.receivableClosing,
  receivableChange: f.receivableChange,
});
const ZERO: LiabilityFigures = {
  payableOpening: 0,
  payableClosing: 0,
  payableChange: 0,
  receivableOpening: 0,
  receivableClosing: 0,
  receivableChange: 0,
};

const camel = (name: string) => name.replace(/_([a-z])/g, (_, c: string) => c.toUpperCase());

export const liabilityAnalyticService: Partial<ServiceImpl<typeof LiabilityAnalyticService>> = {
  metricSearch: (req) => {
    const metricId = req.sort?.metricId ?? "";
    liabilityAnalyticCalls.push({ rpc: "metricSearch", teamId: req.teamId, groupBy: req.groupBy, metricIds: [metricId] });
    mayRead();
    checkMetrics([metricId]);
    const { from, to } = rangeOf(req.filters as AnyFilter[]);
    const group = groupOf(req.groupBy);
    if (group === "summary") throw new ConnectError("a headline is not searched", Code.InvalidArgument);

    const field = camel(req.sort?.field ?? "") as keyof LiabilityFigures;
    const prefix = metricId === PAYABLE ? "payable" : "receivable";
    if (!field.startsWith(prefix)) throw new ConnectError(`${metricId} has no field ${req.sort?.field}`, Code.InvalidArgument);

    const time = group !== "counterparty";
    const desc = req.sort?.sortType !== SortType.ASC;
    const byKey = (a: string, b: string) => (time ? (a < b ? -1 : a > b ? 1 : 0) : Number(a) - Number(b));
    const ranked = [...liabilityReport(req.teamId, group, from, to).entries()].sort(
      ([ka, a], [kb, b]) => (desc ? b[field] - a[field] : a[field] - b[field]) || -byKey(ka, kb),
    );
    const offset = req.page?.offset ?? 0;
    const limit = req.page?.limit ?? 20;
    const page = ranked.slice(offset, offset + limit + 1);
    const keys = page.slice(0, limit).map(([k]) => k);

    return {
      keys: time ? { k: { case: "days", value: { days: keys } } } : { k: { case: "ids", value: { ids: keys.map((k) => BigInt(k)) } } },
      hasNext: page.length > limit,
    };
  },

  metricData: (req) => {
    liabilityAnalyticCalls.push({ rpc: "metricData", teamId: req.teamId, groupBy: req.groupBy, metricIds: [...req.metricIds] });
    mayRead();
    checkMetrics(req.metricIds);
    const { from, to } = rangeOf(req.filters as AnyFilter[]);
    const group = groupOf(req.groupBy);
    const report = liabilityReport(req.teamId, group, from, to);
    const asOfUnix = BigInt(Math.floor(Date.now() / 1000));

    if (group === "summary") {
      const total = report.get("") ?? ZERO;

      return {
        asOfUnix,
        metricDatas: req.metricIds.map((id) =>
          id === PAYABLE
            ? { m: { case: "payableSummary" as const, value: payableOf(total) } }
            : { m: { case: "receivableSummary" as const, value: receivableOf(total) } },
        ),
      };
    }

    const asked =
      req.keys?.k.case === "days" ? req.keys.k.value.days : req.keys?.k.case === "ids" ? req.keys.k.value.ids.map(String) : [];
    const at = (k: string) => report.get(k) ?? ZERO;
    const items = <T,>(of: (f: LiabilityFigures) => T) => ({ items: Object.fromEntries(asked.map((k) => [k, of(at(k))])) });

    return {
      asOfUnix,
      metricDatas: req.metricIds.map((id) => {
        if (group === "counterparty") {
          return id === PAYABLE
            ? { m: { case: "payableById" as const, value: items(payableOf) } }
            : { m: { case: "receivableById" as const, value: items(receivableOf) } };
        }

        return id === PAYABLE
          ? { m: { case: "payableByDay" as const, value: items(payableOf) } }
          : { m: { case: "receivableByDay" as const, value: items(receivableOf) } };
      }),
    };
  },
};
