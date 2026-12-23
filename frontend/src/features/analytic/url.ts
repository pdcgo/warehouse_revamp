// A REPORT'S STATE IS ITS URL (the-report-lives-in-the-url): the metrics, the group, the filters, the sort, the page and
// the view (the-table-and-the-graph-are-tabs). *Open in new tab* opens the same report — that is the compare view, for
// now (compare-in-another-tab-for-now) — a refresh keeps it, and a link can be sent. A link carries the REPORT, never any
// access: whoever opens it sees only what their role and team allow.
//
//   ?g=shop&m=metrics/orders/created,metrics/settlement&r=30d&shop=13&s=metrics/orders/created:created_count:desc&p=2&n=20&v=graph
//   ?g=account&m=metrics/financial_accounts&r=30d&acc=1301,1303
//
// Read forgivingly: a malformed value is ignored and the report opens without it — never an error page. A metric the
// link names that no longer exists, cannot be read by the link's group, or is not offered to the reader's role
// (catalogue.ts offeredTo — Hutang & Piutang for a CS or a warehouse's staff) is dropped. A link whose group NONE of its
// metrics can follow any more (Return Stock by supplier) opens on the first group they can, its metrics kept.

import type { DateRange } from "../../components/datetime/DateRangePicker";
import { type MetricDef, type TableGroup, groupOffered, isTimeGroup, metricById, tableGroups } from "./catalogue";
import type { ReportSort } from "./provider";

export interface ReportState {
  groupBy: TableGroup;
  metricIds: string[];
  range: DateRange;
  shop: string;
  product: string;
  supplier: string;
  /** The seller, the warehouse and the user a metric books a fact to (the-team-group-is-the-seller). "" = every. */
  team: string;
  warehouse: string;
  user: string;
  /** The team's own financial accounts, one or several (finance-filters-by-account) — `acc=1301,1303`. [] = every. */
  accounts: string[];
  /** null → the default sort for the group and the metrics (`defaultSort`). */
  sort: ReportSort | null;
  page: number;
  pageSize: number;
  view: ReportView;
}

/** How the rows are drawn — one at a time, the table by default (the-table-and-the-graph-are-tabs). */
export type ReportView = "table" | "graph";

export const DEFAULT_RANGE: DateRange = { kind: "relative", days: 30 };
export const PAGE_SIZES = [10, 20, 50];

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d+$/;

// THE PERIOD IN THE LINK — `r=7d` (days), `r=3m` (months, counted on the calendar; a year is `12m`), or
// `r=2026-10-01..2026-10-31`. A relative range stays relative, so a link opened tomorrow still means "the last 3 months"
// (the-quick-ranges-are-days-then-months-then-years). The same text as the lists' `dateRangeCodec` (lib/urlState.ts),
// read more strictly: a report has no All dates and no open end, so `all` and `..2026-10-31` fall back to the default,
// as before (backlog #457: a month preset used to be written `undefinedd` and snapped back to the last 30 days).
function parseRange(raw: string | null): DateRange {
  if (!raw) return DEFAULT_RANGE;

  const days = /^(\d{1,3})d$/.exec(raw);
  if (days) return { kind: "relative", days: Number(days[1]) };

  const months = /^(\d{1,3})m$/.exec(raw);
  if (months && Number(months[1]) >= 1) return { kind: "relative", months: Number(months[1]) };

  const [from, to] = raw.split("..");
  if (from && to && DAY.test(from) && DAY.test(to) && from <= to) return { kind: "absolute", from, to };

  return DEFAULT_RANGE;
}

function formatRange(range: DateRange): string {
  if (range.kind === "absolute") return `${range.from}..${range.to}`;

  return range.months !== undefined ? `${range.months}m` : `${range.days}d`;
}

function parseSort(raw: string | null, groupBy: TableGroup, metricIds: string[]): ReportSort | null {
  if (!raw) return null;

  const [a, b, c] = raw.split(":");
  if (a === "key" && (b === "asc" || b === "desc")) return isTimeGroup(groupBy) ? { by: "key", dir: b } : null;
  if (!a || !b || (c !== "asc" && c !== "desc") || !metricIds.includes(a)) return null;

  const field = metricById(a)?.fields.find((f) => f.name === b && f.canSort);

  return field ? { by: "field", metricId: a, field: field.name, dir: c } : null;
}

function formatSort(sort: ReportSort): string {
  return sort.by === "key" ? `key:${sort.dir}` : `${sort.metricId}:${sort.field}:${sort.dir}`;
}

/**
 * A SAVED LINK WHOSE GROUP ITS METRICS NO LONGER FOLLOW (inventory_metric 34 — return-stock-is-the-owners-fourteen-fields:
 * Return Stock lost its supplier group). When not one metric the link names (known, offered to this reader) can be
 * grouped by the link's group, the GROUP gives way, not the metrics: the report opens on the first group offered that
 * they follow — all of them, else the most — never on an empty table or the service's refusal. A link whose group one of
 * its metrics still follows keeps it and the others go, as before; a link naming no metric keeps its group. ⚠ My spec
 * (backlog #523): a group change the PERSON makes still takes the metrics away (a-group-change-drops-the-columns-that-
 * cannot-follow) — a link is what someone saved, not a choice made now.
 */
function groupTheMetricsFollow(group: TableGroup, named: string[], offered: (def: MetricDef) => boolean): TableGroup {
  const defs = named.map((id) => metricById(id)).filter((def): def is MetricDef => def !== undefined && offered(def));
  if (defs.length === 0 || defs.some((def) => def.supportedGroupBy.includes(group))) return group;

  const following = (g: TableGroup) => defs.filter((def) => def.supportedGroupBy.includes(g)).length;
  const groups = tableGroups().filter((g) => groupOffered(g, offered));
  const most = Math.max(0, ...groups.map(following));
  if (most === 0) return group;

  return groups.find((g) => following(g) === most) ?? group;
}

/**
 * The report a link (or a remembered report, or a team's default) names. `offered` says which metrics the reader may
 * read — the page passes catalogue.ts `offeredTo` for the person's role: a metric it refuses is DROPPED like one the
 * group cannot read, and a sort by it falls back to the default sort with it, as a warehouse's hidden sort does — the
 * report opens without it, never on the service's refusal (the-hutang-piutang-prototype-is-accepted, *a link a role may
 * not read*). Without it, every metric is (the remembered report's own reading, before any role is known).
 */
export function parseReportState(params: URLSearchParams, offered: (def: MetricDef) => boolean = () => true): ReportState {
  const g = params.get("g");
  const named = [...new Set((params.get("m") ?? "").split(",").filter(Boolean))];
  // A group none of the reader's metrics can fill (Hutang & Piutang's Tim for a CS — groupOffered) opens as an
  // unknown one does.
  const groupBy: TableGroup =
    tableGroups().includes(g as TableGroup) && groupOffered(g as TableGroup, offered)
      ? groupTheMetricsFollow(g as TableGroup, named, offered)
      : "shop";

  // Unknown, repeated, not readable by this group or not offered to this reader → dropped.
  const metricIds = named.filter((id) => {
    const def = metricById(id);

    return def !== undefined && def.supportedGroupBy.includes(groupBy) && offered(def);
  });

  const idOf = (name: string) => {
    const raw = params.get(name);
    return raw && ID.test(raw) ? raw : "";
  };

  const page = Number(params.get("p"));
  const size = Number(params.get("n"));

  return {
    groupBy,
    metricIds,
    range: parseRange(params.get("r")),
    shop: idOf("shop"),
    product: idOf("product"),
    supplier: idOf("supplier"),
    team: idOf("team"),
    warehouse: idOf("warehouse"),
    user: idOf("user"),
    accounts: [...new Set((params.get("acc") ?? "").split(",").filter((id) => ID.test(id)))],
    sort: parseSort(params.get("s"), groupBy, metricIds),
    page: Number.isInteger(page) && page >= 1 ? page : 1,
    pageSize: PAGE_SIZES.includes(size) ? size : 20,
    view: params.get("v") === "graph" ? "graph" : "table",
  };
}

/**
 * Every key a link's report is written with (formatReportState). A link with none of them is BARE — the menu's entry —
 * and opens the remembered report, else the team's default (remembered.ts, analytic-opens-on-the-teams-default-report).
 */
export const REPORT_PARAMS = ["g", "m", "r", "shop", "product", "supplier", "team", "warehouse", "user", "acc", "s", "p", "n", "v"];

export function formatReportState(state: ReportState): URLSearchParams {
  const params = new URLSearchParams();
  params.set("g", state.groupBy);
  if (state.metricIds.length > 0) params.set("m", state.metricIds.join(","));
  params.set("r", formatRange(state.range));
  if (state.shop) params.set("shop", state.shop);
  if (state.product) params.set("product", state.product);
  if (state.supplier) params.set("supplier", state.supplier);
  if (state.team) params.set("team", state.team);
  if (state.warehouse) params.set("warehouse", state.warehouse);
  if (state.user) params.set("user", state.user);
  if (state.accounts.length > 0) params.set("acc", state.accounts.join(","));
  if (state.sort) params.set("s", formatSort(state.sort));
  if (state.page > 1) params.set("p", String(state.page));
  if (state.pageSize !== 20) params.set("n", String(state.pageSize));
  if (state.view !== "table") params.set("v", state.view);

  return params;
}

/**
 * The sort a table falls back to: a time group reads newest first; an id group ranks by the first selected metric's first
 * sortable field the reader is given, largest first — a warehouse is never given a seller's money (`warehouseHidden`).
 * Hutang & Piutang's *Tim* is an id group like the others — Hutang Awal when Hutang leads, never a default of its own
 * (the-hutang-piutang-prototype-is-accepted, its *sort* row). Unspecified reads DESC (the-key-breaks-every-tie).
 */
export function defaultSort(groupBy: TableGroup, metricIds: string[], readerIsWarehouse = false): ReportSort | null {
  if (isTimeGroup(groupBy)) return { by: "key", dir: "desc" };

  for (const id of metricIds) {
    const field = metricById(id)?.fields.find((f) => f.canSort && !(readerIsWarehouse && f.warehouseHidden));
    if (field) return { by: "field", metricId: id, field: field.name, dir: "desc" };
  }

  return null;
}
