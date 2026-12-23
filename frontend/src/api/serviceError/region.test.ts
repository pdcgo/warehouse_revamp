import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { RegionServiceErrorSchema } from "../../gen/warehouse/region/v1/region_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { regionRefusal } from "./region";

// EVERY RegionServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty. A case of the proto left out of here fails the count below.

type RegionCase = MessageInitShape<typeof RegionServiceErrorSchema>["err"];

const CASES: RegionCase[] = [{ case: "regionNotFound", value: {} }];

const refused = (err: RegionCase) =>
  new ConnectError("record not found", Code.NotFound, undefined, [{ desc: RegionServiceErrorSchema, value: { err } }]);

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

describe("regionRefusal", () => {
  it("lists every case of RegionServiceError", () => {
    const oneof = RegionServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = regionRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe("record not found");
      expect(i18next.exists(`serviceError.region.${name}`, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.region.${name}`));
    });
  }

  it("answers undefined for an error with no RegionServiceError", () => {
    expect(regionRefusal(new ConnectError("record not found", Code.NotFound))).toBeUndefined();
  });
});
