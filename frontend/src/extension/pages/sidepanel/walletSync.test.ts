import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { SettlementFlow, ShopeeSettlementSchema } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import type { ShopeeSettlement } from "../../../gen/san_warehouse_extension/shopee/v1/shopee_settlement_pb";
import {
  ShopeeWalletFlow,
  ShopeeWalletSyncOutcome,
  ShopeeWalletSyncResultSchema,
  ShopeeWalletSyncState,
  ShopeeWalletSyncStateResponseSchema,
} from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import {
  canSendRow,
  syncBatchesOf,
  syncMarksOf,
  syncNoteOf,
  syncOutcomeOf,
  syncStateRowsOf,
  syncTransactionOf,
  syncableRowsOf,
  walletSyncLimits,
} from "./walletSync";
import type { SyncMark } from "./walletSync";

// The Penyelesaian tab's sync rules (the-extension-syncs-shopee-wallet-transactions). Made-up ids and amounts only.

const row = (id: string, over: Partial<ShopeeSettlement> = {}): ShopeeSettlement =>
  create(ShopeeSettlementSchema, {
    transactionId: id,
    transactionType: 101,
    label: `Transaksi ${id}`,
    flow: SettlementFlow.IN,
    amount: 125_500,
    createdAt: 1_796_000_000n,
    status: 3,
    ...over,
  });

const stateAnswer = (items: [string, ShopeeWalletSyncState][]) =>
  create(ShopeeWalletSyncStateResponseSchema, { items: items.map(([transactionId, state]) => ({ transactionId, state })) });

const result = (transactionId: string, outcome: ShopeeWalletSyncOutcome, message = "") =>
  create(ShopeeWalletSyncResultSchema, { transactionId, outcome, message });

describe("syncMarksOf — what the state reads mark each row", () => {
  it("names each state by its own mark, across every page's answer", () => {
    expect(
      syncMarksOf([
        stateAnswer([
          ["t1", ShopeeWalletSyncState.SYNCED],
          ["t2", ShopeeWalletSyncState.BEFORE_FILE_LINE],
          ["t3", ShopeeWalletSyncState.NOT_MAPPED],
        ]),
        undefined,
        stateAnswer([
          ["t4", ShopeeWalletSyncState.SKIPPED],
          ["t5", ShopeeWalletSyncState.SYNCABLE],
        ]),
      ]),
    ).toEqual({ t1: "synced", t2: "before_file_line", t3: "not_mapped", t4: "skipped", t5: "syncable" });
  });

  it("marks nothing for a state it does not know", () => {
    expect(syncMarksOf([stateAnswer([["t1", ShopeeWalletSyncState.UNSPECIFIED], ["t2", 99 as ShopeeWalletSyncState]])])).toEqual({});
    expect(syncMarksOf([])).toEqual({});
  });
});

describe("syncBatchesOf — at most 200 transactions a call", () => {
  it("is the request's own cap", () => {
    expect(walletSyncLimits.batch).toBe(200);
  });

  it("splits 201 into 200 and 1, in order, and keeps 200 whole", () => {
    const ids = Array.from({ length: 201 }, (_, i) => i);
    const batches = syncBatchesOf(ids);

    expect(batches.map((b) => b.length)).toEqual([200, 1]);
    expect(batches.flat()).toEqual(ids);
    expect(syncBatchesOf(ids.slice(0, 200)).map((b) => b.length)).toEqual([200]);
    expect(syncBatchesOf([])).toEqual([]);
    expect(syncBatchesOf([1, 2, 3], 2)).toEqual([[1, 2], [3]]);
  });
});

describe("canSendRow — what the sync's request needs of a row", () => {
  it("needs an id, a time, a direction and an amount", () => {
    expect(canSendRow(row("t1"))).toBe(true);
    expect(canSendRow(row("t1", { amount: 0 }))).toBe(true);
    expect(canSendRow(row(" "))).toBe(false);
    expect(canSendRow(row("t1", { createdAt: 0n }))).toBe(false);
    expect(canSendRow(row("t1", { flow: SettlementFlow.UNSPECIFIED }))).toBe(false);
    expect(canSendRow(row("t1", { amount: undefined }))).toBe(false);
  });
});

describe("syncStateRowsOf — what the state read asks for one page of rows", () => {
  it("asks each id once, in order, with its type, status, direction and time", () => {
    expect(
      syncStateRowsOf([
        row("t1"),
        row("t2", { transactionType: 4000, flow: SettlementFlow.OUT, status: undefined, createdAt: 1_796_000_100n }),
        row("t1"),
      ]),
    ).toEqual([
      { transactionId: "t1", transactionType: 101, status: 3, flow: ShopeeWalletFlow.IN, createdAt: 1_796_000_000n },
      { transactionId: "t2", transactionType: 4000, status: 0, flow: ShopeeWalletFlow.OUT, createdAt: 1_796_000_100n },
    ]);
  });

  it("leaves out a row with no id or no time — and asks with no direction when Shopee gave none", () => {
    expect(syncStateRowsOf([row(""), row("t2", { createdAt: 0n })])).toEqual([]);
    expect(syncStateRowsOf([row("t3", { flow: SettlementFlow.UNSPECIFIED })])[0]).toMatchObject({ flow: ShopeeWalletFlow.UNSPECIFIED });
  });
});

describe("syncTransactionOf — one row as the sync sends it", () => {
  it("carries Shopee's id, type, status, direction, plain amount, time and order number — the row's title, its note readable", () => {
    expect(
      syncTransactionOf(row("t1", { flow: SettlementFlow.OUT, amount: 250_000, orderSn: "261201SWXW0001", description: "{\"x\":1}" })),
    ).toEqual({
      transactionId: "t1",
      transactionType: 101,
      status: 3,
      flow: ShopeeWalletFlow.OUT,
      amount: 250_000,
      createdAt: 1_796_000_000n,
      orderSn: "261201SWXW0001",
      description: "",
      title: "Transaksi t1",
    });
    expect(syncTransactionOf(row("t2", { status: undefined }))).toMatchObject({ status: 0, orderSn: "", description: "" });
  });
});

// a-synced-row-reads-as-the-panel-shows-it: the title is the row's label, the description its note as the panel shows
// it (settlementNoteOf) — never Shopee's raw comment.
describe("syncTransactionOf — the row in the panel's words", () => {
  const SAMPLE = "Adjustment for Affiliate Free Sample Shipping Fee";

  it("a JSON note → its labelled fields, `Label: value` joined ' · ' — never the raw JSON", () => {
    const sent = syncTransactionOf(row("j1", { label: SAMPLE, description: '{"free_sample_order_id":"1700000000000000001","x":1}' }));

    expect(sent).toMatchObject({ title: SAMPLE, description: "Free Sample Order ID: 1700000000000000001" });
    expect(sent.description).not.toContain("{");
    expect(
      syncTransactionOf(row("j2", { description: '{"tracking_number":"SPXID000000000011","ppp_project_id":"900011"}' })).description,
    ).toBe("PPP Project ID: 900011 · No. Resi: SPXID000000000011");
  });

  it("keeps the order-number field the panel's own line drops for repeating the row's order", () => {
    const sent = syncTransactionOf(
      row("j3", { orderSn: "261201SWXW0010", description: '{"order_sn":"261201SWXW0010","tracking_number":"SPXID000000000010"}' }),
    );

    expect(sent.description).toBe("No. Pesanan: 261201SWXW0010 · No. Resi: SPXID000000000010");
  });

  it("a plain note → its text, trimmed; one that only repeats the title → none", () => {
    expect(syncTransactionOf(row("p1", { label: "Penarikan Dana", description: " Catatan contoh dari Shopee " }))).toMatchObject({
      title: "Penarikan Dana",
      description: "Catatan contoh dari Shopee",
    });
    expect(syncTransactionOf(row("p2", { label: SAMPLE, description: ` ${SAMPLE.toUpperCase()} ` })).description).toBe("");
  });

  it("an empty note → none — and a note that is JSON but no labelled field, a list or broken JSON → none, never raw", () => {
    expect(syncTransactionOf(row("e1", { description: undefined })).description).toBe("");
    expect(syncTransactionOf(row("e2", { description: "   " })).description).toBe("");
    expect(syncTransactionOf(row("e3", { description: '{"secret":"1"}' })).description).toBe("");
    expect(syncTransactionOf(row("e4", { description: "[1,2]" })).description).toBe("");
    expect(syncTransactionOf(row("e5", { description: '{"free_sample_order_id":' })).description).toBe("");
  });

  it("a title only — the ads top-up's words are its title, its comment empty", () => {
    expect(syncTransactionOf(row("t1", { transactionType: 503, label: "  Isi Ulang Saldo Iklan/Koin Penjual  " }))).toMatchObject({
      title: "Isi Ulang Saldo Iklan/Koin Penjual",
      description: "",
    });
  });

  it("cuts a title past the request's 500 characters, so one long label never refuses the whole call", () => {
    expect(syncTransactionOf(row("l1", { label: "Judul ".repeat(100) })).title).toBe("Judul ".repeat(100).trim().slice(0, 500));
    expect(syncNoteOf({ label: "x", description: '{"repayment_id":"77"}' })).toBe("No. Pembayaran: 77");
  });
});

describe("syncableRowsOf — only a syncable row may be ticked", () => {
  const marks: Record<string, SyncMark> = {
    a: "syncable",
    b: "synced",
    c: "before_file_line",
    d: "not_mapped",
    e: "skipped",
    f: "syncable",
    g: "syncable",
  };

  it("offers the syncable rows, each once, in order — never another mark, nor a row whose mark has not come", () => {
    const rows = ["a", "b", "c", "d", "e", "f", "x", "a"].map((id) => row(id));

    expect(syncableRowsOf(rows, marks).map((r) => r.transactionId)).toEqual(["a", "f"]);
  });

  it("never offers a syncable row the panel cannot send", () => {
    expect(syncableRowsOf([row("g", { amount: undefined }), row("f", { flow: SettlementFlow.UNSPECIFIED })], marks)).toEqual([]);
  });
});

describe("syncOutcomeOf — what a sync answered, per row", () => {
  it("splits posted, already there and not recorded — each with why and the server's words", () => {
    const rows = ["p", "a", "b", "n", "s", "o", "f", "m"].map((id) => row(id));
    const outcome = syncOutcomeOf(rows, [
      result("p", ShopeeWalletSyncOutcome.POSTED),
      result("a", ShopeeWalletSyncOutcome.ALREADY_THERE),
      result("b", ShopeeWalletSyncOutcome.BEFORE_FILE_LINE),
      result("n", ShopeeWalletSyncOutcome.NOT_MAPPED),
      result("s", ShopeeWalletSyncOutcome.SKIPPED),
      result("o", ShopeeWalletSyncOutcome.REFUSED_OTHER_SHOP, "  the order is Toko Lain's  "),
      result("f", ShopeeWalletSyncOutcome.FAILED, "a fraction of a rupiah"),
    ]);

    expect(outcome.posted.map((r) => r.transactionId)).toEqual(["p"]);
    expect(outcome.already.map((r) => r.transactionId)).toEqual(["a"]);
    expect(outcome.refused.map(({ row: r, why, message }) => [r.transactionId, why, message])).toEqual([
      ["b", "before_file_line", ""],
      ["n", "not_mapped", ""],
      ["s", "skipped", ""],
      ["o", "other_shop", "the order is Toko Lain's"],
      ["f", "failed", "a fraction of a rupiah"],
      ["m", "unknown", ""],
    ]);
  });

  it("matches by id, not by position, and reads an unknown outcome as not recorded", () => {
    const outcome = syncOutcomeOf(
      [row("x"), row("y")],
      [result("y", ShopeeWalletSyncOutcome.POSTED), result("x", ShopeeWalletSyncOutcome.UNSPECIFIED)],
    );

    expect(outcome.posted.map((r) => r.transactionId)).toEqual(["y"]);
    expect(outcome.refused.map((r) => [r.row.transactionId, r.why])).toEqual([["x", "unknown"]]);
  });
});
