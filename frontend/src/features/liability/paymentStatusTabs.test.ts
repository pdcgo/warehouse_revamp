import { describe, expect, it } from "vitest";

import { LiabilityPaymentStatus } from "../../gen/warehouse/liability/v1/liability_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { PAYMENT_STATUS_TABS, emptyKeyOf, paymentStatusTabCodec, statusOfTab } from "./paymentStatusTabs";

// each-payment-tab-splits-by-status — the status each tab asks the server for, the address, and every word the tabs
// read: their keys are looked up at run time, so keys.test.ts cannot see them.

function hasKey(catalog: unknown, key: string): boolean {
  let node = catalog;
  for (const part of key.split(".")) {
    if (typeof node !== "object" || node === null || !(part in node)) return false;
    node = (node as Record<string, unknown>)[part];
  }
  return typeof node === "string" && node !== "";
}

describe("paymentStatusTabs", () => {
  it("Semua asks for every status — the waiting one included", () => {
    expect(statusOfTab("all")).toBe(LiabilityPaymentStatus.UNSPECIFIED);
  });

  it("Menunggu asks for the waiting ones — recorded, not yet decided", () => {
    expect(statusOfTab("waiting")).toBe(LiabilityPaymentStatus.RECORDED);
  });

  it("each other tab asks for its one decided status, never the waiting one", () => {
    expect(statusOfTab("accepted")).toBe(LiabilityPaymentStatus.CONFIRMED);
    expect(statusOfTab("rejected")).toBe(LiabilityPaymentStatus.REJECTED);
    expect(statusOfTab("cancelled")).toBe(LiabilityPaymentStatus.CANCELLED);
  });

  it("the tabs are the owner's five, in his order — Menunggu after Semua", () => {
    expect(PAYMENT_STATUS_TABS.map((t) => t.value)).toEqual(["all", "waiting", "accepted", "rejected", "cancelled"]);
  });

  it("the address reads each tab back, and anything else as Semua", () => {
    for (const tab of PAYMENT_STATUS_TABS) {
      expect(paymentStatusTabCodec.decode(paymentStatusTabCodec.encode(tab.value))).toBe(tab.value);
    }
    expect(paymentStatusTabCodec.decode("pending")).toBeUndefined();
  });

  for (const [locale, catalog] of [
    ["en", en],
    ["id", id],
  ] as const) {
    it(`${locale}.json holds every tab's word and every empty line`, () => {
      const keys = [
        ...PAYMENT_STATUS_TABS.map((t) => t.labelKey),
        ...(["mine", "other"] as const).flatMap((side) => PAYMENT_STATUS_TABS.map((t) => emptyKeyOf(side, t.value))),
      ];

      expect(keys.filter((k) => !hasKey(catalog, k))).toEqual([]);
      // Each empty line its own words — no two tabs say the same.
      const lines = (["mine", "other"] as const).flatMap((side) =>
        PAYMENT_STATUS_TABS.map((t) => emptyKeyOf(side, t.value)),
      );
      expect(new Set(lines).size).toBe(10);
    });
  }
});
