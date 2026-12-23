import type { MessageInitShape } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { MetricRefusalReason } from "../../gen/warehouse/analytic_base/v1/metric_refusal_pb";
import { SettlementServiceErrorSchema } from "../../gen/warehouse/settlement/v1/settlement_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { settlementRefusal } from "./settlement";

// EVERY SettlementServiceError CASE IS SAID (each-service-declares-its-refusals-as-one-error-oneof): in English and in
// Indonesian, a sentence — never the raw key, never empty — with its facts filled in. The proto's case list is the
// source: a case added there and left out of `settlementRefusal` fails the typecheck, and one left out of here fails
// the count below.

type SettlementCase = MessageInitShape<typeof SettlementServiceErrorSchema>["err"];

/** Every case, its facts filled where it has any. */
const CASES: SettlementCase[] = [
  { case: "badDate", value: {} },
  { case: "unknownSettlementType", value: {} },
  { case: "unknownSourceType", value: {} },
  { case: "initialNeedsOrder", value: {} },
  { case: "deductionNeedsOrder", value: {} },
  { case: "adjustmentIsShopWide", value: {} },
  { case: "withdrawalIsShopWide", value: {} },
  { case: "changeNotFinite", value: {} },
  { case: "shopNotTheTeams", value: {} },
  { case: "noPrimaryCs", value: {} },
  { case: "uniqueIdTaken", value: {} },
  { case: "wrongShop", value: {} },
  { case: "reversesUnknown", value: {} },
  { case: "reversalNotOpposite", value: {} },
  { case: "alreadyReversed", value: {} },
  { case: "nothingToCancel", value: {} },
  { case: "saleAlreadyOpen", value: {} },
  { case: "cancelExceedsSale", value: {} },
  { case: "noAccount", value: {} },
  { case: "shopAndPerson", value: {} },
  { case: "windowBackwards", value: {} },
  { case: "retentionUnreadable", value: {} },
  { case: "retentionEmpty", value: {} },
  { case: "outsideRetention", value: { earliest: "2026-12-15", start: "2026-11-22" } },
  { case: "eventLockUnreadable", value: {} },
  { case: "replayLockHeld", value: {} },
  { case: "brokerCannotSeek", value: {} },
  { case: "metricGroupUnread", value: {} },
  { case: "metricRefused", value: { reason: MetricRefusalReason.NO_METRIC } },
];

const refused = (err: SettlementCase) =>
  new ConnectError("the server's English sentence", Code.FailedPrecondition, undefined, [
    { desc: SettlementServiceErrorSchema, value: { err } },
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

describe("settlementRefusal", () => {
  it("lists every case of SettlementServiceError", () => {
    const oneof = SettlementServiceErrorSchema.oneofs.find((o) => o.name === "err");
    expect(CASES.map((c) => c?.case).sort()).toEqual(oneof?.fields.map((f) => f.localName).sort());
  });

  for (const lang of ["en", "id"] as const) {
    it.each(CASES.map((c) => [c!.case!, c] as const))(`says %s in ${lang}`, async (name, err) => {
      await i18next.changeLanguage(lang);

      const said = settlementRefusal(refused(err));

      expect(said).toBeTruthy();
      expect(said).not.toContain("serviceError.");
      expect(said).not.toContain("{{");
      expect(said).not.toBe("the server's English sentence");
      // The words are this language's own entry, not another's fallback — a metric read's refusal is said from the
      // shared serviceError.metric.* (metricRefusal.test.ts says every reason).
      const facts = { ...(err!.value as Record<string, string>) };
      const key = name === "metricRefused" ? "serviceError.metric.noMetric" : `serviceError.settlement.${name}`;
      expect(said).toBe(i18next.getFixedT(lang)(key, facts));
    });
  }

  it("names both days of a replay outside the retention", async () => {
    await i18next.changeLanguage("en");
    const said = settlementRefusal(refused({ case: "outsideRetention", value: { earliest: "2026-12-15", start: "2026-11-22" } }));

    expect(said).toContain("2026-12-15");
    expect(said).toContain("2026-11-22");

    await i18next.changeLanguage("id");
    const saidId = settlementRefusal(refused({ case: "outsideRetention", value: { earliest: "2026-12-15", start: "2026-11-22" } }));

    expect(saidId).toContain("2026-12-15");
    expect(saidId).toContain("2026-11-22");
    expect(saidId).not.toBe(said);
  });

  it("answers undefined for an error with no SettlementServiceError", () => {
    expect(settlementRefusal(new ConnectError("no detail", Code.InvalidArgument))).toBeUndefined();
  });
});
