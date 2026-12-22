import { describe, expect, it } from "vitest";
import { create } from "@bufbuild/protobuf";

import { SettlementEntrySchema, SourceType } from "../../gen/warehouse/settlement/v1/settlement_pb";
import { manualEntries, type OrderSettlement } from "../../pages/order-settlement/model";
import { entryFromWire } from "./adapt";
import { sourceKey } from "./shopEntries";

// SOURCE_TYPE_EXTENSION (the-extension-syncs-shopee-wallet-transactions): a Shopee wallet transaction synced from the
// extension draws its OWN badge on both settlement screens, Ekstensi (the-source-is-a-badge, owner A, backlog #283) —
// and only the badge changes: it is imported money everywhere else, so the order's ledger never counts it as a
// hand-typed entry (manualEntries reviews `manual` rows only).
describe("an extension-synced entry draws Ekstensi and stays imported money", () => {
  it("Entri Toko's badge — sourceKey", () => {
    expect(sourceKey(SourceType.EXTENSION)).toBe("extension");
    expect(sourceKey(SourceType.IMPORTER)).toBe("importer");
    expect(sourceKey(SourceType.MANUAL)).toBe("manual");
    expect(sourceKey(SourceType.ORDER)).toBe("order");
  });

  it("the order's ledger — entryFromWire", () => {
    const wire = create(SettlementEntrySchema, { id: 9n, uniqueId: "shopee:wallet:7700000000000000101", sourceType: SourceType.EXTENSION });

    expect(entryFromWire(wire).sourceType).toBe("extension");
  });

  it("the manual-entry review leaves it out, as it leaves an import out — manualEntries", () => {
    const entries = [SourceType.IMPORTER, SourceType.EXTENSION, SourceType.MANUAL, SourceType.ORDER].map((sourceType, i) =>
      entryFromWire(create(SettlementEntrySchema, { id: BigInt(i + 1), uniqueId: `u${i + 1}`, sourceType })),
    );
    const settlement: OrderSettlement = {
      orderId: 1n,
      orderRef: "240929WXYZ",
      shopId: 21n,
      shopName: "Melati Official",
      teamName: "Toko Melati",
      initialTotal: 0,
      deductionTotal: 0,
      lastBalance: 0,
      goodsCost: 0,
      entries,
    };

    expect(manualEntries(settlement).map((e) => e.sourceType)).toEqual(["manual"]);
  });
});
