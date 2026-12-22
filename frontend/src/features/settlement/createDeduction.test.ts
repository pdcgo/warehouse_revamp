import { describe, expect, it } from "vitest";
import { create } from "@bufbuild/protobuf";

import {
  SettlementEntrySchema,
  SettlementType,
  SourceType,
} from "../../gen/warehouse/settlement/v1/settlement_pb";
import {
  canBeReversed,
  createDeductionSum,
  direction,
  hasLiveCreateDeductions,
  liveCreateDeductions,
  manualEntries,
  netReceived,
} from "../../pages/order-settlement/model";
import {
  cancelledWithDeductions,
  shortNoBreakdown,
  withDeductions,
  withDeductionsAwaiting,
} from "../../pages/order-settlement/fixtures";
import { entryFromWire } from "./adapt";
import { sourceKey } from "./shopEntries";

// SOURCE_TYPE_ORDER_CREATE_DEDUCTION (the-create-deductions-are-sourced-order-create-deduction, #498): one of the
// marketplace's deductions, posted by the order's placement, draws its OWN badge — until #498 the adapter read the
// unknown source as `importer`, so a Potongan row drew *Impor*.
describe("a create deduction carries its own source", () => {
  it("the order's ledger — entryFromWire maps it to order_create_deduction, never importer", () => {
    const row = entryFromWire(
      create(SettlementEntrySchema, {
        id: 3n,
        uniqueId: "order-create-deduction:9:2",
        settlementType: SettlementType.DEDUCTION,
        sourceType: SourceType.ORDER_CREATE_DEDUCTION,
        change: 8_000,
        note: "Biaya Platform",
      }),
    );

    expect(row.sourceType).toBe("order_create_deduction");
    expect(row.settlementType).toBe("deduction");
    expect(row.note).toBe("Biaya Platform");
  });

  it("an unknown source still reads as importer — only the new one moved", () => {
    const row = entryFromWire(create(SettlementEntrySchema, { id: 4n, uniqueId: "u4", sourceType: 99 as SourceType }));

    expect(row.sourceType).toBe("importer");
  });

  it("Entri Toko's badge — sourceKey has its case, never falling through to manual", () => {
    expect(sourceKey(SourceType.ORDER_CREATE_DEDUCTION)).toBe("order_create_deduction");
  });

  it("it is no hand-typed entry — manualEntries leaves it out", () => {
    expect(manualEntries(withDeductions)).toEqual([]);
  });
});

// THE LEDGER'S READS of an order's create deductions (#498): which rows are live, their sum in the marketplace's sign,
// their uncoloured change and no Balikkan.
describe("the ledger reads the create deductions from the rows", () => {
  it("Order C: three live rows, Σ −12.000 in the marketplace's sign — the account's deductionTotal", () => {
    expect(liveCreateDeductions(withDeductions).map((e) => e.note)).toEqual([
      "Voucher & Subsidi",
      "Biaya Platform",
      "Biaya Layanan",
    ]);
    expect(hasLiveCreateDeductions(withDeductions)).toBe(true);
    expect(createDeductionSum(withDeductions)).toBe(-12_000);
    expect(createDeductionSum(withDeductions)).toBe(withDeductions.deductionTotal);
  });

  it("Order C awaiting its payout holds them too, and nothing has reached us", () => {
    expect(hasLiveCreateDeductions(withDeductionsAwaiting)).toBe(true);
    expect(createDeductionSum(withDeductionsAwaiting)).toBe(-12_000);
    expect(withDeductionsAwaiting.entries.at(-1)?.balance).toBe(-88_000);
    expect(netReceived(withDeductionsAwaiting)).toBe(0);
  });

  it("Order D cancelled: every deduction reversed — none live, Σ 0, the saldo back at 0", () => {
    expect(hasLiveCreateDeductions(cancelledWithDeductions)).toBe(false);
    expect(createDeductionSum(cancelledWithDeductions)).toBe(0);
    expect(cancelledWithDeductions.entries.at(-1)?.balance).toBe(0);
    expect(cancelledWithDeductions.deductionTotal).toBe(0);
  });

  it("Order B without a breakdown has none", () => {
    expect(hasLiveCreateDeductions(shortNoBreakdown)).toBe(false);
    expect(createDeductionSum(shortNoBreakdown)).toBe(0);
  });

  it("a Potongan row's change is the estimate — uncoloured, both ways — and a payout's is not", () => {
    const [sale, voucher, platform] = withDeductions.entries;
    const payout = withDeductions.entries.at(-1)!;

    expect(direction(sale)).toBe("opening");
    expect(direction(voucher)).toBe("estimate");
    expect(direction(platform)).toBe("estimate");
    expect(direction(payout)).toBe("in");
  });

  it("no Balikkan on a create deduction or its reversal; every other row keeps today's rule", () => {
    for (const e of withDeductions.entries) {
      expect(canBeReversed(withDeductions, e)).toBe(e.sourceType !== "order_create_deduction");
    }
    const reversals = cancelledWithDeductions.entries.filter((e) => e.reversesId !== undefined);
    expect(reversals).toHaveLength(3);
    for (const e of cancelledWithDeductions.entries.filter((e) => e.sourceType === "order_create_deduction")) {
      expect(canBeReversed(cancelledWithDeductions, e)).toBe(false);
    }
    // The Estimasi and its cancel are `order` rows: offered as today.
    const cancel = cancelledWithDeductions.entries.find((e) => e.settlementType === "initial_total_cancel")!;
    expect(canBeReversed(cancelledWithDeductions, cancel)).toBe(true);
  });
});
