import i18next, { type TFunction } from "i18next";
import { beforeAll, describe, expect, it } from "vitest";

import { type MetricDef, metricById } from "../../features/analytic/catalogue";
import { EMPTY_REPORT, answeredFields } from "../../features/analytic/provider";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { exportFilename, reportSheet } from "./exportSheet";

// THE REPORT'S SHEET (the-analytic-report-downloads-as-excel) — the table as the screen draws it, every row: the screen's
// columns and headings in the app's language, the figures as exact numbers, a warehouse's hidden money left out.

const CREATED = "metrics/orders/created";
const CANCELLED = "metrics/orders/cancelled";

const def = (metricId: string): MetricDef => metricById(metricId)!;

/** The app's two languages, as fixed `t`s; the global instance follows `use` for the dates keyLabel formats. */
let tOf: Record<"en" | "id", TFunction>;
async function use(lang: "en" | "id"): Promise<TFunction> {
  await i18next.changeLanguage(lang);
  return tOf[lang];
}

beforeAll(async () => {
  await i18next.init({
    resources: { en: { translation: en }, id: { translation: id } },
    lng: "en",
    fallbackLng: "en",
    interpolation: { escapeValue: false },
  });
  tOf = { en: i18next.getFixedT("en"), id: i18next.getFixedT("id") };
});

const NO_NAMES = new Map<string, string>();

describe("reportSheet", () => {
  it("writes a multi-metric report: a column per field of every metric, headed in the table's two rows", async () => {
    const t = await use("en");
    const report = {
      groupBy: "shop" as const,
      keys: ["12", "13"],
      cells: {
        [CREATED]: { "12": { created_count: 42, created_total: 1250000, mp_total: 1300000 }, "13": { created_count: 0, created_total: 0, mp_total: 0 } },
        [CANCELLED]: { "12": { cancel_count: 2, cancel_total: 50000, mp_total: 52000 }, "13": { cancel_count: 1, cancel_total: 9000, mp_total: 9100 } },
      },
    };

    const sheet = reportSheet(report, [def(CREATED), def(CANCELLED)], t, "en", new Map([["12", "Toko Melati"]]));

    expect(sheet.name).toBe("Analytic");
    // The second row: the group, then each field under its metric in the screen's short words.
    expect(sheet.columns.map((c) => c.heading)).toEqual(["Shop", "Count", "Total", "MP total", "Count", "Total", "MP total"]);
    // The first: the group down both rows, each metric's name across its fields
    // (the-analytic-table-heads-each-metric-over-its-fields).
    expect(sheet.groups).toEqual([
      { heading: null, span: 1 },
      { heading: "Orders created", span: 3 },
      { heading: "Orders cancelled", span: 3 },
    ]);
    expect(sheet.rows).toEqual([
      ["Toko Melati", 42, 1250000, 1300000, 2, 50000, 52000],
      // A shop the lookup did not name reads as the screen reads it.
      ["Toko Satria", 0, 0, 0, 1, 9000, 9100],
    ]);
  });

  it("writes the headings in the app's language — Indonesian", async () => {
    const t = await use("id");

    const sheet = reportSheet({ groupBy: "shop", keys: [], cells: {} }, [def(CREATED), def(CANCELLED)], t, "id", NO_NAMES);

    expect(sheet.name).toBe("Analitik");
    expect(sheet.columns.map((c) => c.heading)).toEqual(["Toko", "Jumlah", "Total", "Total MP", "Jumlah", "Total", "Total MP"]);
    expect(sheet.groups?.map((g) => g.heading)).toEqual([null, "Pesanan dibuat", "Pesanan dibatalkan"]);
  });

  it("writes a time group's every period, the quiet ones included, named as the table names them", async () => {
    const quiet = { created_count: 0, created_total: 0, mp_total: 0 };
    const report = {
      groupBy: "daily" as const,
      keys: ["2026-10-01", "2026-10-02", "2026-10-03"],
      cells: { [CREATED]: { "2026-10-01": { created_count: 3, created_total: 90000, mp_total: 95000 }, "2026-10-02": quiet, "2026-10-03": quiet } },
    };

    const en = reportSheet(report, [def(CREATED)], await use("en"), "en", NO_NAMES);
    expect(en.columns[0]!.heading).toBe("Period");
    expect(en.rows).toEqual([
      ["Oct 1, 2026", 3, 90000, 95000],
      ["Oct 2, 2026", 0, 0, 0],
      ["Oct 3, 2026", 0, 0, 0],
    ]);

    const idSheet = reportSheet(report, [def(CREATED)], await use("id"), "id", NO_NAMES);
    expect(idSheet.columns[0]!.heading).toBe("Periode");
    expect(idSheet.rows.map((r) => r[0])).toEqual(["1 Okt 2026", "2 Okt 2026", "3 Okt 2026"]);
  });

  it("writes money exactly — the screen rounds, the file does not", async () => {
    const t = await use("en");
    const report = {
      groupBy: "shop" as const,
      keys: ["12"],
      cells: { [CREATED]: { "12": { created_count: 7, created_total: 1250000.125, mp_total: -98765.4321 } } },
    };

    const [row] = reportSheet(report, [def(CREATED)], t, "en", NO_NAMES).rows;

    expect(row).toEqual(["Toko Baru Segu", 7, 1250000.125, -98765.4321]);
    expect(row!.slice(1).every((v) => typeof v === "number")).toBe(true);
  });

  it("writes a figure the screen reads \"—\" as an empty cell — unset, or not a finite number", async () => {
    const t = await use("en");
    const report = {
      groupBy: "shop" as const,
      keys: ["12", "13"],
      cells: { [CREATED]: { "12": { created_count: 7, created_total: Number.NaN, mp_total: Number.POSITIVE_INFINITY }, "13": {} } },
    };

    expect(reportSheet(report, [def(CREATED)], t, "en", NO_NAMES).rows).toEqual([
      ["Toko Baru Segu", 7, null, null],
      ["Toko Satria", null, null, null],
    ]);
  });

  it("leaves a warehouse's hidden money out — the columns its headline came back without", async () => {
    const t = await use("en");
    // The headline as a warehouse is answered: the order totals UNSET (a-warehouse-sees-no-seller-money).
    const shown = answeredFields([def(CREATED)], { ...EMPTY_REPORT, summary: { [CREATED]: { created_count: 9 } } }, true);
    const report = { groupBy: "warehouse" as const, keys: ["11"], cells: { [CREATED]: { "11": { created_count: 9 } } } };

    const sheet = reportSheet(report, shown, t, "en", new Map([["11", "Gudang Pusat"]]));

    expect(sheet.columns.map((c) => c.heading)).toEqual(["Warehouse", "Count"]);
    expect(sheet.groups).toEqual([
      { heading: null, span: 1 },
      { heading: "Orders created", span: 1 },
    ]);
    expect(sheet.rows).toEqual([["Gudang Pusat", 9]]);

    // Before any answer, a warehouse's columns already leave out what its contract never gives it.
    const unanswered = answeredFields([def(CREATED)], EMPTY_REPORT, true);
    expect(reportSheet(report, unanswered, t, "en", NO_NAMES).columns.map((c) => c.heading)).toEqual(["Warehouse", "Count"]);
  });

  it("writes a ratio under the percent display, every other figure plain", async () => {
    const t = await use("en");
    const ratioDef: MetricDef = {
      ...def(CREATED),
      metricId: "metrics/test/ratio",
      fields: [
        { name: "created_count", kind: "count", canSort: true, warehouseHidden: false },
        { name: "take_rate", kind: "ratio", canSort: false, warehouseHidden: false },
      ],
    };
    const report = { groupBy: "shop" as const, keys: ["12"], cells: { [ratioDef.metricId]: { "12": { created_count: 4, take_rate: 0.123456 } } } };

    const sheet = reportSheet(report, [ratioDef], t, "en", NO_NAMES);

    expect(sheet.columns.map((c) => c.format)).toEqual([undefined, "plain", "percent"]);
    expect(sheet.rows).toEqual([["Toko Baru Segu", 4, 0.123456]]);
  });
});

describe("exportFilename", () => {
  it("names the file for the report and its period, in the app's language", async () => {
    expect(exportFilename(await use("id"), { groupBy: "shop" }, "2026-11-12", "2026-12-11")).toBe(
      "analitik-toko-2026-11-12-2026-12-11.xlsx",
    );
    expect(exportFilename(await use("en"), { groupBy: "user" }, "2026-11-12", "2026-12-11")).toBe(
      "analytic-created-by-2026-11-12-2026-12-11.xlsx",
    );
  });
});
