import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { WarehouseServiceErrorSchema } from "../../gen/warehouse/warehouse/v1/warehouse_error_pb";
import { Weekday } from "../../gen/warehouse/warehouse/v1/warehouse_info_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { warehouseRefusal } from "./warehouse";

// EVERY WarehouseServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty, its fields filled. A case of the proto left out of here fails
// the count below.

type WarehouseCase = MessageInitShape<typeof WarehouseServiceErrorSchema>["err"];

const WED = Weekday.WEDNESDAY;

const CASES: WarehouseCase[] = [
  { case: "feeNotSet", value: { warehouseId: 11n, warehouseName: "Gudang A" } },
  { case: "floorAboveCap", value: {} },
  { case: "weekdayInvalid", value: { weekday: 8 as Weekday } },
  { case: "weekdayRepeated", value: { weekday: WED } },
  { case: "openTimeMalformed", value: { weekday: WED } },
  { case: "closeTimeMalformed", value: { weekday: WED } },
  { case: "opensAfterClose", value: { weekday: WED } },
  { case: "dayMalformed", value: {} },
  { case: "closureEndsBeforeStart", value: {} },
  { case: "closureReasonMissing", value: {} },
  { case: "closureNotFound", value: {} },
];

/** The values each sentence is said with — the weekday in the person's own language, as the hours editor says it. */
const WEDNESDAY = { en: "Wednesday", id: "Rabu" } as const;

const VARS: Partial<Record<string, (lang: "en" | "id") => Record<string, string>>> = {
  feeNotSet: () => ({ warehouse: "Gudang A" }),
  weekdayRepeated: (lang) => ({ day: WEDNESDAY[lang] }),
  openTimeMalformed: (lang) => ({ day: WEDNESDAY[lang] }),
  closeTimeMalformed: (lang) => ({ day: WEDNESDAY[lang] }),
  opensAfterClose: (lang) => ({ day: WEDNESDAY[lang] }),
};

const SENTENCE = "the server's sentence";

const refused = (err: WarehouseCase) =>
  new ConnectError(SENTENCE, Code.InvalidArgument, undefined, [{ desc: WarehouseServiceErrorSchema, value: { err } }]);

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

describe("warehouseRefusal", () => {
  it("lists every case of WarehouseServiceError", () => {
    const oneof = WarehouseServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = warehouseRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe(SENTENCE);
      expect(i18next.exists(`serviceError.warehouse.${name}`, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.warehouse.${name}`, VARS[name]?.(lang) ?? {}));
    });

    it(`names the warehouse, or says it without its id, in ${lang}`, async () => {
      await i18next.changeLanguage(lang);

      expect(warehouseRefusal(refused(CASES[0]))).toContain("Gudang A");

      const unnamed = warehouseRefusal(refused({ case: "feeNotSet", value: { warehouseId: 999n, warehouseName: "" } }));
      expect(unnamed).toBe(i18next.t("serviceError.warehouse.feeNotSetUnnamed"));
      expect(unnamed).not.toContain("999");
    });

    it(`names the weekday at fault in ${lang}`, async () => {
      await i18next.changeLanguage(lang);

      expect(warehouseRefusal(refused(CASES[6]))).toContain(lang === "en" ? "Wednesday" : "Rabu");
    });
  }

  it("answers undefined for an error with no WarehouseServiceError", () => {
    expect(warehouseRefusal(new ConnectError(SENTENCE, Code.NotFound))).toBeUndefined();
  });
});
