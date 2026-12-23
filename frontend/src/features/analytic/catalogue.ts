import { type DescMessage, getOption } from "@bufbuild/protobuf";

import {
  FieldStatType,
  FilterType as PbFilterType,
  GroupType as PbGroupType,
  field_stat_type,
  metric,
  metric_sort,
} from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import {
  OrderCancelMetricSchema,
  OrderCreatedMetricSchema,
  OrderLostCreatedMetricSchema,
  OrderMovesMetricSchema,
  OrderReturnArrivedMetricSchema,
  OrderReturnCreatedMetricSchema,
  WarehouseFeeMetricSchema,
} from "../../gen/warehouse/selling/v1/order_analytic_pb";
import {
  SettlementMetricSchema,
  SettlementTypeMetricSchema,
} from "../../gen/warehouse/settlement/v1/settlement_analytic_pb";
import {
  AccountChangeMetricSchema,
  AccountChangeTypeMetricSchema,
} from "../../gen/warehouse/financial_account/v1/financial_account_analytic_pb";
import {
  InventoryLostMetricSchema,
  InventoryOngoingMetricSchema,
  InventoryReadyMetricSchema,
  InventoryRestockMetricSchema,
  InventoryReturnMetricSchema,
  InventoryTransferMetricSchema,
} from "../../gen/warehouse/inventory/v1/inventory_analytic_pb";
import { AdsExpenseMetricSchema, ExpensesMetricSchema } from "../../gen/warehouse/expense/v1/expense_analytic_pb";
import {
  MetricDataRequestSchema as LiabilityMetricDataRequestSchema,
  PayableMetricSchema,
  ReceivableMetricSchema,
} from "../../gen/warehouse/liability/v1/liability_analytic_pb";
import { type Role, request_policy } from "../../gen/warehouse/role_base/v1/role_pb";
import { EXPENSE_TYPES, type ExpenseTypeDef } from "../expense/expenseTypes";
import type { SampleSource } from "./provider";

// THE METRIC CATALOGUE. Every metric is SERVED and read off its generated descriptor with `getOption` — its id, its
// filters, its groups, its fields' kinds and which can sort — so the screen states nothing the proto already does: the
// five order metrics (order_statistic_metric.md), Order status moves (the-order-status-moves-prototype-is-accepted),
// Warehouse Fee (the-warehouse-fee-prototype-is-accepted), the two
// settlement metrics (settlement-serves-its-headline-and-its-breakdown), the two Finance metrics, Lost stock, the two
// expense metrics (the-expense-prototype-is-accepted), the four inventory metrics beside Lost stock
// (the-inventory-metrics-prototype-is-accepted) and Hutang & Piutang's two (the-hutang-piutang-prototype-is-accepted). A
// new metric is drawn first as a PROTOTYPE (below), backed by sample.ts, until its service ships (HARD RULE 6 — the
// screen was built first).
//
// Every entry obeys the decisions in rpc_provide_decision.md:
//   a metric is ONE measure and names the groups it can be read by   the-table-picks-one-group
//   every metric lists `summary`                                     every-metric-has-a-summary
//   a metric id is a name, never a route                             a-metric-id-is-a-name-not-a-route
//   a sortable field is sorted by its proto name                     a-sort-field-is-its-proto-name

/** GroupType — the table's grouping (the-table-picks-one-group). `summary` is the headline's, never a table's. */
export type GroupType =
  | "summary"
  | "daily"
  | "weekly"
  | "monthly"
  | "yearly"
  | "product"
  | "shop"
  | "supplier"
  | "team"
  | "warehouse"
  | "user"
  // The financial-account groups (the-group-enum-grows-with-the-reports) — GROUP_TYPE_ACCOUNT / PROVIDER / CHANGE_TYPE.
  | "account"
  | "provider"
  | "change_type"
  // The Hutang & Piutang group, *Tim* (the-hutang-piutang-prototype-is-accepted): GROUP_TYPE_COUNTERPARTY, the OTHER team
  // of each of the reader's pairs — a seller's rows are warehouses, a warehouse's sellers; for the root team a row is
  // every team with its own totals. Not `team`: that one is the seller on every metric (the-warehouse-is-its-own-group).
  | "counterparty";

/** A group a TABLE can be read by — every GroupType but the headline's. */
export type TableGroup = Exclude<GroupType, "summary">;

export type TimeGroup = "daily" | "weekly" | "monthly" | "yearly";

/**
 * The groups this screen offers, ids before time. `team` is the SELLER and `warehouse` the warehouse that ships
 * (the-team-group-is-the-seller); `user` is whoever each metric books a fact to. The financial-account groups
 * (financial-accounts-serve-their-changes-and-their-types) — an account, its provider (keyed by the provider's enum
 * number) and a change type (keyed by its enum number) — follow the other id groups, then Hutang & Piutang's *Tim*
 * (`counterparty`, live since 2026-12-21 — the-hutang-piutang-prototype-is-accepted), the last before time.
 */
export const TABLE_GROUPS: TableGroup[] = [
  "shop",
  "team",
  "warehouse",
  "user",
  "product",
  "supplier",
  "account",
  "provider",
  "change_type",
  "counterparty",
  "daily",
  "weekly",
  "monthly",
  "yearly",
];

/**
 * ⚠ PROTOTYPE groups — offered only while a story shows the prototypes (before time, after the live id groups). Empty
 * since Hutang & Piutang's `counterparty` went live (2026-12-21, the-hutang-piutang-prototype-is-accepted) — as the
 * Finance groups did on 2026-11-05; the mechanism stays for the next prototype.
 */
export const PROTOTYPE_GROUPS: TableGroup[] = [];

/** The id groups — a row is an entity, named by a lookup. */
export type IdGroup =
  | "shop"
  | "team"
  | "warehouse"
  | "user"
  | "product"
  | "supplier"
  | "account"
  | "provider"
  | "change_type"
  | "counterparty";

export function isTimeGroup(group: GroupType): group is TimeGroup {
  return group === "daily" || group === "weekly" || group === "monthly" || group === "yearly";
}

/** FilterType — what a metric can be narrowed by. Paging is not a filter (a-page-is-not-a-filter). */
export type FilterType = "dateRange" | "shop" | "product" | "supplier" | "team" | "warehouse" | "user" | "account";

/** Every filter, in the order the bar shows them. `account` is one or several of the team's own accounts. */
export const FILTER_TYPES: FilterType[] = ["dateRange", "account", "shop", "team", "warehouse", "user", "product", "supplier"];

/**
 * How a figure reads: a count, money that moved, money at a moment (a-position-is-its-own-stat-type), a count at a
 * moment — units on hand, units in transit (ready-stock-is-folded-in-the-stock-changes-own-step) — or a rate, 0 to 1,
 * shown as a percentage. The proto's FieldStatType, one for one: QTY, CURRENCY, POSITION, QTY_POSITION, RATIO.
 *
 * A POSITION of either kind is never added up over time — a period's figure is its edge and the headline the window's,
 * both served by the service; the screen only draws what it is given.
 */
export type FieldKind = "count" | "money" | "position" | "unitsPosition" | "ratio";

export interface MetricField {
  /** The proto field name — also what a sort names (a-sort-field-is-its-proto-name). */
  name: string;
  kind: FieldKind;
  canSort: boolean;
  /**
   * A WAREHOUSE IS NOT GIVEN IT (a-warehouse-sees-no-seller-money): the contract declares a seller's money `optional` and
   * leaves it UNSET for a warehouse caller — the order metrics' totals, Restock / Transfer / Returned stock's values
   * (the-inventory-metrics-prototype-is-accepted). Ready stock's value is not optional: a warehouse reads it
   * (a-warehouse-sees-ready-value-but-a-shelf-only-units). The answer stays the authority (answeredFields); this only
   * lets a warehouse's screen leave the field out before the first answer, and never ask to sort by it.
   */
  warehouseHidden: boolean;
}

/**
 * The menu's categories — the owner's tree in rpc_provide.md §Metric That Exist in Analytic (the-picker-follows-the-metric-tree).
 * `asset` is Assets (analytic-gains-an-assets-category), live since backlog #518.
 */
export type MetricCategory = "order" | "settlement" | "inventory" | "expense" | "finance" | "liability" | "asset";

/**
 * Finance, then Hutang & Piutang right after it (analytic-gains-a-finance-category, the-finance-prototype-is-accepted;
 * analytic-gains-a-hutang-and-piutang-category, live since 2026-12-21 — the-hutang-piutang-prototype-is-accepted), then
 * Assets LAST (analytic-gains-an-assets-category — its accepted prototype's *place* row; live since backlog #518).
 */
export const METRIC_CATEGORIES: MetricCategory[] = ["order", "settlement", "inventory", "expense", "finance", "liability", "asset"];

/**
 * ⚠ PROTOTYPE categories — shown only while a story shows the prototypes, after the live ones. Empty since Assets went
 * live (backlog #518, on its accepted prototype #516), as Hutang & Piutang (2026-12-21) and Finance (2026-11-05) did;
 * the mechanism stays for the next prototype.
 */
export const PROTOTYPE_CATEGORIES: MetricCategory[] = [];

export interface MetricDef {
  metricId: string;
  /** The i18n key under `analytic.metric`. */
  labelKey: string;
  /** Which service answers it. Later: the proto file that declares the metric, never the id's path. */
  service: string;
  category: MetricCategory;
  supportedFilters: FilterType[];
  requiredFilters: FilterType[];
  supportedGroupBy: GroupType[];
  fields: MetricField[];
  /** The generated message, when a service SERVES the metric — the provider asks that service. Absent: a sample. */
  schema?: DescMessage;
  /**
   * WHO MAY READ IT — the roles its service's request admits, read off the request's `request_policy`, when that is
   * narrower than every member's (every-member-reads-every-metric-of-their-team, its *"for now"* row: a metric hidden
   * from a role gets its own RPC pair with the narrower policy). Absent: every member of the team reads it. The picker
   * offers the metric only to those roles (offeredTo); the server stays the authority.
   */
  readers?: Role[];
  /**
   * A PROTOTYPE's own made-up source, when the shared sample's sum cannot draw it (positions read at a period's end, a
   * transaction counted once in each row — first drawn for Assets, backlog #516, whose books now answer the live
   * metrics' Storybook stub). Absent: sample.ts's sum. Never set on a served metric.
   */
  sample?: SampleSource;
}

const FILTER_OF: Partial<Record<PbFilterType, FilterType>> = {
  [PbFilterType.DATE_RANGE]: "dateRange",
  [PbFilterType.PRODUCT]: "product",
  [PbFilterType.TEAM]: "team",
  [PbFilterType.SHOP]: "shop",
  [PbFilterType.SUPPLIER]: "supplier",
  [PbFilterType.WAREHOUSE]: "warehouse",
  [PbFilterType.USER]: "user",
  [PbFilterType.ACCOUNT]: "account",
};

const GROUP_OF: Partial<Record<PbGroupType, GroupType>> = {
  [PbGroupType.SUMMARY]: "summary",
  [PbGroupType.DAILY]: "daily",
  [PbGroupType.WEEKLY]: "weekly",
  [PbGroupType.MONTHLY]: "monthly",
  [PbGroupType.YEARLY]: "yearly",
  [PbGroupType.PRODUCT]: "product",
  [PbGroupType.SHOP]: "shop",
  [PbGroupType.SUPPLIER]: "supplier",
  [PbGroupType.TEAM]: "team",
  [PbGroupType.USER]: "user",
  [PbGroupType.WAREHOUSE]: "warehouse",
  [PbGroupType.ACCOUNT]: "account",
  [PbGroupType.PROVIDER]: "provider",
  [PbGroupType.CHANGE_TYPE]: "change_type",
  [PbGroupType.COUNTERPARTY]: "counterparty",
};

const known = <T,>(values: (T | undefined)[]): T[] => values.filter((v): v is T => v !== undefined);

/** A field's stat type as this screen reads it. */
function kindOf(statType: FieldStatType): FieldKind {
  if (statType === FieldStatType.CURRENCY) return "money";
  if (statType === FieldStatType.POSITION) return "position";
  if (statType === FieldStatType.QTY_POSITION) return "unitsPosition";
  if (statType === FieldStatType.RATIO) return "ratio";

  return "count";
}

/**
 * A served metric, read off its message: the `metric` option names it, its filters and its groups; each number field's
 * `field_stat_type` says whether it is a count or money, and `metric_sort` whether a table may sort by it
 * (a-field-declares-its-stat-type). The label key and the menu category are the screen's own. Given its service's
 * `request` message, its readers are that request's policy (MetricDef.readers) — for a metric a role may not read.
 */
function servedMetric(
  schema: DescMessage,
  labelKey: string,
  service: string,
  category: MetricCategory,
  request?: DescMessage,
): MetricDef {
  const option = getOption(schema, metric);

  return {
    metricId: option.metricId,
    labelKey,
    service,
    category,
    supportedFilters: known(option.supportedFilters.map((f) => FILTER_OF[f])),
    requiredFilters: known(option.requiredFilters.map((f) => FILTER_OF[f])),
    supportedGroupBy: known(option.supportedGroupBy.map((g) => GROUP_OF[g])),
    fields: schema.fields
      .filter((f) => getOption(f, field_stat_type) !== FieldStatType.UNSPECIFIED)
      .map((f) => {
        const kind = kindOf(getOption(f, field_stat_type));

        return {
          name: f.name,
          kind,
          canSort: getOption(f, metric_sort).canSort,
          warehouseHidden: f.proto.proto3Optional && (kind === "money" || kind === "position"),
        };
      }),
    schema,
    ...(request ? { readers: getOption(request, request_policy).roles } : {}),
  };
}

/** The five order metrics, served by selling_service (order_statistic_metric.md). */
export const ORDER_METRICS: MetricDef[] = [
  servedMetric(OrderCreatedMetricSchema, "ordersCreated", "selling", "order"),
  servedMetric(OrderCancelMetricSchema, "ordersCancelled", "selling", "order"),
  servedMetric(OrderReturnCreatedMetricSchema, "ordersReturnCreated", "selling", "order"),
  servedMetric(OrderReturnArrivedMetricSchema, "ordersReturnArrived", "selling", "order"),
  servedMetric(OrderLostCreatedMetricSchema, "ordersLostCreated", "selling", "order"),
];

/**
 * The two settlement metrics, served by settlement_service: the headline a person reads first, and the ten types that
 * make up its `received` (settlement-serves-its-headline-and-its-breakdown).
 */
export const SETTLEMENT_METRICS: MetricDef[] = [
  servedMetric(SettlementMetricSchema, "settlement", "settlement", "settlement"),
  servedMetric(SettlementTypeMetricSchema, "settlementTypes", "settlement", "settlement"),
];

/**
 * WAREHOUSE FEE, served by selling_service beside the order metrics (the-warehouse-fee-prototype-is-accepted): the fee
 * frozen on each order, under Expense — net, each on its own day (a-warehouse-fee-counts-on-its-day-and-a-cancel-takes-it-
 * back-on-its-day), grouped like the order metrics (warehouse-fee-groups-like-the-order-metrics). Seller is the selling
 * team charged, Warehouse the warehouse that charged (the-warehouse-is-its-own-group), and a warehouse reads the amount
 * too (a-warehouse-sees-its-own-fee-amount).
 */
export const WAREHOUSE_FEE_METRIC: MetricDef = servedMetric(WarehouseFeeMetricSchema, "warehouseFee", "selling", "expense");

/**
 * THE FINANCE METRICS, served by financial_account_service (financial-accounts-serve-their-changes-and-their-types,
 * the-finance-prototype-is-accepted): Account changes — a statement: the opening balance, what moved it (one signed field
 * per change type, money out negative), the net and the closing balance, the two balances POSITIONS
 * (a-position-is-its-own-stat-type) — and Change types, one `amount` per type. Filtered by the date range and the
 * team's own accounts (finance-filters-by-account); every team reads its own (every-team-reads-its-own-finance).
 */
export const FINANCE_METRICS: MetricDef[] = [
  servedMetric(AccountChangeMetricSchema, "financialAccounts", "financial_account", "finance"),
  servedMetric(AccountChangeTypeMetricSchema, "financialAccountTypes", "financial_account", "finance"),
];

/**
 * A financial account's change types as Account changes' fields, in the proto's order — read off the message: every
 * money field but the net, between the two positions. Each index + 1 is the type's `FinancialAccountChangeType` number,
 * which is also its key when a table is grouped by change type. `account_opening` is the type OPENING_BALANCE.
 */
export const CHANGE_TYPE_FIELDS: string[] = FINANCE_METRICS[0]!.fields
  .filter((f) => f.kind === "money" && f.name !== "change")
  .map((f) => f.name);

/**
 * LOST STOCK, served by inventory_service (the-inventory-lost-prototype-is-accepted): the warehouse's custody losses — a
 * count's shortage and a Stock Adjust "lost", at the batch's price (inventory-lost-counts-the-warehouses-custody-losses),
 * gross (inventory-lost-is-gross), by product, supplier, seller (the team owning the stock), warehouse and time, no shop
 * (inventory-lost-groups-and-sits-under-inventory). The warehouse and the owning seller read both fields
 * (a-warehouse-sees-its-lost-amount). It took the place of the "Stock lost" sample of the same id.
 */
export const INVENTORY_LOST_METRIC: MetricDef = servedMetric(InventoryLostMetricSchema, "inventoryLost", "inventory", "inventory");

/**
 * THE THREE INVENTORY METRICS beside Lost stock, served by inventory_service (the-inventory-metrics-prototype-is-accepted),
 * each with Lost stock's filters and groups (the-four-inventory-metrics-filter-like-lost-stock), in the tree's order:
 *   Restock — the owner's fourteen fields, in his order, read off the descriptor (the-restock-metric-is-the-owners-
 *     fourteen-fields; live since backlog #521): CREATED count · amount · transaction on the create day, an edit's
 *     difference on its day, never lowered by a cancel (`ordered_count` / `ordered_value` keep their proto names, so a
 *     saved sort keeps working); ACCEPTED count · amount · COD amount · transaction on the accept day; MISSING and BROKEN
 *     count · amount at the door; CANCEL count · amount · transaction on the cancel day — under the warehouse the restock
 *     goes to. A transaction counts once in each row its restock touches. Lost left the metric: a link sorted by
 *     `lost_count` / `lost_value` opens on the default sort (parseSort finds no such field — url.ts), never the server's
 *     refusal.
 *   Warehouse Transfer — the owner's sixteen fields, in his order, read off the descriptor (warehouse-transfer-is-the-
 *     owners-sixteen-fields; live since backlog #525): TRANSFER OUT CREATED count · amount · transaction, TRANSFER IN
 *     CREATED count · amount · transaction on the create day (a cancel takes them back on its day), TRANSFER OUT ACCEPTED
 *     and TRANSFER IN ACCEPTED count · amount · transaction on the accept day, MISSING and BROKEN count · amount at the
 *     receiving door — out under the sending warehouse, in and the door under the receiving one
 *     (a-transfer-counts-each-side-on-its-own-day; `sent_*` / `received_*` keep their proto names and read *out created*
 *     / *in accepted*, so a saved sort keeps working). Grouped by team, product, warehouse and time. In transit left it
 *     for Assets ▸ Ongoing stock and the supplier group went: a saved link sorted by `in_transit_*` opens on the default
 *     sort (parseSort finds no such field), one grouping it by supplier on the first group it follows (url.ts
 *     groupTheMetricsFollow) — never the server's refusal.
 *   Return Stock — the owner's fourteen fields, in his order, read off the descriptor (return-stock-is-the-owners-
 *     fourteen-fields; live since backlog #523): CREATED count · amount · transaction on the day the order is marked
 *     return, never lowered later; ACCEPTED count · amount · COD amount · transaction, MISSING and BROKEN count · amount
 *     on the accept day, under the accepting warehouse (`back_count` / `back_value` keep their proto names and read
 *     *accepted*, so a saved sort keeps working); CANCEL count · amount · transaction — a return that never arrives,
 *     return → lost — on the day it is marked. Grouped by team, shop, user, product, warehouse and time; the supplier
 *     group left it: a saved link grouping it by supplier opens on the first group it follows (url.ts
 *     groupTheMetricsFollow), never the server's refusal.
 * A warehouse reads counts and transactions only (every amount comes back unset) — and Restock's and Return Stock's COD,
 * which it paid (the-warehouse-sees-the-cod-it-paid). Ready stock, the fourth served with them, moved to Assets
 * (ASSET_METRICS — ready-stock-moves-to-assets-with-its-change).
 */
export const INVENTORY_METRICS: MetricDef[] = [
  servedMetric(InventoryRestockMetricSchema, "inventoryRestock", "inventory", "inventory"),
  servedMetric(InventoryTransferMetricSchema, "inventoryTransfer", "inventory", "inventory"),
  servedMetric(InventoryReturnMetricSchema, "inventoryReturn", "inventory", "inventory"),
];

/**
 * ASSETS — the last category (analytic-gains-an-assets-category; its accepted prototype, backlog #516), served by
 * inventory_service, in this order — what is on the shelf, then what is on the way:
 *   Ready stock — `metrics/inventory/ready`, MOVED here from Inventory (ready-stock-moves-to-assets-with-its-change): its
 *     id and its two fields kept, so a saved link or sort opens it here. Unit siap · Nilai siap — units on hand and their
 *     value at a period's END, POSITIONS (a-position-is-its-own-stat-type); Perubahan unit · Perubahan nilai — the
 *     position at the period's end minus at its start, a MOVEMENT that adds up (a month's is its days'). A warehouse
 *     reads all four (a-warehouse-sees-ready-value-but-a-shelf-only-units).
 *   Ongoing stock — `metrics/inventory/ongoing`: a selling team's restocks, warehouse transfers and returns on the way,
 *     as three POSITIONS at a period's end, never summed — transactions, units and their amount; a transaction counts
 *     once in each row it touches. A warehouse is not given the amount (optional on the wire — warehouseHidden).
 * Every member reads both (every-member-reads-every-metric-of-their-team); filters and groups as Lost stock's.
 */
export const ASSET_METRICS: MetricDef[] = [
  servedMetric(InventoryReadyMetricSchema, "readyStock", "inventory", "asset"),
  servedMetric(InventoryOngoingMetricSchema, "ongoingStock", "inventory", "asset"),
];

/**
 * THE THREE #99 SUMMARIES expense_service still serves on Expenses — money in, capital out (Prive), capital in (Setoran
 * modal), each positive — which the screen does NOT offer (the-expense-metric-shows-each-type-not-the-three-summaries):
 * the type fields and the total say the same money once, and Setoran modal would read twice in Indonesian. The proto
 * keeps them, so nothing on the wire changes; the catalogue leaves them out, and with them every headline card, column,
 * graph line and sort — a link sorted by one opens on the default sort (parseSort finds no such field). Finance's Account
 * changes keeps its own `money_in`: another metric, another field.
 */
export const EXPENSE_SUMMARIES_NOT_SHOWN: string[] = ["money_in", "capital_out", "capital_in"];

/** A type's field name — its words' key in snake case: `bankFee` → `bank_fee` (expense_analytic.proto, 8 + its number). */
const typeFieldOf = (def: ExpenseTypeDef) => def.key.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/**
 * EXPENSES' TYPE FIELDS — one per expense type, after the total, in BIAYA'S order — the picker's (EXPENSE_TYPES), each
 * type under its group (backlog #107; expense-types-sit-under-groups): each the type's rows' net, signed by its
 * direction as Biaya's month card shows it — money in (Piutang luar diterima, Setoran modal, Uang masuk lain) minus — so
 * the type fields and the rows from before the types (in their group only) add up to `total`. The proto appends a new
 * type's field at the END (8 + its number — the five of five-types-for-a-warehouses-costs are 27–31, backlog #175); the
 * screen still places it under its group, as Biaya does.
 */
export const EXPENSE_TYPE_FIELDS: string[] = EXPENSE_TYPES.map(typeFieldOf);

/** Expenses' fields as shown: the served ones but the three summaries, the type fields moved into Biaya's order. */
function expensesShownFields(served: MetricDef["fields"]): MetricDef["fields"] {
  const kept = served.filter((f) => !EXPENSE_SUMMARIES_NOT_SHOWN.includes(f.name));
  const types = EXPENSE_TYPE_FIELDS.map((name) => kept.find((f) => f.name === name)).filter(
    (f): f is MetricDef["fields"][number] => f !== undefined,
  );

  return [...kept.filter((f) => !EXPENSE_TYPE_FIELDS.includes(f.name)), ...types];
}

/**
 * Expenses AS EXPENSE_SERVICE SERVES IT — every field of its message, the three summaries included. The screen never
 * offers it (EXPENSE_METRICS[1] is); the Storybook stub answers the wire with it, as expense_service does.
 */
export const EXPENSES_AS_SERVED: MetricDef = servedMetric(ExpensesMetricSchema, "expenses", "expense", "expense");

/**
 * THE EXPENSE METRICS, served by expense_service (the-expense-prototype-is-accepted) from its own records, written in the
 * expense's transaction (expense-figures-are-read-from-its-own-records):
 *   Ads expense — `metrics/ads`, `amount`: the typed ads; filters team, shop, user, date range; groups shop, seller,
 *     warehouse, created by, time (expense-has-ads-and-expenses).
 *   Expenses — `metrics/expenses`: one money field per TYPED kind (Ads, Payroll, Operational, Other — each group's
 *     spending), the month total as Biaya's moves (spending − money in + Prive − Setoran modal) and ONE FIELD PER
 *     EXPENSE TYPE (EXPENSE_TYPE_FIELDS — backlog #107, acceptance analytic/expense_metric.md givens 6–22), each
 *     labelled with Biaya's own words for the type, in Biaya's order — 28 figures (23 until backlog #175's five types);
 *     no Stock loss (stock-loss-stays-out-of-analytic-expenses); the same filters and groups without shop. The three #99 summaries its message also carries are not
 *     offered (EXPENSE_SUMMARIES_NOT_SHOWN).
 * A correction counts on the day it is MADE and for the person who MADE it (an-expense-correction-counts-on-the-day-it-
 * is-made, an-expense-correction-counts-for-who-made-it); a selling team's expense sits under Seller, a warehouse team's
 * under Warehouse; every member reads its own team's, root every team's. Grouped by Seller or Warehouse the headline
 * counts only that group's rows — the provider sends the table's group as `rows_group`.
 */
export const EXPENSE_METRICS: MetricDef[] = [
  servedMetric(AdsExpenseMetricSchema, "ads", "expense", "expense"),
  { ...EXPENSES_AS_SERVED, fields: expensesShownFields(EXPENSES_AS_SERVED.fields) },
];

/**
 * ORDER STATUS MOVES, served by selling_service (the-order-status-moves-prototype-is-accepted) — under Order, after the
 * five: ONE metric with a count per status an order moved TO on its way out — Confirmed · Back to pending · Packed ·
 * Handed over · Shipped · Problem · Completed — named by what happened to the order (the-order-metric-ids-name-what-moved:
 * a resolve, problem → completed, is a Completed; a packed or processed order handed back is a Back to pending) — and
 * Disputes resolved, the resolves alone, beside Completed (its 2026-11-20 line: a resolve counts in both). Each
 * counts on the move's own day (a-fact-counts-on-the-day-it-happened), with the five's filters and groups
 * (the-four-group-by-team-shop-warehouse-user-and-time), Created by the order's creator
 * (a-metrics-user-is-the-orders-creator), a warehouse reading the orders it ships (a-warehouse-reads-the-orders-it-ships).
 * Counts only, no money (lost-is-a-metric-and-completed-is-not, its 2026-11-18 line), so a warehouse reads every field.
 */
export const ORDER_MOVES_METRIC: MetricDef = servedMetric(OrderMovesMetricSchema, "ordersMoves", "selling", "order");

/** Its eight counts, in the order an order moves — the proto's fields (Disputes resolved last, beside Completed). */
export const ORDER_MOVE_FIELDS: string[] = ORDER_MOVES_METRIC.fields.map((f) => f.name);

/**
 * HUTANG & PIUTANG, served by liability_service (liability_analytic.proto) — its own category after Finance
 * (analytic-gains-a-hutang-and-piutang-category), live since 2026-12-21 (the-hutang-piutang-prototype-is-accepted):
 *   Hutang — `metrics/liabilities/payable`: what the reader's team owes other teams — Hutang Awal · Hutang Akhir
 *     (POSITIONS, the period's two edges — a-position-is-its-own-stat-type) · Perubahan Hutang (Akhir − Awal).
 *   Piutang — `metrics/liabilities/receivable`: what other teams owe it — Piutang Awal · Piutang Akhir · Perubahan Piutang.
 * A pair counts on ONE side only, by its net at each edge (the-grain-is-the-team-pair). The date range is the only
 * filter; grouped daily · weekly · monthly · yearly or by *Tim* (`counterparty` — the other team of each pair; the root
 * team: a row per team with its own totals). With nothing chosen the sort is the screen's own rule, the first field —
 * Hutang Awal when Hutang leads (defaultSort; the accept's *sort* row). Read by the Kewajiban menu's readers only
 * (liability-is-its-own-menu-of-three) — the request's policy, so the picker does not offer it to a CS or a warehouse's
 * staff, and a link carrying it opens for them without it (offeredTo, parseReportState).
 */
export const LIABILITY_METRICS: MetricDef[] = [
  servedMetric(PayableMetricSchema, "payable", "liability", "liability", LiabilityMetricDataRequestSchema),
  servedMetric(ReceivableMetricSchema, "receivable", "liability", "liability", LiabilityMetricDataRequestSchema),
];

export const METRICS: MetricDef[] = [
  ...ORDER_METRICS,
  ORDER_MOVES_METRIC,
  ...SETTLEMENT_METRICS,
  INVENTORY_LOST_METRIC,
  ...INVENTORY_METRICS,
  EXPENSE_METRICS[0]!,
  WAREHOUSE_FEE_METRIC,
  EXPENSE_METRICS[1]!,
  ...FINANCE_METRICS,
  ...LIABILITY_METRICS,
  ...ASSET_METRICS,
];

/**
 * The expense kinds a person TYPES, as Expenses' fields, in `ExpenseKind`'s order (ADS 1 … OTHER 4) — each group's
 * SPENDING. STOCK_LOSS (5) is not one of them: a loss is read as Lost stock and as Team Balance, never here
 * (stock-loss-stays-out-of-analytic-expenses). Money in, Prive and Setoran modal are never in a group's spending — but in
 * `total`, which moves as Biaya's *Total bulan ini*: Prive raises it, Setoran modal and money in lower it
 * (the-expense-types-prototype-is-accepted; backlog #107), each read on screen through its TYPE field (the #99 summaries
 * are not offered — EXPENSE_SUMMARIES_NOT_SHOWN). With only money-out rows, `total` is the four kinds' sum.
 */
export const EXPENSE_KIND_FIELDS: string[] = ["ads", "payroll", "operational", "other"];

/** The expense type an Expenses field is, or undefined for a kind or the total. */
export function expenseTypeOfField(name: string): ExpenseTypeDef | undefined {
  return EXPENSE_TYPES.find((d) => typeFieldOf(d) === name);
}

/**
 * ⚠ PROTOTYPES — metrics drawn for the owner's design accept, in Storybook only. They never reach the live screen: only a
 * story turns them on (`showPrototypeMetrics`), and the live app never calls it. Each goes into METRICS once the owner
 * accepts it and decides what it counts — Warehouse Fee, then Finance's two metrics and Lost stock (all served
 * 2026-11-05), then Ads expense and Expenses (served 2026-11-06), then Restock, Transfer, Returned stock and Ready stock
 * (served 2026-11-12), then Order status moves and Restock before the accept (both served 2026-11-19), then Hutang and
 * Piutang (LIABILITY_METRICS, live 2026-12-21 — the-hutang-piutang-prototype-is-accepted), then Ready stock's move to
 * Assets and Ongoing stock (ASSET_METRICS, live since backlog #518 — analytic-gains-an-assets-category,
 * ready-stock-moves-to-assets-with-its-change). None is drawn now; the mechanism stays for the next.
 */
export const PROTOTYPE_METRICS: MetricDef[] = [];

let prototypesShown = false;

/** Storybook only — show (or hide again) the PROTOTYPE_METRICS in the picker and the report. */
export function showPrototypeMetrics(on: boolean) {
  prototypesShown = on;
}

/**
 * Every metric the screen offers: the catalogue, and the prototypes while a story shows them — a prototype with a live
 * metric's id takes that metric's place.
 */
export function catalogueMetrics(): MetricDef[] {
  if (!prototypesShown) return METRICS;

  const replacing = new Map(PROTOTYPE_METRICS.map((m) => [m.metricId, m]));
  const live = METRICS.map((m) => replacing.get(m.metricId) ?? m);

  return [...live, ...PROTOTYPE_METRICS.filter((m) => !METRICS.some((l) => l.metricId === m.metricId))];
}

/** The menu's categories — the live ones, and the prototypes' (after them) while a story shows them. */
export function metricCategories(): MetricCategory[] {
  return prototypesShown ? [...METRIC_CATEGORIES, ...PROTOTYPE_CATEGORIES] : METRIC_CATEGORIES;
}

/**
 * IS THE METRIC OFFERED TO THIS ROLE — every metric to every member (every-member-reads-every-metric-of-their-team),
 * but one whose request admits only some roles (MetricDef.readers — Hutang & Piutang: the owners and admins of selling
 * and warehouse teams, and the root team) to those alone: a CS or a warehouse's staff is not offered what the server
 * refuses them. A category none of whose metrics is offered is not offered either, and a link, a remembered report or a
 * team default naming such a metric opens for that role without it (parseReportState — the accept's *a link a role
 * may not read* row). UX only — the server decides.
 */
export function offeredTo(def: MetricDef, role: Role | undefined): boolean {
  if (def.readers === undefined) return true;

  return role !== undefined && def.readers.includes(role);
}

/**
 * IS THE GROUP OFFERED TO THIS READER — when at least one metric it is offered can be grouped by it. Every group but
 * one serves metrics every member reads; Hutang & Piutang's *Tim* (`counterparty`) serves only Hutang and Piutang, so
 * a CS or a warehouse's staff, who are not offered the category, are not offered its group either — neither in *Kelompokkan
 * per* nor from a link (parseReportState). ⚠ My spec (backlog #506), from the-hutang-piutang-prototype-is-accepted: the
 * category is not theirs to meet, and a group no metric of theirs can fill would only ever draw greyed columns.
 */
export function groupOffered(group: TableGroup, offered: (def: MetricDef) => boolean): boolean {
  return catalogueMetrics().some((def) => offered(def) && def.supportedGroupBy.includes(group));
}

/** The groups the table offers — the live ones, and the prototype groups (before time) while the prototypes show. */
export function tableGroups(): TableGroup[] {
  if (!prototypesShown) return TABLE_GROUPS;

  const firstTime = TABLE_GROUPS.findIndex((g) => isTimeGroup(g));

  return [...TABLE_GROUPS.slice(0, firstTime), ...PROTOTYPE_GROUPS, ...TABLE_GROUPS.slice(firstTime)];
}

export function metricById(metricId: string): MetricDef | undefined {
  return catalogueMetrics().find((m) => m.metricId === metricId);
}

/** A metric id as a test id — `metrics/inventory/lost` → `metrics-inventory-lost`. */
export function metricSlug(metricId: string): string {
  return metricId.replaceAll("/", "-");
}

/**
 * The filters the table may show — those EVERY selected metric supports (a-new-metric-removes-the-filters-it-cannot-use).
 * The date range is required by all of them, so it is always there.
 */
export function sharedFilters(defs: MetricDef[]): FilterType[] {
  return FILTER_TYPES.filter((f) => defs.every((d) => d.supportedFilters.includes(f)));
}
