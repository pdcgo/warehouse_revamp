import type { DescMessage } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MetricRefusalReason, MetricRefusalReasonSchema } from "../../gen/warehouse/analytic_base/v1/metric_refusal_pb";
import { ExpenseServiceErrorSchema } from "../../gen/warehouse/expense/v1/expense_error_pb";
import { FinancialAccountServiceErrorSchema } from "../../gen/warehouse/financial_account/v1/financial_account_error_pb";
import { InventoryServiceErrorSchema } from "../../gen/warehouse/inventory/v1/inventory_error_pb";
import { LiabilityServiceErrorSchema } from "../../gen/warehouse/liability/v1/liability_error_pb";
import { SellingServiceErrorSchema } from "../../gen/warehouse/selling/v1/selling_error_pb";
import { SettlementServiceErrorSchema } from "../../gen/warehouse/settlement/v1/settlement_error_pb";
import { SupplierServiceErrorSchema } from "../../gen/warehouse/supplier/v1/supplier_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { expenseRefusal } from "./expense";
import { financialAccountRefusal } from "./financialAccount";
import { inventoryRefusal } from "./inventory";
import { liabilityRefusal } from "./liability";
import { metricRefusal } from "./metricRefusal";
import { sellingRefusal } from "./selling";
import { settlementRefusal } from "./settlement";
import { supplierRefusal } from "./supplier";

// EVERY METRIC READ'S REFUSAL IS SAID (each-service-declares-its-refusals-as-one-error-oneof, ⚠ (2)): each reason of the
// shared MetricRefusal in English and in Indonesian — a sentence, never the raw key, the dates it names filled in — and
// every analytic service's reader says its `metricRefused` case in those same words.

type Refusal = Parameters<typeof metricRefusal>[0];

const refusal = (reason: MetricRefusalReason, facts: Partial<Refusal> = {}): Refusal =>
  ({ reason, metricId: "", filter: 0, group: 0, field: "", dateMin: "", dateMax: "", day: "", days: 0, maxDays: 0, ...facts }) as Refusal;

/** Every reason: its key under serviceError.metric, the facts its sentence uses (and the words' variables), and the
 * facts each sentence must name. */
type Row = { reason: MetricRefusalReason; key: string; facts?: Partial<Refusal>; vars?: Record<string, unknown>; named?: string[] };

const REASONS: Row[] = [
  { reason: MetricRefusalReason.FILTER_EMPTY, key: "filterEmpty" },
  { reason: MetricRefusalReason.FILTER_UNSUPPORTED, key: "filterUnsupported", facts: { metricId: "metrics/suppliers" } },
  { reason: MetricRefusalReason.FILTER_TWICE, key: "filterTwice" },
  { reason: MetricRefusalReason.FILTER_REQUIRED, key: "filterRequired", facts: { metricId: "metrics/suppliers" } },
  { reason: MetricRefusalReason.GROUP_UNSUPPORTED, key: "groupUnsupported", facts: { metricId: "metrics/suppliers" } },
  { reason: MetricRefusalReason.SUMMARY_SEARCHED, key: "summarySearched" },
  { reason: MetricRefusalReason.NOT_SORTABLE, key: "notSortable", facts: { metricId: "metrics/suppliers", field: "contact" } },
  { reason: MetricRefusalReason.METRIC_NOT_SERVED, key: "metricNotServed", facts: { metricId: "metrics/elsewhere" } },
  { reason: MetricRefusalReason.NO_METRIC, key: "noMetric" },
  { reason: MetricRefusalReason.ROWS_GROUP_NOT_SUMMARY, key: "rowsGroupNotSummary" },
  {
    reason: MetricRefusalReason.DATE_MIN_NOT_A_DAY,
    key: "dateMinNotADay",
    facts: { dateMin: "2026-13-01" },
    vars: { day: "2026-13-01" },
    named: ["2026-13-01"],
  },
  {
    reason: MetricRefusalReason.DATE_MAX_NOT_A_DAY,
    key: "dateMaxNotADay",
    facts: { dateMax: "2026-02-30" },
    vars: { day: "2026-02-30" },
    named: ["2026-02-30"],
  },
  {
    reason: MetricRefusalReason.RANGE_BACKWARDS,
    key: "rangeBackwards",
    facts: { dateMin: "2026-10-02", dateMax: "2026-10-01" },
    vars: { start: "2026-10-02", end: "2026-10-01" },
    named: ["2026-10-02", "2026-10-01"],
  },
  {
    reason: MetricRefusalReason.RANGE_TOO_LONG,
    key: "rangeTooLong",
    facts: { dateMin: "2025-01-01", dateMax: "2026-01-05", days: 370, maxDays: 366 },
    vars: { start: "2025-01-01", end: "2026-01-05", max: 366 },
    named: ["2025-01-01", "2026-01-05", "366"],
  },
  { reason: MetricRefusalReason.SUMMARY_KEYED, key: "summaryKeyed" },
  { reason: MetricRefusalReason.KEYED_BY_DAYS, key: "keyedByDays" },
  { reason: MetricRefusalReason.KEYED_BY_IDS, key: "keyedByIds" },
  { reason: MetricRefusalReason.KEY_NOT_A_DAY, key: "keyNotADay", facts: { day: "12/01" } },
  { reason: MetricRefusalReason.KEY_NOT_PERIOD_START, key: "keyNotPeriodStart", facts: { day: "2026-12-02" } },
];

/** Each analytic service's reader and its wrapper — every one carries `metricRefused`. */
const READERS: { name: string; schema: DescMessage; read: (err: ConnectError) => string | undefined }[] = [
  { name: "expense", schema: ExpenseServiceErrorSchema, read: expenseRefusal },
  { name: "financialAccount", schema: FinancialAccountServiceErrorSchema, read: financialAccountRefusal },
  { name: "inventory", schema: InventoryServiceErrorSchema, read: inventoryRefusal },
  { name: "liability", schema: LiabilityServiceErrorSchema, read: liabilityRefusal },
  { name: "selling", schema: SellingServiceErrorSchema, read: sellingRefusal },
  { name: "settlement", schema: SettlementServiceErrorSchema, read: settlementRefusal },
  { name: "supplier", schema: SupplierServiceErrorSchema, read: supplierRefusal },
];

const wrapped = (schema: DescMessage, err: { case: string; value: unknown }) =>
  new ConnectError("the server's English sentence", Code.InvalidArgument, undefined, [
    // The wrappers differ per service; each takes the case under its own oneof `err`.
    { desc: schema, value: { err } } as never,
  ]);

beforeAll(async () => {
  await i18next.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng: "en",
    fallbackLng: false,
    interpolation: { escapeValue: false },
  });
});

afterAll(async () => {
  await i18next.changeLanguage("en");
});

describe("metricRefusal", () => {
  it("lists every reason of MetricRefusalReason", () => {
    const declared = MetricRefusalReasonSchema.values.map((v) => v.number).filter((n) => n !== MetricRefusalReason.UNSPECIFIED);
    expect(REASONS.map((r) => r.reason).sort((a, b) => a - b)).toEqual(declared.sort((a, b) => a - b));
  });

  for (const lang of ["en", "id"] as const) {
    it.each(REASONS.map((r) => [MetricRefusalReason[r.reason], r] as const))(`says %s in ${lang}`, async (_, r) => {
      await i18next.changeLanguage(lang);

      const said = metricRefusal(refusal(r.reason, r.facts));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      // Its own words — this language's entry for this reason, never another reason's.
      expect(i18next.exists(`serviceError.metric.${r.key}`, { lng: lang, fallbackLng: false })).toBe(true);
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.metric.${r.key}`, r.vars ?? {}));
      for (const fact of r.named ?? []) {
        expect(said).toContain(fact);
      }
    });
  }

  it("says each reason in each language's own words", async () => {
    for (const r of REASONS) {
      await i18next.changeLanguage("en");
      const said = metricRefusal(refusal(r.reason, r.facts));
      await i18next.changeLanguage("id");
      const saidId = metricRefusal(refusal(r.reason, r.facts));

      expect(saidId, MetricRefusalReason[r.reason]).not.toBe(said);
    }
  });

  it("leaves a reason it does not know to the server's text", () => {
    expect(metricRefusal(refusal(MetricRefusalReason.UNSPECIFIED))).toBeUndefined();
  });
});

describe("every analytic service's metricRefused", () => {
  for (const { name, schema, read } of READERS) {
    it(`${name} says the shared words`, async () => {
      for (const lang of ["en", "id"] as const) {
        await i18next.changeLanguage(lang);

        const r = refusal(MetricRefusalReason.RANGE_TOO_LONG, REASONS[13].facts);
        expect(read(wrapped(schema, { case: "metricRefused", value: r }))).toBe(metricRefusal(r));
      }
    });
  }
});

// The services' own metric refusals in readers that have no test file of their own (settlement's and supplier's
// metricGroupUnread are said in theirs).
describe("the stock and liability metrics' own refusals", () => {
  const OWN: { label: string; read: () => string | undefined; key: string }[] = [
    {
      label: "inventory metricFieldUnknown",
      read: () => inventoryRefusal(wrapped(InventoryServiceErrorSchema, { case: "metricFieldUnknown", value: { field: "shelf_value" } })),
      key: "serviceError.inventory.metricFieldUnknown",
    },
    {
      label: "inventory metricValueHidden",
      read: () =>
        inventoryRefusal(
          wrapped(InventoryServiceErrorSchema, { case: "metricValueHidden", value: { metricId: "metrics/inventory/ready", field: "ready_value" } }),
        ),
      key: "serviceError.inventory.metricValueHidden",
    },
    {
      label: "liability metricGroupUnread",
      read: () => liabilityRefusal(wrapped(LiabilityServiceErrorSchema, { case: "metricGroupUnread", value: {} })),
      key: "serviceError.liability.metricGroupUnread",
    },
  ];

  for (const lang of ["en", "id"] as const) {
    it.each(OWN.map((o) => [o.label, o] as const))(`says %s in ${lang}`, async (_, o) => {
      await i18next.changeLanguage(lang);

      const said = o.read();
      expect(said).toBeTruthy();
      expect(i18next.exists(o.key, { lng: lang, fallbackLng: false })).toBe(true);
      expect(said).toBe(i18next.getFixedT(lang)(o.key));
    });
  }
});
