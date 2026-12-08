import { describe, expect, it } from "vitest";

import { WALLET_TRANSACTION_TYPES } from "./settlementReader";
import {
  UNRESOLVED_WALLET_TYPES,
  WALLET_NOTE_LABELS,
  WALLET_TITLES,
  WALLET_TITLE_KEYS,
  filledTitleOf,
  walletNoteOf,
  walletTitleByKey,
  walletTitleOf,
} from "./walletLabels";

// SHOPEE'S OWN WORDS FOR A WALLET TRANSACTION (penyelesaian-lists-shopees-income — its 🔄 *A transaction reads as
// Shopee's page shows it*). MADE-UP values only — this repo is public.

describe("WALLET_TITLES — every type the wallet page asks for", () => {
  it("names 46 of the page's 50 types; the other 4 are listed as not resolved — none left over, none extra", () => {
    const named = WALLET_TRANSACTION_TYPES.filter((type) => WALLET_TITLES[type] !== undefined);
    const unnamed = WALLET_TRANSACTION_TYPES.filter((type) => WALLET_TITLES[type] === undefined);

    expect(named).toHaveLength(46);
    expect(unnamed).toEqual([...UNRESOLVED_WALLET_TYPES]);
    expect(Object.keys(WALLET_TITLES).map(Number).every((type) => WALLET_TRANSACTION_TYPES.includes(type))).toBe(true);
  });
});

describe("walletTitleOf — what the wallet page calls a transaction", () => {
  it("is the order's income with its number for 101 and 102 — the words alone without one", () => {
    expect(walletTitleOf(101, "261201SWXW0001", "")).toBe("Penghasilan dari Pesanan #261201SWXW0001");
    expect(walletTitleOf(102, " 261201SWXW0002 ", undefined)).toBe("Penghasilan dari Pesanan #261201SWXW0002");
    expect(walletTitleOf(101, undefined, "")).toBe("Penghasilan dari Pesanan");
    expect(walletTitleOf(101, "  ", "")).toBe("Penghasilan dari Pesanan");
  });

  it("is the page's word for each group — a withdrawal, an adjustment — whatever the note says", () => {
    for (const type of [201, 203, 4000, 4001]) {
      expect(walletTitleOf(type, undefined, "")).toBe("Penarikan");
    }
    for (const type of [401, 402, 406, 407, 408, 411, 415, 468, 471, 474, 477]) {
      expect(walletTitleOf(type, "261201SWXW0003", '{"order_sn":"261201SWXW0003"}')).toBe("Penyesuaian oleh Shopee (Lihat Rincian)");
    }
  });

  it("is the type's own title from the page's catalogue — never Shopee's note", () => {
    expect(walletTitleOf(464, undefined, '{"free_sample_order_id":"1700000000000000001"}')).toBe("Adjustment for Affiliate Free Sample Shipping Fee");
    expect(walletTitleOf(465, undefined, "")).toBe("Kompensasi Barang Tidak Sampai");
    expect(walletTitleOf(461, undefined, "")).toBe("Penyesuaian oleh Shopee");
    expect(walletTitleOf(462, undefined, "")).toBe("Biaya Komisi AMS");
    expect(walletTitleOf(801, undefined, "")).toBe("Pembayaran SPinjam untuk Penjual");
    expect(walletTitleOf(802, undefined, "")).toBe("Pencairan SPinjam untuk Penjual");
    expect(walletTitleOf(450, undefined, "")).toBe("Isi Saldo Iklan Otomatis");
  });

  it("is the refund title with the order number, else the refund words (301, 302, 504, 505)", () => {
    for (const type of [301, 302, 504, 505]) {
      expect(walletTitleOf(type, "261201SWXW0004", "")).toBe("Pengembalian Dana untuk 261201SWXW0004");
      expect(walletTitleOf(type, undefined, "")).toBe("Pengembalian Dana");
    }
  });

  it("reads the note for 502 — an order id, the SPM switch, else the top-up words (as 503)", () => {
    expect(walletTitleOf(502, undefined, '{"order_id":900000005}')).toBe("Pembayaran dengan Saldo Penjual");
    expect(walletTitleOf(502, undefined, '{"orderId":"900000005"}')).toBe("Pembayaran dengan Saldo Penjual");
    expect(walletTitleOf(502, undefined, '{"with_spm_description":true}')).toBe("Payment to Shopee");
    expect(walletTitleOf(502, undefined, '{"order_id":0,"with_spm_description":false}')).toBe(
      "Pembayaran dengan Saldo Penjual - Isi Ulang Saldo Iklan/Koin Penjual",
    );
    expect(walletTitleOf(502, undefined, "not json")).toBe("Pembayaran dengan Saldo Penjual - Isi Ulang Saldo Iklan/Koin Penjual");
    expect(walletTitleOf(503, undefined, '{"order_id":900000005}')).toBe("Pembayaran dengan Saldo Penjual - Isi Ulang Saldo Iklan/Koin Penjual");
  });

  it("is \"\" for a type the page's list does not name — the panel names it by its type", () => {
    for (const type of [...UNRESOLVED_WALLET_TYPES, 0, 999, 5001]) {
      expect(walletTitleOf(type, "261201SWXW0005", '{"order_sn":"261201SWXW0005"}')).toBe("");
    }
  });
});

// The 🔄 *Shopee's own title and reason are read too*: `txn_title` is a key of the page's catalogue.
describe("each title's catalogue key — what a txn_title naming it resolves to", () => {
  it("records the key each type's title was read from — every type but 502 / 503, whose title joins two keys", () => {
    const keyed = Object.entries(WALLET_TITLES).filter(([, title]) => title.key !== undefined);

    expect(keyed).toHaveLength(44);
    expect(Object.entries(WALLET_TITLES).filter(([, title]) => title.key === undefined).map(([type]) => Number(type))).toEqual([502, 503]);
    expect(WALLET_TITLES[101]?.key).toBe("ps_wallet_transaction_history_payment");
    expect(WALLET_TITLES[401]?.key).toBe("ps_wallet_adjustment");
    expect(WALLET_TITLES[471]?.key).toBe("sp_wallet_adjustment");
    expect(WALLET_TITLES[473]?.key).toBe("sp_wt_473_scs_supplier_wallet_payment_request_deduct_title");
  });

  it("knows each key once — the types' keys and 502's note-picked Payment to Shopee", () => {
    expect(new Set(WALLET_TITLE_KEYS).size).toBe(WALLET_TITLE_KEYS.length);
    expect(WALLET_TITLE_KEYS).toContain("sp_wt_spm_deduct_title");
    expect(WALLET_TITLE_KEYS).toContain("ps_wallet_wallet_payment");
    expect(WALLET_TITLE_KEYS).not.toContain("label_refund");
    expect(WALLET_TITLE_KEYS).toHaveLength(24);
  });
});

describe("walletTitleByKey — a txn_title the table names", () => {
  it("is the key's words, with the order number where they name one — the words alone without it", () => {
    expect(walletTitleByKey("ps_wallet_adjustment", undefined)).toBe("Penyesuaian oleh Shopee (Lihat Rincian)");
    expect(walletTitleByKey(" sp_wt_464_affiliate_sample_shipping_fee_deduction_title ", undefined)).toBe("Adjustment for Affiliate Free Sample Shipping Fee");
    expect(walletTitleByKey("ps_wallet_transaction_history_payment", "261201SWXW0008")).toBe("Penghasilan dari Pesanan #261201SWXW0008");
    expect(walletTitleByKey("ps_wallet_transaction_history_payment", " ")).toBe("Penghasilan dari Pesanan");
    expect(walletTitleByKey("wallet_refunds_for_order_text", undefined)).toBe("Pengembalian Dana");
    expect(walletTitleByKey("ps_wallet_wallet_payment", "261201SWXW0009")).toBe("Pembayaran dengan Saldo Penjual");
    expect(walletTitleByKey("sp_wt_spm_deduct_title", undefined)).toBe("Payment to Shopee");
  });

  it("is undefined for no key, a blank one, or a key the table does not name", () => {
    for (const key of [undefined, "", "  ", "label_refund", "swx_contoh_judul", "PS_WALLET_ADJUSTMENT"]) {
      expect(walletTitleByKey(key, "261201SWXW0010")).toBeUndefined();
    }
  });
});

describe("filledTitleOf — a title from Shopee's catalogue, never with a brace", () => {
  const ORDER = { orderSn: "261201SWXW0011", orderId: "900000011" };

  it("fills the order's placeholders the page fills — the number, the id — in any spelling", () => {
    expect(filledTitleOf("Penghasilan dari Pesanan #{order}", ORDER)).toBe("Penghasilan dari Pesanan #261201SWXW0011");
    expect(filledTitleOf("Pengembalian Dana untuk {ordersn}", ORDER)).toBe("Pengembalian Dana untuk 261201SWXW0011");
    expect(filledTitleOf("Penyesuaian pesanan {order_sn} ({orderSn})", ORDER)).toBe("Penyesuaian pesanan 261201SWXW0011 (261201SWXW0011)");
    expect(filledTitleOf("Biaya untuk {order_id} / {orderId}", ORDER)).toBe("Biaya untuk 900000011 / 900000011");
  });

  it("leaves out a placeholder it cannot fill — a # before it and a separator left dangling too", () => {
    expect(filledTitleOf("Penghasilan dari Pesanan #{order}", {})).toBe("Penghasilan dari Pesanan");
    expect(filledTitleOf("Penyesuaian Saldo Penjual untuk Pesanan Gagal: {order_sn}", { orderSn: " " })).toBe(
      "Penyesuaian Saldo Penjual untuk Pesanan Gagal",
    );
    expect(filledTitleOf("{campaign_name} - Biaya Paket {month_year} Contoh", ORDER)).toBe("Biaya Paket Contoh");
    expect(filledTitleOf("Biaya {} contoh {group", ORDER)).toBe("Biaya contoh group");
  });

  it("gives the text trimmed as it is when it holds no placeholder", () => {
    expect(filledTitleOf("  Judul   Contoh  ", ORDER)).toBe("Judul Contoh");
  });

  it("is undefined for what is not text, or nothing once the placeholders are out", () => {
    for (const text of [undefined, null, 5, "", "   ", "{order_sn}", "#{campaign}: "]) {
      expect(filledTitleOf(text, {})).toBeUndefined();
    }
  });
});

describe("walletNoteOf — Shopee's note, as the page's detail shows it", () => {
  it("turns a JSON note's known keys into Shopee's labelled lines — never the raw JSON", () => {
    const note = walletNoteOf('{"free_sample_order_id":"1700000000000000001"}');

    expect(note).toEqual({ fields: [{ key: "free_sample_order_id", label: "Free Sample Order ID", value: "1700000000000000001" }] });
    expect(JSON.stringify(note.fields.map((f) => f.value))).not.toContain("{");
  });

  it("labels every known key, in the page's order, camelCase too — and leaves an unknown key out", () => {
    const note = walletNoteOf(
      ' {"tracking_number":"SPXID000000000001","orderSn":"261201SWXW0006","shop_secret":"x","ppp_project_id":42,"freeSampleOrderId":"1700000000000000002","payment_request_id":"PR-1","repayment_id":"RP-1"} ',
    );

    expect(note.text).toBeUndefined();
    expect(note.fields.map((f) => [f.key, f.label, f.value])).toEqual([
      ["free_sample_order_id", "Free Sample Order ID", "1700000000000000002"],
      ["ppp_project_id", "PPP Project ID", "42"],
      ["order_sn", "No. Pesanan", "261201SWXW0006"],
      ["tracking_number", "No. Resi", "SPXID000000000001"],
      ["payment_request_id", "Payment Request ID", "PR-1"],
      ["repayment_id", "No. Pembayaran", "RP-1"],
    ]);
    expect(WALLET_NOTE_LABELS.map((l) => l.key)).not.toContain("shop_secret");
  });

  it("keeps a whole number past 2^53 in its exact digits — JSON.parse would round it", () => {
    expect(walletNoteOf('{"free_sample_order_id": 1795000000000000001}').fields[0]?.value).toBe("1795000000000000001");
    expect(walletNoteOf('{"free_sample_order_id":17}').fields[0]?.value).toBe("17");
  });

  it("leaves out a blank value, a switch, a list, an object and null", () => {
    expect(walletNoteOf('{"order_sn":"  ","tracking_number":true,"payment_request_id":[1],"repayment_id":{"a":1},"ppp_project_id":null}')).toEqual({
      fields: [],
    });
  });

  it("shows nothing of a note that looks like JSON but is a list or does not parse", () => {
    expect(walletNoteOf('[{"order_sn":"261201SWXW0007"}]')).toEqual({ fields: [] });
    expect(walletNoteOf('{"free_sample_order_id":"17')).toEqual({ fields: [] });
    expect(walletNoteOf("{}")).toEqual({ fields: [] });
  });

  it("gives a plain-text note as its text, trimmed — and nothing for a blank or missing one", () => {
    expect(walletNoteOf("  Penyesuaian saldo contoh  ")).toEqual({ fields: [], text: "Penyesuaian saldo contoh" });
    expect(walletNoteOf("   ")).toEqual({ fields: [] });
    expect(walletNoteOf(undefined)).toEqual({ fields: [] });
    expect(walletNoteOf(12)).toEqual({ fields: [] });
  });
});
