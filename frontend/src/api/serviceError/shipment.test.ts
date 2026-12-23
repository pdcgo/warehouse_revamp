import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ShipmentServiceErrorSchema } from "../../gen/warehouse/shipment/v1/shipment_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { shipmentRefusal } from "./shipment";

// EVERY ShipmentServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty, its fields filled. A case of the proto left out of here fails
// the count below.

type ShipmentCase = MessageInitShape<typeof ShipmentServiceErrorSchema>["err"];

const CASES: ShipmentCase[] = [
  { case: "channelNotFound", value: {} },
  { case: "codeExists", value: { code: "jne" } },
  { case: "codeOfDeletedChannel", value: { code: "jnt" } },
  { case: "duplicateCode", value: {} },
  { case: "biteshipCodeMalformed", value: {} },
  { case: "trackingUrlNotHttps", value: {} },
  { case: "trackingUrlNoResi", value: {} },
  { case: "trackingUrlNotWebAddress", value: {} },
  { case: "resiMalformed", value: {} },
  { case: "checksBusy", value: { running: 2 } },
];

/** The values each sentence is said with — a count through its plural forms. */
const VARS: Partial<Record<string, Record<string, string | number>>> = {
  codeExists: { code: "jne" },
  codeOfDeletedChannel: { code: "jnt" },
  checksBusy: { count: 2 },
};

const SENTENCE = "the server's sentence";

const refused = (err: ShipmentCase) =>
  new ConnectError(SENTENCE, Code.InvalidArgument, undefined, [{ desc: ShipmentServiceErrorSchema, value: { err } }]);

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

describe("shipmentRefusal", () => {
  it("lists every case of ShipmentServiceError", () => {
    const oneof = ShipmentServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = shipmentRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe(SENTENCE);
      // A count is said through its plural forms; every other case has its own key.
      const key = name === "checksBusy" ? "serviceError.shipment.checksBusy_other" : `serviceError.shipment.${name}`;
      expect(i18next.exists(key, { lng: lang, fallbackLng: false })).toBe(true);
      // Its own words — this language's entry for THIS case, never another case's (a reader arm on another key).
      expect(said).toBe(i18next.getFixedT(lang)(`serviceError.shipment.${name}`, VARS[name] ?? {}));
    });
  }

  it("names the code it refused, and the count of checks running", async () => {
    await i18next.changeLanguage("en");

    expect(shipmentRefusal(refused(CASES[2]))).toBe("Code jnt belongs to a deleted channel — restore that channel instead.");
    expect(shipmentRefusal(refused(CASES[9]))).toBe("2 label checks are already running — try again in a moment.");
  });

  it("answers undefined for an error with no ShipmentServiceError", () => {
    expect(shipmentRefusal(new ConnectError(SENTENCE, Code.NotFound))).toBeUndefined();
  });
});
