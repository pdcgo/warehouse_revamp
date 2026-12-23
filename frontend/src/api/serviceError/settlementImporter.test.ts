import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { SettlementImporterServiceErrorSchema } from "../../gen/warehouse/settlement_importer/v1/settlement_importer_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { settlementImporterRefusal } from "./settlementImporter";

// EVERY SettlementImporterServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English
// and in Indonesian, a sentence — never the raw key, never empty — with its facts filled in (the shop by its name, the
// marketplace by its own). A case of the proto left out of here fails the count below.

type ImporterCase = MessageInitShape<typeof SettlementImporterServiceErrorSchema>["err"];

const CASES: ImporterCase[] = [
  { case: "uploadedFileNotFound", value: {} },
  { case: "shopNotInTeam", value: {} },
  { case: "shopWrongMarketplace", value: { shopId: 24n, shopName: "Melati Store", marketplace: Marketplace.SHOPEE } },
  { case: "shopNoPrimaryCs", value: { shopId: 26n, shopName: "Melati Tanpa CS" } },
  { case: "rowNotSettled", value: { rowId: "7600000000000000061", status: 1 } },
  { case: "rowWithoutCommission", value: { rowId: "7600000000000000011" } },
];

/** The facts each sentence must name, in every language — never the shop's raw id. */
const NAMED: Partial<Record<string, string[]>> = {
  shopWrongMarketplace: ["Melati Store", "Shopee"],
  shopNoPrimaryCs: ["Melati Tanpa CS"],
  rowNotSettled: ["7600000000000000061"],
  rowWithoutCommission: ["7600000000000000011"],
};

/** The values each sentence is said with — the shop by its name, the marketplace by its own. */
const VARS: Partial<Record<string, Record<string, string>>> = {
  shopWrongMarketplace: { shop: "Melati Store", marketplace: "Shopee" },
  shopNoPrimaryCs: { shop: "Melati Tanpa CS" },
  rowNotSettled: { row: "7600000000000000061" },
  rowWithoutCommission: { row: "7600000000000000011" },
};

const refused = (err: ImporterCase) =>
  new ConnectError("the server's English sentence", Code.FailedPrecondition, undefined, [
    { desc: SettlementImporterServiceErrorSchema, value: { err } },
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

describe("settlementImporterRefusal", () => {
  it("lists every case of SettlementImporterServiceError", () => {
    const oneof = SettlementImporterServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = settlementImporterRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe("the server's English sentence");
      expect(i18next.exists(`serviceError.settlementImporter.${name}`, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.settlementImporter.${name}`, VARS[name] ?? {}));
      for (const fact of NAMED[name] ?? []) {
        expect(said).toContain(fact);
      }
      // A shop is named, never shown by its id.
      expect(said).not.toMatch(/\b2[46]\b/);
    });
  }

  it("answers undefined for an error with no SettlementImporterServiceError", () => {
    expect(settlementImporterRefusal(new ConnectError("no detail", Code.NotFound))).toBeUndefined();
  });
});
