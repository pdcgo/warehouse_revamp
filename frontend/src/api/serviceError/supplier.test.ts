import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { FilterType, GroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { MetricRefusalReason } from "../../gen/warehouse/analytic_base/v1/metric_refusal_pb";
import { SupplierServiceErrorSchema } from "../../gen/warehouse/supplier/v1/supplier_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { supplierRefusal } from "./supplier";

// EVERY SupplierServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty — with its facts filled in. The proto's case list is the
// source: a case added there and left out of `supplierRefusal` fails the typecheck, and one left out of here fails the
// count below.

type SupplierCase = MessageInitShape<typeof SupplierServiceErrorSchema>["err"];

/** Every case, its facts filled where it has any. */
const CASES: SupplierCase[] = [
  { case: "supplierNotFound", value: {} },
  { case: "channelNotFound", value: {} },
  { case: "notSelling", value: {} },
  { case: "badDate", value: {} },
  { case: "rangeBackwards", value: {} },
  { case: "rangeTooLong", value: { dateMin: "2025-01-01", dateMax: "2026-01-05", maxDays: 366 } },
  { case: "filterEmpty", value: {} },
  { case: "filterUnsupported", value: { filter: FilterType.SHOP } },
  { case: "filterRepeated", value: { filter: FilterType.TEAM } },
  { case: "filterRequired", value: { filter: FilterType.DATE_RANGE } },
  { case: "figureExportNeedsSupplier", value: {} },
  { case: "figureExportGroup", value: { group: GroupType.SUPPLIER } },
  { case: "reportOneSupplier", value: {} },
  { case: "reportSortMetric", value: { metricId: "metrics/suppliers" } },
  { case: "sortNotSortable", value: { field: "contact" } },
  { case: "replayLockHeld", value: {} },
  { case: "eventLockUnreadable", value: {} },
  { case: "retentionUnreadable", value: {} },
  { case: "retentionEmpty", value: {} },
  { case: "outsideRetention", value: { earliest: "2026-12-15", start: "2026-11-22" } },
  { case: "brokerCannotSeek", value: {} },
  { case: "nothingLiveYet", value: {} },
  { case: "beforeLiveFold", value: { firstReplayable: "2026-12-11" } },
  { case: "metricGroupUnread", value: {} },
  { case: "metricRefused", value: { reason: MetricRefusalReason.NO_METRIC } },
];

/** The facts each sentence must name, in every language. */
const NAMED: Partial<Record<string, string[]>> = {
  rangeTooLong: ["2025-01-01", "2026-01-05", "366"],
  outsideRetention: ["2026-12-15", "2026-11-22"],
  beforeLiveFold: ["2026-12-11"],
};

/** The values each sentence is said with — the reader's own names for the case's facts. */
const VARS: Partial<Record<string, Record<string, string | number>>> = {
  rangeTooLong: { start: "2025-01-01", end: "2026-01-05", max: 366 },
  outsideRetention: { earliest: "2026-12-15", start: "2026-11-22" },
  beforeLiveFold: { day: "2026-12-11" },
};

const refused = (err: SupplierCase) =>
  new ConnectError("the server's English sentence", Code.InvalidArgument, undefined, [
    { desc: SupplierServiceErrorSchema, value: { err } },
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

describe("supplierRefusal", () => {
  it("lists every case of SupplierServiceError", () => {
    const oneof = SupplierServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = supplierRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe("the server's English sentence");
      // The words are this language's own entry, not another's fallback — a metric read's refusal is said from the
      // shared serviceError.metric.* (metricRefusal.test.ts says every reason).
      const key = name === "metricRefused" ? "serviceError.metric.noMetric" : `serviceError.supplier.${name}`;
      expect(i18next.exists(key, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(key, VARS[name] ?? {}));
      for (const fact of NAMED[name] ?? []) {
        expect(said).toContain(fact);
      }
    });
  }

  it("says a replay's refusal in each language's own words", async () => {
    await i18next.changeLanguage("en");
    const said = supplierRefusal(refused({ case: "beforeLiveFold", value: { firstReplayable: "2026-12-11" } }));

    await i18next.changeLanguage("id");
    const saidId = supplierRefusal(refused({ case: "beforeLiveFold", value: { firstReplayable: "2026-12-11" } }));

    expect(saidId).not.toBe(said);
  });

  it("answers undefined for an error with no SupplierServiceError", () => {
    expect(supplierRefusal(new ConnectError("no detail", Code.InvalidArgument))).toBeUndefined();
  });
});
