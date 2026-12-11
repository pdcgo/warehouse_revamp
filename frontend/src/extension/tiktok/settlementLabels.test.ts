import { describe, expect, it } from "vitest";

import {
  ADJUSTMENT_KIND_WORDS,
  TO_SETTLE_REASON_WORDS,
  TRADE_TYPE_LABELS,
  adjustmentWordsOf,
  toSettleReasonWordsOf,
  tradeTypeLabelOf,
} from "./settlementLabels";

// Seller Center's own words for its Transaksi page (the-panel-also-reads-tiktok-shop, its 🔄 *Step 5's probe*). The
// expected tables are hand-copied from the probe's catalogue read, in its order — the code's tables and these
// cross-check each other, so a typo on either side fails.

describe("the Transaksi page's badges — trade_type → the page's words", () => {
  it("names an order Pesanan, every adjustment-like type Penyesuaian, a rebate Diskon and a reserve Cadangan", () => {
    expect(TRADE_TYPE_LABELS).toEqual({
      1: "Pesanan",
      2: "Penyesuaian",
      3: "Diskon",
      5: "Cadangan",
      6: "Cadangan",
      8: "Penyesuaian",
      9: "Penyesuaian",
      11: "Penyesuaian",
      12: "Penyesuaian",
      16: "Penyesuaian",
      18: "Penyesuaian",
    });
    expect(Object.keys(TRADE_TYPE_LABELS)).toHaveLength(11);
  });

  it("gives a type the table does not name no words — the panel names it by its number", () => {
    expect(tradeTypeLabelOf(1)).toBe("Pesanan");
    expect(tradeTypeLabelOf(2)).toBe("Penyesuaian");
    expect(tradeTypeLabelOf(4)).toBe("");
    expect(tradeTypeLabelOf(0)).toBe("");
  });
});

describe("an adjustment's words", () => {
  it("are Seller Center's own text on the row first, else the page's words for its kind, else none", () => {
    expect(adjustmentWordsOf({ otherFeeText: "Kompensasi khusus", otherFeeType: 14 })).toBe("Kompensasi khusus");
    expect(adjustmentWordsOf({ otherFeeType: 14 })).toBe("Biaya iklan");
    expect(adjustmentWordsOf({ otherFeeType: 11 })).toBe("Penggantian Biaya Logistik");
    expect(adjustmentWordsOf({ otherFeeType: 5 })).toBeUndefined();
    expect(adjustmentWordsOf({})).toBeUndefined();
  });

  it("hold the page's fee-type words for 19 of the 23 kinds — 0, 5, 19 and 22 unresolved", () => {
    expect(ADJUSTMENT_KIND_WORDS).toEqual({
      1: "Penyesuaian ongkir",
      2: "Kompensasi Customer Service",
      3: "Chargeback",
      4: "Penyesuaian Promosi",
      6: "Kompensasi Platform",
      7: "Penalti Platform",
      8: "Potongan biaya pengiriman",
      9: "Biaya layanan gudang",
      10: "Biaya pengiriman sampel",
      11: "Penggantian Biaya Logistik",
      12: "Potongan dana ditanggung penjual",
      13: "Subsidi kepuasan",
      14: "Biaya iklan",
      15: "Pemotongan pajak dari pihak ketiga",
      16: "Biaya sanggahan chargeback",
      17: "Pajak biaya sanggahan chargeback",
      18: "Pemotongan deposit",
      20: "Penyesuaian komisi platform",
      21: "Penyesuaian biaya transaksi",
    });
    expect(Object.keys(ADJUSTMENT_KIND_WORDS)).toHaveLength(19);
  });
});

describe("why an Untuk Dibayar row waits", () => {
  it("reads to_settle_reason in the page's words — none for a reason it does not name", () => {
    expect(TO_SETTLE_REASON_WORDS).toEqual({
      1: "Menunggu tiba",
      2: "Menunggu penyelesaian pengembalian dana/barang",
      3: "Pesanan diterima dan menunggu penyelesaian pembayaran",
      4: "Jumlah penyelesaian pembayaran negatif",
      6: "Menunggu pembuatan label pengiriman",
      7: "Label pengiriman telah dibuat. Menunggu penyelesaian pembayaran.",
    });
    expect(toSettleReasonWordsOf(1)).toBe("Menunggu tiba");
    expect(toSettleReasonWordsOf(5)).toBeUndefined();
    expect(toSettleReasonWordsOf(undefined)).toBeUndefined();
  });
});
