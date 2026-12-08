import { Code, ConnectError } from "@connectrpc/connect";
import { describe, expect, it } from "vitest";

import { SettlementFlow } from "../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import {
  flowOf,
  isDay,
  mondayOf,
  periodDays,
  settlementOf,
  settlementPageOf,
  settlementQueryOf,
  walletRupiah,
} from "./settlement";
import type { WalletTransaction } from "./settlement";

// SELLER CENTRE'S WALLET → ExtractSettlementList's answer (penyelesaian-lists-shopees-income — the wallet page). MADE-UP
// values only — this repo is public.

/** A made-up order income, as the wallet reader hands it back: type 101, money in, PLAIN rupiah. */
const ORDER_INCOME: WalletTransaction = {
  transaction_id: "7700000000000000101",
  transaction_type: 101,
  money_flow: 2,
  amount: 125_500,
  create_time: 1_796_000_000,
  comment: "",
  order_id: 900000001,
  order_sn: "261201SWXW0001",
  user_name: "pembeli.contoh",
  product_name: "Kaos Polos Katun",
  item_length: 3,
};

/** A made-up adjustment: type 464, money in, Shopee's comment as its words, no order. */
const ADJUSTMENT: WalletTransaction = {
  transaction_id: "7700000000000000464",
  transaction_type: 464,
  money_flow: 2,
  amount: 4_000,
  create_time: 1_795_900_000,
  comment: " Adjustment for Affiliate Free Sample Shipping Fee ",
  order_id: 0,
  order_sn: "",
  user_name: "",
  product_name: "",
  item_length: 0,
};

/** A made-up withdrawal: type 4000, money out, a NEGATIVE amount as Shopee may write it. */
const WITHDRAWAL: WalletTransaction = {
  transaction_id: 7700000000004000,
  transaction_type: 4000,
  money_flow: 3,
  amount: -250_000,
  create_time: 1_795_800_000,
  comment: "",
};

describe("flowOf — Shopee's money_flow → the direction", () => {
  it("is in for 2, out for 3, unspecified for anything else", () => {
    expect(flowOf(2)).toBe(SettlementFlow.IN);
    expect(flowOf(3)).toBe(SettlementFlow.OUT);
    for (const other of [0, 1, 4, "2", undefined, null]) {
      expect(flowOf(other)).toBe(SettlementFlow.UNSPECIFIED);
    }
  });
});

describe("walletRupiah — the amount, PLAIN rupiah (not the order list's ÷ 100 000 unit), without its sign", () => {
  it("takes the number as rupiah — never divided — and drops the sign", () => {
    expect(walletRupiah(125_500)).toBe(125_500);
    expect(walletRupiah(-250_000)).toBe(250_000);
    expect(walletRupiah(1_250.5)).toBe(1_250.5);
    expect(walletRupiah("89000")).toBe(89_000);
    expect(walletRupiah(0)).toBe(0);
  });

  it("is undefined — never a 0 — for what Shopee could not mean", () => {
    for (const value of [undefined, null, "", "Rp 1.000", "12*00", NaN, Infinity, {}, true]) {
      expect(walletRupiah(value)).toBeUndefined();
    }
  });
});

describe("the label — what Shopee's wallet page calls the transaction (walletLabels.ts), never its note", () => {
  it("is the order's income with its number for 101 — whatever the note says", () => {
    expect(settlementOf(ORDER_INCOME)?.label).toBe("Penghasilan dari Pesanan #261201SWXW0001");
    expect(settlementOf({ ...ORDER_INCOME, comment: "something else" })?.label).toBe("Penghasilan dari Pesanan #261201SWXW0001");
  });

  it("is the type's title for any other type the page names — a JSON note never; \"\" for a type it does not name", () => {
    expect(settlementOf({ ...ADJUSTMENT, comment: '{"free_sample_order_id":"1700000000000000001"}' })?.label).toBe(
      "Adjustment for Affiliate Free Sample Shipping Fee",
    );
    expect(settlementOf(WITHDRAWAL)?.label).toBe("Penarikan");
    expect(settlementOf({ ...WITHDRAWAL, transaction_type: 478, comment: "  Something of Shopee's  " })?.label).toBe("");
  });
});

// The 🔄 *Shopee's own title and reason are read too* — MADE-UP keys and words where the key is not Shopee's.
describe("Shopee's own title — the label's order: shopee_title, the table by txn_title, the table by type, \"\"", () => {
  it("takes Shopee's own title first, its placeholders filled from the row — over the table by key and by type", () => {
    const s = settlementOf({ ...ORDER_INCOME, txn_title: " swx_contoh_biaya ", shopee_title: "Biaya Contoh #{order} ({order_id}) {bulan}" });

    expect(s?.label).toBe("Biaya Contoh #261201SWXW0001 (900000001)");
    expect(s?.shopeeTitle).toBe("Biaya Contoh #261201SWXW0001 (900000001)");
    expect(s?.titleKey).toBe("swx_contoh_biaya");
    expect(settlementOf({ ...WITHDRAWAL, txn_title: "ps_wallet_adjustment", shopee_title: "Judul Dari Katalog" })?.label).toBe("Judul Dari Katalog");
  });

  it("names a row by the table's title for its txn_title — over the type's — the order number filled in", () => {
    expect(settlementOf({ ...WITHDRAWAL, txn_title: "ps_wallet_adjustment" })?.label).toBe("Penyesuaian oleh Shopee (Lihat Rincian)");
    expect(settlementOf({ ...ADJUSTMENT, transaction_type: 478, order_sn: "261201SWXW0012", txn_title: "ps_wallet_transaction_history_payment" })?.label).toBe(
      "Penghasilan dari Pesanan #261201SWXW0012",
    );
    expect(settlementOf({ ...WITHDRAWAL, txn_title: "ps_wallet_adjustment" })?.shopeeTitle).toBeUndefined();
  });

  it("falls back to the type's title — and \"\" for the four unnamed types — when txn_title is blank or names nothing known", () => {
    expect(settlementOf({ ...WITHDRAWAL, txn_title: "" })?.label).toBe("Penarikan");
    expect(settlementOf({ ...WITHDRAWAL, txn_title: "swx_tidak_dikenal" })?.label).toBe("Penarikan");
    for (const type of [478, 479, 483, 484]) {
      const s = settlementOf({ ...WITHDRAWAL, transaction_type: type, txn_title: "swx_tidak_dikenal" });

      expect(s?.label).toBe("");
      expect(s?.titleKey).toBe("swx_tidak_dikenal");
      expect(s?.shopeeTitle).toBeUndefined();
    }
  });

  it("ignores a found title with no key, and one that is blank once its placeholders are out", () => {
    expect(settlementOf({ ...WITHDRAWAL, shopee_title: "Judul Tanpa Kunci" })?.label).toBe("Penarikan");
    expect(settlementOf({ ...WITHDRAWAL, shopee_title: "Judul Tanpa Kunci" })?.shopeeTitle).toBeUndefined();
    const blank = settlementOf({ ...WITHDRAWAL, txn_title: "swx_contoh_biaya", shopee_title: " {campaign_name} " });

    expect(blank?.shopeeTitle).toBeUndefined();
    expect(blank?.label).toBe("Penarikan");
  });

  it("hands back txn_title and reason trimmed — unset when blank or not text", () => {
    const s = settlementOf({ ...ADJUSTMENT, transaction_type: 401, txn_title: "  ps_wallet_adjustment ", reason: "  Selisih ongkir contoh  " });

    expect(s?.titleKey).toBe("ps_wallet_adjustment");
    expect(s?.reason).toBe("Selisih ongkir contoh");
    for (const blank of ["", "   ", undefined, null, 7]) {
      const b = settlementOf({ ...ADJUSTMENT, txn_title: blank, reason: blank });

      expect(b?.titleKey).toBeUndefined();
      expect(b?.reason).toBeUndefined();
    }
  });
});

// settlement_importer's ShopeeWalletSync posts a withdrawal only when completed (only-a-successful-withdrawal-is-recorded):
// the answer carries Shopee's status as given.
describe("settlementOf — Shopee's status", () => {
  it("hands back a whole-number status as it is — 3 completed, 4 failed", () => {
    expect(settlementOf({ ...WITHDRAWAL, status: 3 })?.status).toBe(3);
    expect(settlementOf({ ...WITHDRAWAL, status: 4 })?.status).toBe(4);
    expect(settlementOf({ ...ORDER_INCOME, status: 2 })?.status).toBe(2);
  });

  it("leaves it unset when Shopee gave no whole number", () => {
    for (const odd of [undefined, null, "3", 3.5, Number.NaN, 2 ** 40]) {
      expect(settlementOf({ ...WITHDRAWAL, status: odd })?.status).toBeUndefined();
    }
  });
});

describe("settlementOf — one transaction", () => {
  it("maps an order's income: the label, in, plain rupiah, the time, the order and the buyer", () => {
    expect(settlementOf(ORDER_INCOME)).toEqual({
      transactionId: "7700000000000000101",
      transactionType: 101,
      label: "Penghasilan dari Pesanan #261201SWXW0001",
      flow: SettlementFlow.IN,
      amount: 125_500,
      createdAt: 1_796_000_000n,
      orderSn: "261201SWXW0001",
      orderId: "900000001",
      buyerUsername: "pembeli.contoh",
      productName: "Kaos Polos Katun",
      itemCount: 3,
      description: undefined,
    });
  });

  it("maps an adjustment: its type's title as its label, Shopee's note as its description, no order (blanks and 0 → unset)", () => {
    expect(settlementOf(ADJUSTMENT)).toEqual({
      transactionId: "7700000000000000464",
      transactionType: 464,
      label: "Adjustment for Affiliate Free Sample Shipping Fee",
      flow: SettlementFlow.IN,
      amount: 4_000,
      createdAt: 1_795_900_000n,
      orderSn: undefined,
      orderId: undefined,
      buyerUsername: undefined,
      productName: undefined,
      itemCount: undefined,
      description: "Adjustment for Affiliate Free Sample Shipping Fee",
    });
  });

  it("maps money out: out, the amount without its sign, a number id written out, the withdrawal's title", () => {
    const s = settlementOf(WITHDRAWAL);

    expect(s?.transactionId).toBe("7700000000004000");
    expect(s?.flow).toBe(SettlementFlow.OUT);
    expect(s?.amount).toBe(250_000);
    expect(s?.label).toBe("Penarikan");
  });

  it("leaves out a transaction with no id — and a null one", () => {
    expect(settlementOf({ ...ORDER_INCOME, transaction_id: " " })).toBeUndefined();
    expect(settlementOf({ ...ORDER_INCOME, transaction_id: 1.5 })).toBeUndefined();
    expect(settlementOf(null)).toBeUndefined();
  });

  it("reads a type that is no whole number as 0, a time that is none as 0, and an order id only as digits", () => {
    const s = settlementOf({ transaction_id: "T1", transaction_type: "101", create_time: 0, order_id: "12a", amount: "x" });

    expect(s?.transactionType).toBe(0);
    expect(s?.label).toBe("");
    expect(s?.createdAt).toBe(0n);
    expect(s?.orderId).toBeUndefined();
    expect(s?.amount).toBeUndefined();
    expect(settlementOf({ transaction_id: "T2", order_id: "249990775257653" })?.orderId).toBe("249990775257653");
  });
});

describe("settlementPageOf — one page", () => {
  const ALL = [ORDER_INCOME, ADJUSTMENT, WITHDRAWAL, { transaction_id: "" }];

  it("keeps Shopee's order, leaves out a transaction with no id, and gives the cursor while Shopee has more", () => {
    const page = settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, " cur-wallet-2 ", true);

    expect(page.settlements?.map((s) => s.transactionId)).toEqual(["7700000000000000101", "7700000000000000464", "7700000000004000"]);
    expect(page.nextCursor).toBe("cur-wallet-2");
  });

  it("keeps only money in for IN, only money out for OUT — the cursor all the same", () => {
    const ins = settlementPageOf(SettlementFlow.IN, ALL, "cur-wallet-2", true);
    const outs = settlementPageOf(SettlementFlow.OUT, ALL, "cur-wallet-2", true);

    expect(ins.settlements?.map((s) => s.transactionType)).toEqual([101, 464]);
    expect(outs.settlements?.map((s) => s.transactionType)).toEqual([4000]);
    expect(outs.nextCursor).toBe("cur-wallet-2");
    expect(settlementPageOf(SettlementFlow.OUT, [ORDER_INCOME], "cur-wallet-2", true)).toEqual({ settlements: [], nextCursor: "cur-wallet-2" });
  });

  it("gives no cursor unless has_more is true — whatever next_cursor says", () => {
    expect(settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, "cur-wallet-2", false).nextCursor).toBeUndefined();
    expect(settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, "cur-wallet-2", undefined).nextCursor).toBeUndefined();
    expect(settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, "cur-wallet-2", "true").nextCursor).toBeUndefined();
    expect(settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, "  ", true).nextCursor).toBeUndefined();
    expect(settlementPageOf(SettlementFlow.UNSPECIFIED, ALL, 1764000000123, true).nextCursor).toBe("1764000000123");
  });
});

describe("the days asked", () => {
  // Thursday 3 Dec 2026, 10:00 WIB.
  const THU = new Date(Date.UTC(2026, 11, 3, 3, 0));

  it("knows a real YYYY-MM-DD day", () => {
    expect(isDay("2026-12-03")).toBe(true);
    expect(isDay("2028-02-29")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "2026-1-3", "03-12-2026", "2026-12-03T00:00", "", "today"]) {
      expect(isDay(bad)).toBe(false);
    }
  });

  it("finds a week's Monday — Monday to Sunday", () => {
    expect(mondayOf("2026-12-03")).toBe("2026-11-30");
    expect(mondayOf("2026-11-30")).toBe("2026-11-30");
    expect(mondayOf("2026-12-06")).toBe("2026-11-30");
    expect(mondayOf("2026-12-07")).toBe("2026-12-07");
  });

  it("Bulan Ini = the 1st to today; Minggu Ini = Monday to today; 30 hari = today and the 29 days before", () => {
    expect(periodDays("month", THU)).toEqual({ startDate: "2026-12-01", endDate: "2026-12-03" });
    expect(periodDays("week", THU)).toEqual({ startDate: "2026-11-30", endDate: "2026-12-03" });
    expect(periodDays("days30", THU)).toEqual({ startDate: "2026-11-04", endDate: "2026-12-03" });
  });

  it("counts the days in Jakarta — 18:00 UTC on 30 Nov is already 1 Dec in WIB: this month is December", () => {
    expect(periodDays("month", new Date(Date.UTC(2026, 10, 30, 18, 0)))).toEqual({ startDate: "2026-12-01", endDate: "2026-12-01" });
    expect(periodDays("week", new Date(Date.UTC(2026, 11, 6, 23, 30)))).toEqual({ startDate: "2026-12-07", endDate: "2026-12-07" });
  });
});

describe("settlementQueryOf — the request → what to read", () => {
  const THU = new Date(Date.UTC(2026, 11, 3, 3, 0));
  /** 00:00 WIB of 1 Dec 2026 and 23:59:59 WIB of 3 Dec 2026, unix seconds. */
  const DEC_1_START = Date.UTC(2026, 10, 30, 17, 0) / 1000;
  const DEC_3_END = Date.UTC(2026, 11, 3, 16, 59, 59) / 1000;

  const refusal = (req: Parameters<typeof settlementQueryOf>[0]) => {
    try {
      settlementQueryOf(req, THU);
    } catch (e) {
      return ConnectError.from(e);
    }

    return undefined;
  };

  it("with no days reads this month as the wallet page does — its 1st 00:00 WIB to today 23:59:59 WIB — both ways", () => {
    expect(settlementQueryOf({}, THU)).toEqual({
      days: { startDate: "2026-12-01", endDate: "2026-12-03" },
      beginTime: DEC_1_START,
      endTime: DEC_3_END,
      flow: SettlementFlow.UNSPECIFIED,
      cursor: undefined,
    });
  });

  it("takes the request's days (WIB bounds), its direction and its cursor", () => {
    expect(settlementQueryOf({ startDate: "2026-11-01", endDate: "2026-11-30", flow: SettlementFlow.OUT, cursor: "cur-2" }, THU)).toEqual({
      days: { startDate: "2026-11-01", endDate: "2026-11-30" },
      beginTime: Date.UTC(2026, 9, 31, 17, 0) / 1000,
      endTime: Date.UTC(2026, 10, 30, 16, 59, 59) / 1000,
      flow: SettlementFlow.OUT,
      cursor: "cur-2",
    });
  });

  it("one day missing takes this month's end; a blank cursor is the first page; an unknown direction is both", () => {
    expect(settlementQueryOf({ startDate: "2026-11-02" }, THU).days).toEqual({ startDate: "2026-11-02", endDate: "2026-12-03" });
    expect(settlementQueryOf({ endDate: "2026-12-02" }, THU).days).toEqual({ startDate: "2026-12-01", endDate: "2026-12-02" });
    expect(settlementQueryOf({ cursor: "  " }, THU).cursor).toBeUndefined();
    expect(settlementQueryOf({ flow: 9 as SettlementFlow }, THU).flow).toBe(SettlementFlow.UNSPECIFIED);
    expect(settlementQueryOf({ flow: SettlementFlow.IN }, THU).flow).toBe(SettlementFlow.IN);
  });

  // penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*.
  it("takes the wallet page's own filter verbatim — its time over the days, its types — and none of it when not given", () => {
    const types = [4000, 4001, 402];

    expect(settlementQueryOf({ transactionTypes: types, beginTime: 1_796_058_000n, endTime: 1_796_489_999n, cursor: "cur-2" }, THU)).toEqual({
      days: { startDate: "2026-12-01", endDate: "2026-12-03" },
      beginTime: 1_796_058_000,
      endTime: 1_796_489_999,
      flow: SettlementFlow.UNSPECIFIED,
      types,
      cursor: "cur-2",
    });
    expect(settlementQueryOf({ startDate: "2026-11-01", beginTime: 1_796_058_000n }, THU)).toMatchObject({ beginTime: 1_796_058_000, endTime: DEC_3_END });
    expect(settlementQueryOf({ endTime: 1_796_489_999n }, THU)).toMatchObject({ beginTime: DEC_1_START, endTime: 1_796_489_999 });
    expect(settlementQueryOf({ transactionTypes: [] }, THU)).not.toHaveProperty("types");
    expect(settlementQueryOf({}, THU)).not.toHaveProperty("types");
  });

  it("refuses a time below 0, and a begin after the end", () => {
    for (const req of [{ beginTime: -1n }, { endTime: -5n }, { beginTime: 1_796_489_999n, endTime: 1_796_058_000n }, { beginTime: BigInt(DEC_3_END + 1) }]) {
      expect(refusal(req)?.code, String(req.beginTime ?? req.endTime)).toBe(Code.InvalidArgument);
    }
    expect(refusal({ beginTime: 1_796_058_000n, endTime: 1_796_058_000n })).toBeUndefined();
  });

  it("refuses a malformed day, and a first day after the last", () => {
    for (const req of [{ startDate: "2026-02-30" }, { endDate: "3 Dec 2026" }, { startDate: "" }, { startDate: "2026-12-03", endDate: "2026-12-02" }]) {
      expect(refusal(req)?.code, JSON.stringify(req)).toBe(Code.InvalidArgument);
    }
    expect(refusal({ startDate: "2026-12-03", endDate: "2026-12-03" })).toBeUndefined();
  });
});
