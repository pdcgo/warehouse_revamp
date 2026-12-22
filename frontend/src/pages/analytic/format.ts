import { type QueryClient, useQuery } from "@tanstack/react-query";
import type { TFunction } from "i18next";

import { key, referenceQuery } from "../../api/queryClient";
import {
  CHANGE_TYPE_FIELDS,
  type FieldKind,
  type MetricDef,
  type MetricField,
  type TableGroup,
  expenseTypeOfField,
  isTimeGroup,
} from "../../features/analytic/catalogue";
import { typeLabel } from "../../features/expense/expenseTypes";
import { sampleName } from "../../features/analytic/sample";
import { financialAccountsByIdsQuery, useFinancialAccountsByIds } from "../../features/financialAccount/queries";
import { productsByIdsQuery, useProductsByIds } from "../../features/products/queries";
import { shopsByIdsQuery, useShopsByIds } from "../../features/shops/queries";
import { suppliersByIdsQuery, useSuppliersByIds } from "../../features/suppliers/queries";
import { teamsByIdsQuery, useTeamsByIds } from "../../features/teams/queries";
import { fetchActors } from "../../features/users/queries";
import { dateInputToUnix, formatUnixDate } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";

/**
 * A field's label — its own name's, unless its METRIC names it apart. Two order metrics share `mp_total` (the owner's
 * field names), so a table, a graph or a sort list holding both would read "MP total" twice;
 * `analytic.fieldOf.<metric>.<field>` tells them apart. An Expenses TYPE field reads Biaya's own words for the type
 * (`expenses.types.type.*` — backlog #107), never a second wording.
 */
export function fieldLabel(t: TFunction, def: MetricDef, name: string): string {
  const type = def.metricId === "metrics/expenses" ? expenseTypeOfField(name) : undefined;
  if (type) return typeLabel(t, type);

  return t(`analytic.fieldOf.${def.labelKey}.${name}`, { defaultValue: t(`analytic.field.${name}`) });
}

/** A metric's name — as the picker, its chip and the headline cards name it, and the table's top heading row. */
export function metricLabel(t: TFunction, def: MetricDef): string {
  return t(`analytic.metric.${def.labelKey}`);
}

/**
 * A field's heading UNDER ITS METRIC'S (the-analytic-table-heads-each-metric-over-its-fields): the words the metric's
 * name already says are dropped — under *Orders created*, *Count · Total · MP total*, not *Orders created · Created
 * total · Created MP total*. The short words are `analytic.fieldShort.<metric>.<field>`; a field with none keeps its
 * full label (fieldLabel) — a field with nothing to drop, and Expenses' types, which read Biaya's own words.
 * Only where the metric's name stands above it: the table's headings, a phone's block, the Excel file. The headline
 * cards, the graphs and the sort list keep the full label.
 */
export function shortFieldLabel(t: TFunction, def: MetricDef, name: string): string {
  return t(`analytic.fieldShort.${def.labelKey}.${name}`, { defaultValue: fieldLabel(t, def, name) });
}

/** One metric's heading — its name over its fields, each field under its short words. */
export interface MetricHeading {
  def: MetricDef;
  label: string;
  /** How many columns the name spans — its fields. */
  span: number;
  fields: { field: MetricField; /** The column's sort id, `<metricId>|<field>`. */ id: string; label: string }[];
}

/**
 * THE TABLE'S TWO HEADING ROWS (the-analytic-table-heads-each-metric-over-its-fields; owner: *"table header first
 * metric name and the field"*): each metric once, spanning its fields, and its fields under it in their short words —
 * in the order the metrics were picked, each one's fields in the catalogue's order. A metric left with no field (a
 * warehouse answered none of them) heads nothing and is left out. The table, a phone's blocks and the Excel file all
 * read their headings from here.
 */
export function metricHeadings(t: TFunction, defs: MetricDef[]): MetricHeading[] {
  return defs
    .filter((def) => def.fields.length > 0)
    .map((def) => ({
      def,
      label: metricLabel(t, def),
      span: def.fields.length,
      fields: def.fields.map((field) => ({
        field,
        id: `${def.metricId}|${field.name}`,
        label: shortFieldLabel(t, def, field.name),
      })),
    }));
}

/**
 * A figure as its kind reads — a count and a units position grouped id-ID, money and a position through the app's rupiah
 * formatter (−Rp before a loss, a fraction to three places), a rate as a percentage to two places. A figure the service
 * left UNSET reads "—": a take rate with no sale to divide by is not 0%.
 */
export function formatFigure(kind: FieldKind, value: number | undefined): string {
  if (value === undefined) return "—";
  if (kind === "count" || kind === "unitsPosition") return value.toLocaleString("id-ID");
  if (kind === "ratio") return `${(value * 100).toLocaleString("id-ID", { maximumFractionDigits: 2 })}%`;

  return formatRupiahNumber(value);
}

/**
 * THE NAMES OF A PAGE'S ROWS, for an id group a SERVED metric keys by real ids — shops by ShopByIds, sellers and
 * warehouses by TeamByIds, people by UserByIDs, products by ProductByIds and suppliers by SupplierByIds (both answer
 * any team's, archived or deleted ones included — a loss in a warehouse names the seller's product). One read per page, never one per row; a name lookup (referenceQuery), so
 * it labels and nobody works from it. An id nobody could name is simply absent, and keyLabel falls back.
 * A Hutang & Piutang `counterparty` row is a team too — the other team of a pair, or for the root team any team — so it
 * is named by the same TeamByIds read (TEAM_KEYED).
 */
export function useKeyNames(group: TableGroup, keys: string[], teamId?: bigint): Map<string, string> {
  const ids = isTimeGroup(group) ? [] : keys.filter((k) => /^\d+$/.test(k)).map((k) => BigInt(k));

  const shops = useShopsByIds({ shopIds: group === "shop" ? ids : [] });
  const teams = useTeamsByIds({ ids: TEAM_KEYED.has(group) ? ids : [] });
  // A Finance account by FinancialAccountByIds — the caller's own team's, archived ones included.
  const accounts = useFinancialAccountsByIds(teamId, group === "account" ? ids : []);
  const products = useProductsByIds({ teamId, productIds: group === "product" ? ids : [] });
  const suppliers = useSuppliersByIds({ teamId, supplierIds: group === "supplier" ? ids : [] });
  const people = useQuery({ ...usersByIdsQuery(ids), enabled: group === "user" && ids.length > 0 });

  const out = new Map<string, string>();

  if (group === "shop") for (const [id, shop] of shops.data ?? []) out.set(id, shop.name);
  if (TEAM_KEYED.has(group)) for (const [id, team] of Object.entries(teams.data ?? {})) out.set(id, team.name);
  if (group === "user") for (const [id, person] of people.data ?? []) out.set(id, person.name);
  if (group === "account") for (const [id, account] of accounts.data ?? []) out.set(id, account.name);
  if (group === "product") for (const [id, product] of products.data ?? []) out.set(id, product.name);
  if (group === "supplier") for (const [id, supplier] of suppliers.data ?? []) out.set(id, supplier.name);

  return out;
}

/** People by id — UserByIDs through fetchActors, which never throws (an unnamed person reads `#<id>`). */
function usersByIdsQuery(ids: bigint[]) {
  return {
    ...referenceQuery,
    queryKey: key.users(undefined, { byIds: ids.map(String).sort().join(",") }),
    queryFn: () => fetchActors(ids),
  };
}

/**
 * The groups whose rows are TEAMS, named by TeamByIds: the seller and the warehouse of every metric, and Hutang &
 * Piutang's `counterparty` (the other team of a pair; for the root team, a team with its own totals).
 */
const TEAM_KEYED: ReadonlySet<TableGroup> = new Set<TableGroup>(["team", "warehouse", "counterparty"]);

/**
 * THE NAMES OF SOME ROWS, read outside a component — the Excel export names each page of its file
 * (the-analytic-report-downloads-as-excel). The same lookups useKeyNames reads, through `fetchQuery` with each one's own
 * options, so they share the screen's cache. Unlike the screen, a lookup that FAILS fails the export: a file of `#<id>`
 * rows is not the report. Ids only — a time group, a provider or a change type is named without a lookup (keyLabel).
 */
export async function fetchKeyNames(
  queryClient: QueryClient,
  group: TableGroup,
  keys: string[],
  teamId: bigint,
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = isTimeGroup(group) ? [] : keys.filter((k) => /^\d+$/.test(k)).map((k) => BigInt(k)).filter((n) => n > 0n);
  // Nothing to look up — a time group, or only the "none" row (key 0): a by-ids read needs one id at least.
  if (ids.length === 0) return out;

  if (group === "shop") {
    for (const [id, shop] of await queryClient.fetchQuery(shopsByIdsQuery(ids))) out.set(id, shop.name);
  } else if (TEAM_KEYED.has(group)) {
    for (const [id, team] of Object.entries(await queryClient.fetchQuery(teamsByIdsQuery(ids)))) out.set(id, team.name);
  } else if (group === "user") {
    for (const [id, person] of await queryClient.fetchQuery(usersByIdsQuery(ids))) out.set(id, person.name);
  } else if (group === "account") {
    for (const [id, account] of await queryClient.fetchQuery(financialAccountsByIdsQuery(teamId, ids))) out.set(id, account.name);
  } else if (group === "product") {
    for (const [id, product] of await queryClient.fetchQuery(productsByIdsQuery(teamId, ids))) out.set(id, product.name);
  } else if (group === "supplier") {
    for (const [id, supplier] of await queryClient.fetchQuery(suppliersByIdsQuery(teamId, ids))) out.set(id, supplier.name);
  }

  return out;
}

/**
 * The groups whose row names useKeyNames reads through a lookup KEPT for a while (`referenceQuery`): shops, sellers and
 * warehouses, people, accounts. Products and suppliers are on the plain always-fresh default.
 */
const NAMES_KEPT: ReadonlySet<TableGroup> = new Set<TableGroup>(["shop", "team", "warehouse", "user", "account", "counterparty"]);

/**
 * A PAGE'S ROW NAMES, ASKED AHEAD of its rows (#134, the-speed-audits-old-findings-are-fixed-smallest-first) — the moment
 * the search has answered with the page's keys (loadReport's `onKeys`), beside the figures for those keys, never after
 * them: the names need only the ids. useKeyNames then finds them in the cache when the rows arrive. Only the kept lookups
 * (NAMES_KEPT): a plain one answered ahead would be asked AGAIN by the rows' own reader at `staleTime: 0`, so a product or
 * supplier group keeps naming its rows after them, as before. Draws nothing.
 */
export function useKeyNamesAhead(group: TableGroup | undefined, keys: string[], teamId?: bigint): void {
  const ahead = group !== undefined && NAMES_KEPT.has(group);

  useKeyNames(group ?? "shop", ahead ? keys : [], teamId);
}

/**
 * What a row is called — an entity's name, a day, the week it starts, a month, a year. In the app's language.
 *
 * An id is named by `names` first (a served metric's real ids); a shop the lookup could not name is a SAMPLE metric's
 * (Ads), named by the sample; anything else reads `#<id>` — a product or a supplier is only ever a served metric's row
 * (Lost stock), so a sample name there would put a made-up product on a real loss.
 */
/** A provider's enum number (`FinancialAccountProvider`) as the account screens' i18n key. */
const PROVIDER_KEY: Record<string, string> = {
  "1": "cash",
  "2": "bca",
  "3": "bni",
  "4": "jago",
  "5": "shopeepay",
  "6": "unknown",
  // A bank or a wallet outside the list — *Bank lain*, *Dompet lain* (bank-and-wallet-offer-other).
  "7": "otherBank",
  "8": "otherWallet",
};

export function keyLabel(group: TableGroup, key: string, t: TFunction, language: string, names?: Map<string, string>): string {
  if (!isTimeGroup(group)) {
    // KEY 0 IS A GROUP'S OWN ROW FOR "NONE" (the-headline-is-the-sum-of-its-rows, owner 2026-11-30): a shop row keyed 0
    // holds what names no shop — Ads expense's ads sent without one — and reads Biaya's own words for it, *Tanpa toko*.
    if (group === "shop" && key === "0") return t("expenses.noShop");

    const named = names?.get(key);
    if (named) return named;

    // The Finance groups: an account is named by FinancialAccountByIds (above), a provider as the account screens name
    // it, a change type by its column's own label on Account changes — so a row and a column of the same type read the same.
    if (group === "account") return `#${key}`;
    if (group === "provider") return PROVIDER_KEY[key] ? t(`financialAccounts.provider.${PROVIDER_KEY[key]}`) : `#${key}`;
    if (group === "change_type") {
      const field = CHANGE_TYPE_FIELDS[Number(key) - 1];
      return field ? t(`analytic.fieldOf.financialAccounts.${field}`) : `#${key}`;
    }

    return group === "shop" ? sampleName(group, key) : `#${key}`;
  }

  // A time group's key is a period's first day. Anything else is not a date — never handed to a date formatter, which
  // throws "Invalid time value" and takes the page down (#43: an id group's rows, kept on screen while the new group
  // loads). The page draws kept rows by their own group; this is the last guard.
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return `#${key}`;

  const date = new Date(`${key}T00:00:00`);
  if (group === "monthly") return new Intl.DateTimeFormat(language, { month: "short", year: "numeric" }).format(date);
  if (group === "yearly") return key.slice(0, 4);

  const day = formatUnixDate(dateInputToUnix(key, false));

  return group === "weekly" ? t("analytic.weekOf", { date: day }) : day;
}
