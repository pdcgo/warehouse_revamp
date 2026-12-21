import { describe, expect, it } from "vitest";

import {
  FinancialAccountChangeType as T,
  FinancialAccountProvider as P,
  FinancialAccountType,
} from "../../gen/warehouse/financial_account/v1/financial_account_pb";
import { SourceType } from "../../gen/warehouse/settlement/v1/settlement_pb";
import en from "../../i18n/locales/en.json";
import id from "../../i18n/locales/id.json";
import { PROVIDERS_BY_TYPE, PROVIDER_KEY, SOURCE_KEY, cameByHand, namePlaceholderKey, providerFor } from "./vocab";

// THE PROVIDER VOCABULARY (provider-replaces-account-type, bank-and-wallet-offer-other). Its keys are built from maps
// and templates, never a literal `t("…")`, so i18n/keys.test.ts cannot see them: a provider added to the proto with no
// label would render its raw key on every account screen. This pins each one to real text in both languages.

const catalogs = { en, id } as Record<string, unknown>;

function text(catalog: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], catalog);
}

const PROVIDERS = Object.values(P).filter((v): v is P => typeof v === "number" && v !== P.UNSPECIFIED);

describe("provider labels", () => {
  it("names every provider of the contract, in both languages", () => {
    for (const provider of PROVIDERS) {
      const key = PROVIDER_KEY[provider];
      expect(key, P[provider]).toBeDefined();
      for (const [lang, catalog] of Object.entries(catalogs)) {
        expect(typeof text(catalog, key!), `${lang} ${key}`).toBe("string");
      }
    }
  });

  it("reads Bank lain and Dompet lain in Indonesian", () => {
    expect(text(id, PROVIDER_KEY[P.OTHER_BANK]!)).toBe("Bank lain");
    expect(text(id, PROVIDER_KEY[P.OTHER_WALLET]!)).toBe("Dompet lain");
  });
});

describe("each picked list ends with its other provider (bank-and-wallet-offer-other)", () => {
  it("offers BCA · BNI · Jago · Bank lain for a bank, ShopeePay · Dompet lain for a wallet", () => {
    expect(PROVIDERS_BY_TYPE[FinancialAccountType.BANK_ACCOUNT]).toEqual([P.BCA, P.BNI, P.JAGO, P.OTHER_BANK]);
    expect(PROVIDERS_BY_TYPE[FinancialAccountType.WALLET]).toEqual([P.SHOPEEPAY, P.OTHER_WALLET]);
  });

  it("keeps Kas and Lainnya on their fixed provider", () => {
    expect(PROVIDERS_BY_TYPE[FinancialAccountType.CASH]).toEqual([P.CASH]);
    expect(PROVIDERS_BY_TYPE[FinancialAccountType.UNKNOWN]).toEqual([P.UNKNOWN]);
  });

  it("opens a wallet on ShopeePay and a bank on nothing, and keeps a pick the new type still offers", () => {
    expect(providerFor(FinancialAccountType.WALLET, P.UNSPECIFIED)).toBe(P.SHOPEEPAY);
    expect(providerFor(FinancialAccountType.WALLET, P.OTHER_BANK)).toBe(P.SHOPEEPAY);
    expect(providerFor(FinancialAccountType.WALLET, P.OTHER_WALLET)).toBe(P.OTHER_WALLET);
    expect(providerFor(FinancialAccountType.BANK_ACCOUNT, P.UNSPECIFIED)).toBe(P.UNSPECIFIED);
    expect(providerFor(FinancialAccountType.BANK_ACCOUNT, P.OTHER_WALLET)).toBe(P.UNSPECIFIED);
    expect(providerFor(FinancialAccountType.BANK_ACCOUNT, P.OTHER_BANK)).toBe(P.OTHER_BANK);
    expect(providerFor(FinancialAccountType.CASH, P.OTHER_BANK)).toBe(P.CASH);
  });
});

describe("the name field's example", () => {
  it("says which bank or wallet once an other provider is picked, on both dialogs", () => {
    for (const dialog of ["form", "identify"] as const) {
      expect(namePlaceholderKey(P.BCA, dialog)).toBe(`financialAccounts.${dialog}.namePlaceholder`);
      expect(namePlaceholderKey(P.UNSPECIFIED, dialog)).toBe(`financialAccounts.${dialog}.namePlaceholder`);
      for (const provider of PROVIDERS) {
        const key = namePlaceholderKey(provider, dialog);
        for (const [lang, catalog] of Object.entries(catalogs)) {
          expect(typeof text(catalog, key), `${lang} ${key}`).toBe("string");
        }
      }
    }

    expect(text(id, namePlaceholderKey(P.OTHER_BANK, "form"))).toBe("mis. Mandiri Operasional");
    expect(text(id, namePlaceholderKey(P.OTHER_WALLET, "identify"))).toBe("mis. GoPay TikTok");
  });
});

// HOW A STATEMENT ROW CAME (a-statement-row-says-how-it-came-where-from-and-who). Where an automatic row came from is a map
// of keys by settlement source, never a literal `t("…")`: this pins each to real text, and fails when settlement adds a
// source (a later third-party app) with no name here — the one line the decision says adding an app costs.
describe("where an automatic row came from", () => {
  const SOURCES = Object.values(SourceType).filter((v): v is SourceType => typeof v === "number");
  // MANUAL reads *Manual* (by hand); ORDER and ORDER_CREATE_DEDUCTION never post a withdrawal — the latter posts only the
  // order's create deductions (the-create-deductions-are-sourced-order-create-deduction); UNSPECIFIED is no source.
  const UNNAMED = [SourceType.UNSPECIFIED, SourceType.MANUAL, SourceType.ORDER, SourceType.ORDER_CREATE_DEDUCTION];

  it("names every automatic source of the contract, in both languages", () => {
    for (const source of SOURCES.filter((s) => !UNNAMED.includes(s))) {
      const key = SOURCE_KEY[source];
      expect(key, SourceType[source]).toBeDefined();
      for (const [lang, catalog] of Object.entries(catalogs)) {
        expect(typeof text(catalog, key!), `${lang} ${key}`).toBe("string");
      }
    }

    for (const source of UNNAMED) expect(SOURCE_KEY[source], SourceType[source]).toBeUndefined();
  });

  it("reads Ekstensi Chrome and Impor file in Indonesian", () => {
    expect(text(id, SOURCE_KEY[SourceType.EXTENSION]!)).toBe("Ekstensi Chrome");
    expect(text(id, SOURCE_KEY[SourceType.IMPORTER]!)).toBe("Impor file");
  });

  it("calls a withdrawal typed on Entri Toko by hand, any other source automatic, and a row with none by its type", () => {
    expect(cameByHand({ changeType: T.WITHDRAWAL, settlementSource: SourceType.MANUAL })).toBe(true);
    expect(cameByHand({ changeType: T.WITHDRAWAL, settlementSource: SourceType.EXTENSION })).toBe(false);
    expect(cameByHand({ changeType: T.WITHDRAWAL, settlementSource: SourceType.IMPORTER })).toBe(false);
    expect(cameByHand({ changeType: T.WITHDRAWAL, settlementSource: SourceType.UNSPECIFIED })).toBe(false);
    expect(cameByHand({ changeType: T.TRANSFER, settlementSource: SourceType.UNSPECIFIED })).toBe(true);
    expect(cameByHand({ changeType: T.EXPENSE, settlementSource: SourceType.UNSPECIFIED })).toBe(false);
  });
});
