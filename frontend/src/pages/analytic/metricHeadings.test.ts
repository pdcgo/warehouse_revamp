import i18next, { type TFunction } from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import { EXPENSE_TYPE_FIELDS, METRICS, type MetricDef, PROTOTYPE_METRICS, metricById } from "../../features/analytic/catalogue";
import { EMPTY_REPORT, answeredFields } from "../../features/analytic/provider";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { fieldLabel, metricHeadings, shortFieldLabel } from "./format";

// THE TABLE'S TWO HEADING ROWS (the-analytic-table-heads-each-metric-over-its-fields; owner: *"table header first metric
// name and the field"*) — metricHeadings: each metric once, spanning its fields; its fields under it, the words the
// metric's name already says dropped (`analytic.fieldShort`), a field with no short words keeping its full label. The
// table, a phone's blocks and the Excel file all read their headings from here.

const CREATED = "metrics/orders/created";
const ADS = "metrics/ads";
const RESTOCK = "metrics/inventory/restock";
const RETURN = "metrics/inventory/return";
const TRANSFER = "metrics/inventory/transfer";
const EXPENSES = "metrics/expenses";

const def = (metricId: string): MetricDef => metricById(metricId)!;

let tOf: Record<"en" | "id", TFunction>;

beforeAll(async () => {
  await i18next.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  tOf = { en: i18next.getFixedT("en"), id: i18next.getFixedT("id") };
});

/** The two rows as words: [metric, span, [fields]] per metric. */
const rows = (t: TFunction, defs: MetricDef[]) => metricHeadings(t, defs).map((h) => [h.label, h.span, h.fields.map((f) => f.label)]);

describe("metricHeadings", () => {
  it("heads each metric once across its fields, its fields under it in short words — English", () => {
    expect(rows(tOf.en, [def(CREATED), def(ADS)])).toEqual([
      ["Orders created", 3, ["Count", "Total", "MP total"]],
      ["Ads expense", 1, ["Amount"]],
    ]);
  });

  it("in Indonesian", () => {
    expect(rows(tOf.id, [def(CREATED), def(ADS)])).toEqual([
      ["Pesanan dibuat", 3, ["Jumlah", "Total", "Total MP"]],
      ["Biaya iklan", 1, ["Jumlah"]],
    ]);
  });

  it("keeps the metrics in the order picked, and each column's sort id", () => {
    const headings = metricHeadings(tOf.en, [def(ADS), def(CREATED)]);

    expect(headings.map((h) => h.def.metricId)).toEqual([ADS, CREATED]);
    expect(headings.flatMap((h) => h.fields.map((f) => f.id))).toEqual([
      `${ADS}|amount`,
      `${CREATED}|created_count`,
      `${CREATED}|created_total`,
      `${CREATED}|mp_total`,
    ]);
  });

  it("spans a one-field metric over its one column", () => {
    const [ads] = metricHeadings(tOf.en, [def(ADS)]);

    expect(ads!.span).toBe(1);
    expect(ads!.fields).toHaveLength(1);
  });

  it("spans exactly the fields a warehouse is answered, and leaves out a metric it is answered none of", () => {
    // Orders created as a warehouse is answered: the count only (a-warehouse-sees-no-seller-money).
    const shown = answeredFields([def(CREATED)], { ...EMPTY_REPORT, summary: { [CREATED]: { created_count: 9 } } }, true);
    const none: MetricDef = { ...def(ADS), fields: [] };

    expect(rows(tOf.en, [...shown, none])).toEqual([["Orders created", 1, ["Count"]]]);
  });

  it("keeps a field's full label when it has no short words — nothing to drop", () => {
    // Restock's fields name no word of *Restock*.
    expect(rows(tOf.en, [def(RESTOCK)])[0]![2]).toEqual(def(RESTOCK).fields.map((f) => fieldLabel(tOf.en, def(RESTOCK), f.name)));
    expect(rows(tOf.id, [def(RESTOCK)])[0]![2]).toEqual(def(RESTOCK).fields.map((f) => fieldLabel(tOf.id, def(RESTOCK), f.name)));
    expect(shortFieldLabel(tOf.en, def(RESTOCK), "ordered_count")).toBe("Created count");
  });

  // inventory_metric 22 — Restock's columns are the owner's fourteen, in his order, no lost
  // (the-restock-metric-is-the-owners-fourteen-fields): en his words, id ⚠ my spec.
  it("heads Restock with the owner's fourteen fields, in his order — no lost", () => {
    expect(rows(tOf.en, [def(RESTOCK)])).toEqual([
      [
        "Restock",
        14,
        [
          "Created count",
          "Created amount",
          "Created transaction",
          "Accepted count",
          "Accepted amount",
          "Accepted COD amount",
          "Accepted transaction",
          "Missing count",
          "Missing amount",
          "Broken count",
          "Broken amount",
          "Cancel count",
          "Cancel amount",
          "Cancel transaction",
        ],
      ],
    ]);
    expect(rows(tOf.id, [def(RESTOCK)])).toEqual([
      [
        "Restok",
        14,
        [
          "Unit dibuat",
          "Nilai dibuat",
          "Transaksi dibuat",
          "Unit diterima",
          "Nilai diterima",
          "COD diterima",
          "Transaksi diterima",
          "Unit kurang",
          "Nilai kurang",
          "Unit rusak",
          "Nilai rusak",
          "Unit batal",
          "Nilai batal",
          "Transaksi batal",
        ],
      ],
    ]);
    expect(def(RESTOCK).fields.some((f) => f.name.startsWith("lost"))).toBe(false);
  });

  // inventory_metric 33 — Return Stock's columns are the owner's fourteen, in his order
  // (return-stock-is-the-owners-fourteen-fields): en his words, id ⚠ my spec as Restock's, the metric still *Stok retur*.
  it("heads Return Stock with the owner's fourteen fields, in his order", () => {
    expect(rows(tOf.en, [def(RETURN)])).toEqual([
      [
        "Return stock",
        14,
        [
          "Created count",
          "Created amount",
          "Created transaction",
          "Accepted count",
          "Accepted amount",
          "Accepted COD amount",
          "Accepted transaction",
          "Missing count",
          "Missing amount",
          "Broken count",
          "Broken amount",
          "Cancel count",
          "Cancel amount",
          "Cancel transaction",
        ],
      ],
    ]);
    expect(rows(tOf.id, [def(RETURN)])).toEqual([
      [
        "Stok retur",
        14,
        [
          "Unit dibuat",
          "Nilai dibuat",
          "Transaksi dibuat",
          "Unit diterima",
          "Nilai diterima",
          "COD diterima",
          "Transaksi diterima",
          "Unit kurang",
          "Nilai kurang",
          "Unit rusak",
          "Nilai rusak",
          "Unit batal",
          "Nilai batal",
          "Transaksi batal",
        ],
      ],
    ]);
  });

  // inventory_metric 43 — Warehouse Transfer's columns are the owner's sixteen, in his order
  // (warehouse-transfer-is-the-owners-sixteen-fields): en his words — each field keeps its *Transfer*, as the given names
  // the columns (no short words) — id ⚠ my spec in Restock's pattern, the metric *Warehouse transfer* / *Transfer gudang*.
  it("heads Warehouse Transfer with the owner's sixteen fields, in his order — no in transit", () => {
    expect(rows(tOf.en, [def(TRANSFER)])).toEqual([
      [
        "Warehouse transfer",
        16,
        [
          "Transfer out created count",
          "Transfer out created amount",
          "Transfer out created transaction",
          "Transfer in created count",
          "Transfer in created amount",
          "Transfer in created transaction",
          "Transfer out accepted count",
          "Transfer out accepted amount",
          "Transfer out accepted transaction",
          "Transfer in accepted count",
          "Transfer in accepted amount",
          "Transfer in accepted transaction",
          "Missing count",
          "Missing amount",
          "Broken count",
          "Broken amount",
        ],
      ],
    ]);
    expect(rows(tOf.id, [def(TRANSFER)])).toEqual([
      [
        "Transfer gudang",
        16,
        [
          "Unit keluar dibuat",
          "Nilai keluar dibuat",
          "Transaksi keluar dibuat",
          "Unit masuk dibuat",
          "Nilai masuk dibuat",
          "Transaksi masuk dibuat",
          "Unit keluar diterima",
          "Nilai keluar diterima",
          "Transaksi keluar diterima",
          "Unit masuk diterima",
          "Nilai masuk diterima",
          "Transaksi masuk diterima",
          "Unit kurang",
          "Nilai kurang",
          "Unit rusak",
          "Nilai rusak",
        ],
      ],
    ]);
    expect(def(TRANSFER).fields.some((f) => f.name.startsWith("in_transit"))).toBe(false);
  });

  it("keeps Expenses' types in Biaya's words; only its total drops the metric's word", () => {
    for (const t of [tOf.en, tOf.id]) {
      const [expenses] = metricHeadings(t, [def(EXPENSES)]);
      const byName = new Map(expenses!.fields.map((f) => [f.field.name, f.label]));

      for (const name of EXPENSE_TYPE_FIELDS) expect(byName.get(name)).toBe(fieldLabel(t, def(EXPENSES), name));
      expect(byName.get("total")).toBe("Total");
    }
    expect(fieldLabel(tOf.en, def(EXPENSES), "total")).toBe("Total expenses");
  });
});

describe("analytic.fieldShort", () => {
  const short = (locale: { analytic: { fieldShort: unknown } }) => locale.analytic.fieldShort as Record<string, Record<string, string>>;
  // A drawn PROTOTYPE's words are real too (first for Assets, backlog #516): its metric is in the catalogue only while a
  // story shows it, so it is looked up beside the live ones.
  const ALL = [...METRICS, ...PROTOTYPE_METRICS];

  it("names only real fields of real metrics, the same keys in both languages", () => {
    expect(JSON.stringify(Object.keys(short(id)).map((m) => [m, Object.keys(short(id)[m]!)]))).toBe(
      JSON.stringify(Object.keys(short(en)).map((m) => [m, Object.keys(short(en)[m]!)])),
    );

    for (const [labelKey, fields] of Object.entries(short(en))) {
      const metric = ALL.find((m) => m.labelKey === labelKey);
      expect(metric, labelKey).toBeDefined();
      for (const name of Object.keys(fields)) expect(metric!.fields.map((f) => f.name), `${labelKey}.${name}`).toContain(name);
    }
  });

  it("is shorter than the label it stands for — it drops words, never adds them", () => {
    for (const t of [tOf.en, tOf.id]) {
      for (const [labelKey, fields] of Object.entries(short(en))) {
        const metric = ALL.find((m) => m.labelKey === labelKey)!;
        for (const name of Object.keys(fields)) {
          expect(shortFieldLabel(t, metric, name).length, `${labelKey}.${name}`).toBeLessThan(fieldLabel(t, metric, name).length);
        }
      }
    }
  });
});
