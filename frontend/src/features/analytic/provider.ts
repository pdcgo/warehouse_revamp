// THE METRIC PROVIDER — the two steps of docs/business/analytic/rpc_provide.md, in plain TypeScript with no React, so an
// export or a later screen can reuse it (rpc_provide_clarify.md#the-two-steps):
//
//   1. ONE MetricSearch, in the service that owns the sorted field — it returns the ranked keys and whether another
//      page follows. A time group sorted by date needs no search: the provider lists the days itself.
//   2. MetricData in EVERY service that owns a selected metric, with the same keys and the same filters — the filters
//      scope the numbers, never the keys (the-fill-step-scopes-its-numbers-by-the-filters).
//   And the headline: the same metrics read with group SUMMARY and no keys (the-headline-is-the-metric-grouped-by-summary).
//
// A metric with a `schema` is SERVED: its service answers MetricSearch / MetricData over the wire — the five order
// metrics, Order status moves and Warehouse Fee by selling_service, the two settlement metrics by settlement_service, the two Finance
// metrics by financial_account_service, Lost stock and the four inventory metrics (Restock, Transfer, Returned stock,
// Ready stock) by inventory_service, Ads expense and Expenses by expense_service, Hutang and Piutang by liability_service.
// Every live metric is served; a PROTOTYPE (catalogue.ts) is a SAMPLE (sample.ts), answered here by the same two
// steps, until its service ships — or, when its contract comes first (as Hutang & Piutang's did, liability_analytic.proto),
// its service's client, which Storybook's stub answers. The steps do not change between the two.

import type { DescMessage, MessageInitShape } from "@bufbuild/protobuf";

import {
  expenseAnalyticClient,
  financialAccountAnalyticClient,
  inventoryAnalyticClient,
  liabilityAnalyticClient,
  orderAnalyticClient,
  settlementAnalyticClient,
} from "../../api/clients";
import {
  type FilterItemSchema,
  GroupType as PbGroupType,
  type MetricKeysSchema,
  SortType,
} from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { daySpine } from "../../lib/period";
import { type FilterType, type MetricDef, type TableGroup, type TimeGroup, isTimeGroup, metricById } from "./catalogue";
import { type Fact, sampleFacts } from "./sample";

export type SortDirection = "asc" | "desc";

/** A table's ONE sort (one-sort-field-per-table): a field of a metric, or — for a time group — the period itself. */
export type ReportSort = { by: "key"; dir: SortDirection } | { by: "field"; metricId: string; field: string; dir: SortDirection };

/** The filters a request carries — only those every selected metric supports. The date range is always set. */
export interface ReportFilters {
  from: string;
  to: string;
  shop?: string;
  product?: string;
  supplier?: string;
  /** The seller (the-team-group-is-the-seller). */
  team?: string;
  warehouse?: string;
  user?: string;
  /** The team's own financial accounts, one or several (finance-filters-by-account). */
  accounts?: string[];
}

/**
 * A metric's figures for one key — every field, zero when nothing happened. ⚠ A field the service left UNSET is ABSENT,
 * never 0: a warehouse is not shown a seller's money (a-warehouse-sees-no-seller-money), and the screen drops its column.
 */
export type MetricBody = Record<string, number>;

/**
 * A key is a string here — a shop id ("13") or a bucket's first day ("2026-10-01"). The contract carries an `IDList` of
 * uint64 or a `DayList` of strings (the-key-lives-in-the-map); the provider converts at the wire.
 */
export type ReportKey = string;

export interface ReportRequest {
  groupBy: TableGroup;
  metricIds: string[];
  filters: ReportFilters;
  sort: ReportSort;
  page: number;
  pageSize: number;
}

export interface ReportResult {
  /**
   * The group these rows are keys of. A screen keeps the last answer on screen while the next loads (HARD RULE 10), so
   * right after a group change it still holds the OLD group's keys — warehouse ids under a page that already says
   * Monthly. They are drawn and named by this group, never the new one: an id read as a day is not a date (#43).
   */
  groupBy?: TableGroup;
  /** The rows, in order — exactly the keys step 1 sent (the-rows-are-the-keys-step-one-sends). */
  keys: ReportKey[];
  /** Read limit + 1 — no total (a-page-says-whether-another-follows). */
  hasNext: boolean;
  /** metricId → key → body. Every asked key is present. */
  cells: Record<string, Record<ReportKey, MetricBody>>;
  /** metricId → the headline body, group SUMMARY. */
  summary: Record<string, MetricBody>;
  /**
   * AS OF WHEN (a-money-metric-says-as-of-when) — the OLDEST of the served services' times: each service's figures hold
   * what its fold claimed up to its own time, so the table as a whole holds what was claimed up to the oldest. Unset
   * when no served metric is asked, or no served service has folded anything yet.
   */
  asOfUnix?: bigint;
}

export const EMPTY_REPORT: ReportResult = { keys: [], hasNext: false, cells: {}, summary: {} };

// ── keys ─────────────────────────────────────────────────────────────────────────────────────────

/** The Monday a day's ISO week starts on — a week is Monday to Sunday, Jakarta (a-week-is-monday-to-sunday-jakarta). */
function mondayOf(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));

  return d.toISOString().slice(0, 10);
}

/** A day's bucket at a time group — always the bucket's first day. */
export function bucketOfDay(day: string, group: TimeGroup): string {
  if (group === "weekly") return mondayOf(day);
  if (group === "monthly") return `${day.slice(0, 7)}-01`;
  if (group === "yearly") return `${day.slice(0, 4)}-01-01`;

  return day;
}

/** Every bucket a window touches, oldest first — a quiet one included, so a missing row never reads as one that did not load. */
export function timeSpine(from: string, to: string, group: TimeGroup): string[] {
  const out: string[] = [];
  for (const day of daySpine(from, to)) {
    const bucket = bucketOfDay(day, group);
    if (out[out.length - 1] !== bucket) out.push(bucket);
  }

  return out;
}

function keyOf(fact: Fact, group: TableGroup): ReportKey | undefined {
  if (isTimeGroup(group)) return bucketOfDay(fact.day, group);
  if (group === "shop") return fact.shop;
  if (group === "product") return fact.product;
  if (group === "supplier") return fact.supplier;
  if (group === "team") return fact.team;
  if (group === "warehouse") return fact.warehouse;
  if (group === "user") return fact.user;

  return undefined;
}

/** Ids compare as numbers, days as strings. The tie-breaker is always the key, DESC (the-key-breaks-every-tie). */
function compareKeys(a: ReportKey, b: ReportKey, group: TableGroup): number {
  if (isTimeGroup(group)) return a < b ? -1 : a > b ? 1 : 0;

  return Number(a) - Number(b);
}

// ── one sample service ──────────────────────────────────────────────────────────────────────────

/** A metric honours only the filters it declares — the provider never sends it another. */
function inScope(def: MetricDef, fact: Fact, filters: ReportFilters): boolean {
  if (fact.day < filters.from || fact.day > filters.to) return false;

  return inEntityScope(def, fact, filters);
}

/** The filters but the date range. */
function inEntityScope(def: MetricDef, fact: Fact, filters: ReportFilters): boolean {
  const checks: [FilterType, string | undefined, string | undefined][] = [
    ["shop", filters.shop, fact.shop],
    ["product", filters.product, fact.product],
    ["supplier", filters.supplier, fact.supplier],
    ["team", filters.team, fact.team],
    ["warehouse", filters.warehouse, fact.warehouse],
    ["user", filters.user, fact.user],
  ];

  return checks.every(([type, wanted, actual]) => !wanted || !def.supportedFilters.includes(type) || wanted === actual);
}

function emptyBody(def: MetricDef): MetricBody {
  return Object.fromEntries(def.fields.map((f) => [f.name, 0]));
}

/** Root's team (TeamContext's ROOT_TEAM_ID) — it reads every team's (the-expense-metrics-follow-the-decisions-already-made). */
const ROOT_READER = "1";

/**
 * May `reader` (the caller's team) read the fact? A fact naming an `owner` (the expense prototypes) is read by that team
 * and by root alone; one naming `readers` (an order status move — the order stub passes its caller) by those teams and
 * root. Without a reader — the Storybook stubs that scope their own — every fact counts.
 */
function readable(fact: Fact, reader: string | undefined): boolean {
  if (reader === undefined || reader === ROOT_READER) return true;
  if (fact.readers !== undefined) return fact.readers.includes(reader);

  return fact.owner === undefined || fact.owner === reader;
}

/**
 * Sum a metric's facts in scope, by key — the fold a real service reads from its report table. A fact carrying none of
 * the metric's fields is another reading of the same id (a prototype's facts beside its live sample's), so it makes no
 * row.
 */
function rollUp(def: MetricDef, group: TableGroup | "summary", filters: ReportFilters, reader?: string): Map<ReportKey, MetricBody> {
  const out = new Map<ReportKey, MetricBody>();

  for (const fact of sampleFacts(def.metricId)) {
    if (!def.fields.some((f) => f.name in fact.values)) continue;
    if (!inScope(def, fact, filters)) continue;
    if (!readable(fact, reader)) continue;

    const key = group === "summary" ? "" : keyOf(fact, group);
    if (key === undefined) continue;

    const body = out.get(key) ?? emptyBody(def);
    for (const field of def.fields) body[field.name] = (body[field.name] ?? 0) + (fact.values[field.name] ?? 0);
    out.set(key, body);
  }

  return out;
}

/**
 * THE SAMPLE SERVICE — the two steps over invented facts. Exported because the Storybook stub answers a SERVED metric's
 * RPCs with it, so a story reads the same numbers through the wire as the samples read here.
 */
export const sampleService = {
  /** STEP 1 — only keys it HAS figures for; ranked; the key DESC on a tie; limit + 1. */
  search(
    def: MetricDef,
    req: { groupBy: TableGroup; filters: ReportFilters; field: string; dir: SortDirection; offset: number; limit: number; reader?: string },
  ): { keys: ReportKey[]; hasNext: boolean } {
    const rows = [...rollUp(def, req.groupBy, req.filters, req.reader).entries()];
    const sign = req.dir === "desc" ? -1 : 1;
    rows.sort(([ka, a], [kb, b]) => sign * ((a[req.field] ?? 0) - (b[req.field] ?? 0)) || -compareKeys(ka, kb, req.groupBy));

    const taken = rows.slice(req.offset, req.offset + req.limit + 1);

    return { keys: taken.slice(0, req.limit).map(([key]) => key), hasNext: taken.length > req.limit };
  },

  /** STEP 2 — every asked key, an all-zero body where nothing happened. */
  data(def: MetricDef, groupBy: TableGroup, filters: ReportFilters, keys: ReportKey[], reader?: string): Record<ReportKey, MetricBody> {
    const rolled = rollUp(def, groupBy, filters, reader);

    return Object.fromEntries(keys.map((key) => [key, rolled.get(key) ?? emptyBody(def)]));
  },

  /**
   * THE HEADLINE — the same metric, group SUMMARY, no keys: equal to the rows by construction. Given the table's id group
   * (`rowsGroup`, the expense metrics' headline — the-expense-prototype-is-accepted), only the facts that group has a key
   * for: by Seller a warehouse team's expense is no row, so it is no part of the headline either.
   */
  summary(def: MetricDef, filters: ReportFilters, reader?: string, rowsGroup?: TableGroup): MetricBody {
    if (rowsGroup !== undefined && !isTimeGroup(rowsGroup)) {
      const body = emptyBody(def);
      for (const row of rollUp(def, rowsGroup, filters, reader).values()) {
        for (const field of def.fields) body[field.name] = (body[field.name] ?? 0) + (row[field.name] ?? 0);
      }

      return body;
    }

    return rollUp(def, "summary", filters, reader).get("") ?? emptyBody(def);
  },
};

/**
 * A made-up source a PROTOTYPE metric is read from (MetricDef.sample) — the same two steps and headline as sampleService,
 * for a prototype the shared sample's sum cannot draw (positions read at a period's end — first drawn for Assets, backlog
 * #516; its two books now answer the live metrics in the Storybook stub).
 */
export type SampleSource = typeof sampleService;

/** Where a metric with no service yet is read from — its own made-up source, else the shared sample. */
const sampleOf = (def: MetricDef): SampleSource => def.sample ?? sampleService;

// ── a served metric, over the wire ──────────────────────────────────────────────────────────────

const PB_GROUP: Record<TableGroup | "summary", PbGroupType> = {
  summary: PbGroupType.SUMMARY,
  daily: PbGroupType.DAILY,
  weekly: PbGroupType.WEEKLY,
  monthly: PbGroupType.MONTHLY,
  yearly: PbGroupType.YEARLY,
  product: PbGroupType.PRODUCT,
  shop: PbGroupType.SHOP,
  supplier: PbGroupType.SUPPLIER,
  team: PbGroupType.TEAM,
  warehouse: PbGroupType.WAREHOUSE,
  user: PbGroupType.USER,
  account: PbGroupType.ACCOUNT,
  provider: PbGroupType.PROVIDER,
  change_type: PbGroupType.CHANGE_TYPE,
  counterparty: PbGroupType.COUNTERPARTY,
};

type Filter = MessageInitShape<typeof FilterItemSchema>;

/** The request's filters as the contract carries them — each case's number is its FilterType's. */
function wireFilters(filters: ReportFilters): Filter[] {
  const out: Filter[] = [{ f: { case: "dateRangeFilter", value: { dateMin: filters.from, dateMax: filters.to } } }];
  const id = (v: string) => BigInt(v);

  if (filters.shop) out.push({ f: { case: "shopFilter", value: { shopId: id(filters.shop) } } });
  if (filters.product) out.push({ f: { case: "productFilter", value: { productId: id(filters.product) } } });
  if (filters.supplier) out.push({ f: { case: "supplierFilter", value: { supplierId: id(filters.supplier) } } });
  if (filters.team) out.push({ f: { case: "teamFilter", value: { teamId: id(filters.team) } } });
  if (filters.warehouse) out.push({ f: { case: "warehouseFilter", value: { warehouseId: id(filters.warehouse) } } });
  if (filters.user) out.push({ f: { case: "userFilter", value: { userId: id(filters.user) } } });
  if (filters.accounts && filters.accounts.length > 0) {
    out.push({ f: { case: "accountFilter", value: { accountIds: filters.accounts.map(id) } } });
  }

  return out;
}

function wireKeys(group: TableGroup, keys: ReportKey[]): MessageInitShape<typeof MetricKeysSchema> {
  return isTimeGroup(group)
    ? { k: { case: "days", value: { days: keys } } }
    : { k: { case: "ids", value: { ids: keys.map((k) => BigInt(k)) } } };
}

/**
 * A metric message as a body: every number field by its proto name, as a JS number. An UNSET optional field is left
 * out — that is how a warehouse is told the money is not its to see (a-warehouse-sees-no-seller-money).
 */
function bodyOf(schema: DescMessage, message: unknown): MetricBody {
  const values = message as Record<string, unknown>;
  const out: MetricBody = {};

  for (const field of schema.fields) {
    const value = values[field.localName];
    if (typeof value === "bigint" || typeof value === "number") out[field.name] = Number(value);
  }

  return out;
}

/**
 * One answer of any service's MetricData — every service's has the same shape: a oneof whose case ends `Summary` for the
 * headline, or holds an `items` map per key.
 */
interface AnyMetricData {
  m: { case: string | undefined; value?: unknown };
}

/** One MetricData answer: the headline body, or a body per key. */
function answerOf(schema: DescMessage, data: AnyMetricData): { summary?: MetricBody; items?: Record<ReportKey, MetricBody> } {
  const { m } = data;
  if (m.case === undefined) return {};

  if (m.case.endsWith("Summary")) return { summary: bodyOf(schema, m.value) };

  const items = (m.value as { items: Record<string, unknown> }).items;

  return { items: Object.fromEntries(Object.entries(items).map(([key, value]) => [key, bodyOf(schema, value)])) };
}

/**
 * A served service's client — what the two steps call. One per service. Each client's methods are typed by its own
 * service; the two steps only use the shape every service shares, so they are read through it.
 *
 * ⚠ Looked up at CALL time, never in a module-level table: the Storybook stub imports this module for `sampleService`,
 * and the stub is what `api/clients` is built on, so reading a client while this module loads reads it uninitialised.
 */
interface MetricClient {
  metricSearch(req: {
    teamId: bigint;
    groupBy: PbGroupType;
    filters: Filter[];
    sort: { metricId: string; field: string; sortType: SortType };
    page: { offset: number; limit: number };
  }): Promise<{
    keys?: { k: { case: "days"; value: { days: string[] } } | { case: "ids"; value: { ids: bigint[] } } | { case: undefined } };
    hasNext: boolean;
  }>;
  metricData(req: {
    teamId: bigint;
    groupBy: PbGroupType;
    filters: Filter[];
    keys?: MessageInitShape<typeof MetricKeysSchema>;
    metricIds: string[];
    /** The headline's table group — sent to a service that takes it (HEADLINE_OF_ROWS), never to another. */
    rowsGroup?: PbGroupType;
  }): Promise<{ metricDatas: AnyMetricData[]; asOfUnix: bigint }>;
}

/**
 * THE SERVICES WHOSE HEADLINE FOLLOWS THE TABLE'S GROUP (the-expense-prototype-is-accepted): an expense is one team's, a
 * seller's OR a warehouse's, so grouped by Seller the headline counts only the sellers' rows, by Warehouse only the
 * warehouses' — the provider sends the table's group as `rows_group` with the SUMMARY read. Every other service's rows
 * cover its whole scope under every group, and its request has no such field.
 */
const HEADLINE_OF_ROWS = new Set(["expense"]);

function clientOf(def: MetricDef): MetricClient {
  if (def.service === "selling") return orderAnalyticClient;
  if (def.service === "settlement") return settlementAnalyticClient;
  if (def.service === "financial_account") return financialAccountAnalyticClient;
  if (def.service === "inventory") return inventoryAnalyticClient;
  if (def.service === "expense") return expenseAnalyticClient;
  // Hutang & Piutang (the-hutang-piutang-prototype-is-accepted) — asked only for a role its request admits: the page
  // drops the metrics from a link for any other (parseReportState with offeredTo).
  if (def.service === "liability") return liabilityAnalyticClient;

  throw new Error(`no client for ${def.service}, which serves ${def.metricId}`);
}

// ── the composer ────────────────────────────────────────────────────────────────────────────────

/** One served service's MetricData answer, as the two steps read it. */
type MetricDataAnswer = Awaited<ReturnType<MetricClient["metricData"]>>;

/**
 * The report for a team. `teamId` is the caller's SCOPE — what every served RPC is authorised in, and what decides
 * whose orders it reads (a-warehouse-reads-the-orders-it-ships). `onKeys` hears the page's keys the moment step 1 has
 * them, before step 2 fills them — what the screen names its rows by needs nothing else (#134).
 *
 * `headline: false` asks no headline: the Excel export reads the report page after page
 * (the-analytic-report-downloads-as-excel) and takes the headline once, with its first page — every later page is the
 * same filters' same SUMMARY again. Its `summary` then holds only the samples', and `asOfUnix` is unset.
 */
export async function loadReport(
  req: ReportRequest,
  teamId: bigint,
  onKeys?: (keys: ReportKey[]) => void,
  opts: { headline?: boolean } = {},
): Promise<ReportResult> {
  const defs = req.metricIds.map(metricById).filter((d): d is MetricDef => d !== undefined);
  if (defs.length === 0) return EMPTY_REPORT;

  const offset = (req.page - 1) * req.pageSize;

  const byService = new Map<string, MetricDef[]>();
  for (const def of defs.filter((d) => d.schema)) byService.set(def.service, [...(byService.get(def.service) ?? []), def]);
  const served = [...byService.values()];
  const filters = wireFilters(req.filters);

  // THE HEADLINES NEED NO KEYS (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — each service's SUMMARY is
  // asked at once, beside step 1's search, instead of after it. Awaited with step 2 below, so a failed headline still
  // fails the report; handled here, so it is never an unhandled rejection while the search is out.
  const headlines: Promise<(MetricDataAnswer | undefined)[]> =
    opts.headline === false
      ? Promise.resolve(served.map(() => undefined))
      : Promise.all(
          served.map((defsOf) => {
            const rowsGroup = HEADLINE_OF_ROWS.has(defsOf[0]!.service) ? { rowsGroup: PB_GROUP[req.groupBy] } : {};

            return clientOf(defsOf[0]!).metricData({
              teamId,
              groupBy: PbGroupType.SUMMARY,
              filters,
              metricIds: defsOf.map((d) => d.metricId),
              ...rowsGroup,
            });
          }),
        );
  headlines.catch(() => undefined);

  // STEP 1 — one search, in the service that owns the sorted field. A time group sorted by its period asks no one.
  let keys: ReportKey[];
  let hasNext: boolean;
  const ranker = req.sort.by === "field" ? metricById(req.sort.metricId) : undefined;

  if (req.sort.by === "field" && ranker?.schema) {
    const res = await clientOf(ranker).metricSearch({
      teamId,
      groupBy: PB_GROUP[req.groupBy],
      filters: wireFilters(req.filters),
      sort: { metricId: ranker.metricId, field: req.sort.field, sortType: req.sort.dir === "asc" ? SortType.ASC : SortType.DESC },
      page: { offset, limit: req.pageSize },
    });

    const found = res.keys?.k;
    keys = found?.case === "days" ? found.value.days : found?.case === "ids" ? found.value.ids.map(String) : [];
    hasNext = res.hasNext;
  } else if (req.sort.by === "field" && ranker) {
    ({ keys, hasNext } = sampleOf(ranker).search(ranker, {
      groupBy: req.groupBy,
      filters: req.filters,
      field: req.sort.field,
      dir: req.sort.dir,
      offset,
      limit: req.pageSize,
      reader: String(teamId),
    }));
  } else if (isTimeGroup(req.groupBy)) {
    const spine = timeSpine(req.filters.from, req.filters.to, req.groupBy);
    if (req.sort.dir === "desc") spine.reverse();
    keys = spine.slice(offset, offset + req.pageSize);
    hasNext = spine.length > offset + req.pageSize;
  } else {
    keys = [];
    hasNext = false;
  }

  onKeys?.(keys);

  // STEP 2 — every service fills the same keys, under the same filters. A sample answers here; a served service
  // answers every one of its metrics in one call per question (one-call-answers-every-asked-metric).
  const cells: ReportResult["cells"] = {};
  const summary: ReportResult["summary"] = {};

  for (const def of defs.filter((d) => !d.schema)) {
    cells[def.metricId] = sampleOf(def).data(def, req.groupBy, req.filters, keys, String(teamId));
    summary[def.metricId] = sampleOf(def).summary(def, req.filters, String(teamId));
  }

  const asOfs: bigint[] = [];

  const [heads, fills] = await Promise.all([
    headlines,
    Promise.all(
      served.map((defsOf) =>
        keys.length > 0
          ? clientOf(defsOf[0]!).metricData({
              teamId,
              groupBy: PB_GROUP[req.groupBy],
              filters,
              keys: wireKeys(req.groupBy, keys),
              metricIds: defsOf.map((d) => d.metricId),
            })
          : undefined,
      ),
    ),
  ]);

  served.forEach((defsOf, s) => {
    const headline = heads[s];
    const filled = fills[s];

    if (headline && headline.asOfUnix > 0n) asOfs.push(headline.asOfUnix);

    defsOf.forEach((def, i) => {
      if (headline) summary[def.metricId] = answerOf(def.schema!, headline.metricDatas[i]!).summary ?? {};

      const items = filled ? (answerOf(def.schema!, filled.metricDatas[i]!).items ?? {}) : {};
      cells[def.metricId] = Object.fromEntries(keys.map((key) => [key, items[key] ?? {}]));
    });
  });

  const asOfUnix = asOfs.length > 0 ? asOfs.reduce((a, b) => (b < a ? b : a)) : undefined;

  return { groupBy: req.groupBy, keys, hasNext, cells, summary, asOfUnix };
}

/**
 * THE COLUMNS A REPORT CAN SHOW — each metric without the fields its headline came back without. A served metric leaves
 * a field UNSET when the reader may not see it (a-warehouse-sees-no-seller-money: "the screen only drops a column that
 * came back unset"), so the column goes rather than reading 0. Before an answer every field stays — but a WAREHOUSE
 * reader's screen already leaves out what its contract never gives a warehouse (`warehouseHidden`), so no tile, column
 * or sort of a seller's money shows even for the moment before the first answer.
 */
export function answeredFields(defs: MetricDef[], result: ReportResult, readerIsWarehouse = false): MetricDef[] {
  return defs.map((def) => {
    const headline = result.summary[def.metricId];
    if (headline === undefined) {
      return readerIsWarehouse ? { ...def, fields: def.fields.filter((f) => !f.warehouseHidden) } : def;
    }

    return { ...def, fields: def.fields.filter((f) => f.name in headline) };
  });
}
