import { Code, ConnectError } from "@connectrpc/connect";
import i18next from "i18next";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { InventoryServiceErrorSchema } from "../../gen/warehouse/inventory/v1/inventory_error_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { inventoryRefusal } from "./inventory";

// A STALE KOREKSI HARGA FORM (#538, each-service-declares-its-refusals-as-one-error-oneof: a case carries its facts) —
// revalue_price_moved names the batch and its unit price NOW, money written as the app writes money, in English and in
// Indonesian: the form still shows the price it opened with, so the sentence is where the person learns the new one.

const refused = (batchId: bigint, priceUnit: number) =>
  new ConnectError("the server's English sentence", Code.FailedPrecondition, undefined, [
    { desc: InventoryServiceErrorSchema, value: { err: { case: "revaluePriceMoved", value: { batchId, priceUnit } } } },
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

describe("inventoryRefusal — revaluePriceMoved", () => {
  it("names the batch and its price now in English", async () => {
    await i18next.changeLanguage("en");

    expect(inventoryRefusal(refused(42n, 13000))).toBe(
      "Batch #42's price changed to Rp 13.000 since the form opened — check it and correct again.",
    );
  });

  it("names the batch and its price now in Indonesian", async () => {
    await i18next.changeLanguage("id");

    expect(inventoryRefusal(refused(42n, 13000))).toBe(
      "Harga batch #42 berubah menjadi Rp 13.000 sejak formulir dibuka — periksa lalu koreksi lagi.",
    );
  });

  it("writes a price with cents as the app writes money", async () => {
    await i18next.changeLanguage("en");

    expect(inventoryRefusal(refused(7n, 45700.5))).toContain("changed to Rp 45.700,5 since");
  });
});
