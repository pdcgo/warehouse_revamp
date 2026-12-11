import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { SettlementStatus, TiktokSettlementSchema } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import type { TiktokSettlement } from "../../../gen/san_warehouse_extension/tiktok/v1/tiktok_settlement_pb";
import {
  TiktokStatementSyncOutcome,
  TiktokStatementSyncResultSchema,
  TiktokStatementSyncState,
  TiktokStatementSyncStateResponseSchema,
} from "../../../gen/warehouse/settlement_importer/v1/settlement_importer_pb";
import {
  canSendTiktokRow,
  commissionIdsOf,
  runTiktokSync,
  tiktokSyncLimits,
  tiktokSyncMarksOf,
  tiktokSyncOutcomeOf,
  tiktokSyncStateRowsOf,
  tiktokSyncTitleOf,
  tiktokSyncTransactionOf,
  tiktokSyncableRowsOf,
} from "./tiktokSync";
import type { TiktokSyncCalls } from "./tiktokSync";

// The TikTok Penyelesaian's sync rules (the-extension-syncs-tiktok-statement-transactions). Made-up ids and amounts.

/** A settled ORDER row of 85.000, settled at 1_796_000_000. */
const order = (id: string, over: Partial<TiktokSettlement> = {}): TiktokSettlement =>
  create(TiktokSettlementSchema, {
    transactionId: id,
    referenceId: `5000${id}`,
    orderId: `5000${id}`,
    tradeType: 1,
    label: "Pesanan",
    status: SettlementStatus.SETTLED,
    amount: 85_000,
    settledAt: 1_796_000_000n,
    ...over,
  });

/** A settled ADJUSTMENT row (TikTok's logistic compensation, with its own words). */
const adjustment = (id: string, over: Partial<TiktokSettlement> = {}): TiktokSettlement =>
  order(id, { orderId: undefined, referenceId: `ADJ${id}`, tradeType: 2, label: "Penyesuaian", otherFeeType: 11, otherFeeText: "Penggantian Biaya Logistik", amount: -25_000, ...over });

const stateAnswer = (items: [string, TiktokStatementSyncState][]) =>
  create(TiktokStatementSyncStateResponseSchema, { items: items.map(([statementDetailId, state]) => ({ statementDetailId, state })) });

const result = (statementDetailId: string, outcome: TiktokStatementSyncOutcome, message = "") =>
  create(TiktokStatementSyncResultSchema, { statementDetailId, outcome, message });

describe("tiktokSyncMarksOf", () => {
  it("marks each row by its state across the pages read, and nothing for a state it does not know", () => {
    const marks = tiktokSyncMarksOf([
      stateAnswer([
        ["1", TiktokStatementSyncState.SYNCED],
        ["2", TiktokStatementSyncState.BEFORE_FILE_LINE],
        ["3", TiktokStatementSyncState.NOT_MAPPED],
      ]),
      undefined,
      stateAnswer([
        ["4", TiktokStatementSyncState.SYNCABLE],
        ["5", TiktokStatementSyncState.UNSPECIFIED],
        ["6", 99 as TiktokStatementSyncState],
      ]),
    ]);

    expect(marks).toEqual({ "1": "synced", "2": "before_file_line", "3": "not_mapped", "4": "syncable" });
  });
});

describe("tiktokSyncStateRowsOf", () => {
  it("asks for the Selesai rows only, each once, with their type, kind, status 2 and settlement time", () => {
    const rows = [
      order("11"),
      adjustment("12"),
      order("11"),
      order("13", { status: SettlementStatus.TO_SETTLE, settledAt: undefined, estimatedSettleAt: 1_796_100_000n }),
      order("14", { settledAt: undefined }),
      order("15", { settledAt: 0n }),
      order("x16"),
      order("17", { status: SettlementStatus.UNSPECIFIED }),
    ];

    expect(tiktokSyncStateRowsOf(rows)).toEqual([
      { statementDetailId: "11", tradeType: 1, otherFeeType: 0, settlementStatus: 2, settledAt: 1_796_000_000n },
      { statementDetailId: "12", tradeType: 2, otherFeeType: 11, settlementStatus: 2, settledAt: 1_796_000_000n },
    ]);
  });
});

describe("canSendTiktokRow / tiktokSyncableRowsOf", () => {
  it("offers a Selesai row marked syncable with its id, time and amount — each once", () => {
    const rows = [order("1"), order("2"), order("3"), order("1"), order("4", { amount: undefined }), order("5", { status: SettlementStatus.TO_SETTLE })];
    const marks = { "1": "syncable", "2": "synced", "4": "syncable", "5": "syncable" } as const;

    expect(tiktokSyncableRowsOf(rows, marks).map((row) => row.transactionId)).toEqual(["1"]);
    expect(canSendTiktokRow(order("1"))).toBe(true);
    expect(canSendTiktokRow(order("4", { amount: undefined }))).toBe(false);
    expect(canSendTiktokRow(order("5", { status: SettlementStatus.TO_SETTLE }))).toBe(false);
    expect(canSendTiktokRow(order("6", { settledAt: undefined }))).toBe(false);
    expect(canSendTiktokRow(order("abc"))).toBe(false);
    expect(canSendTiktokRow(order("0", { amount: 0 }))).toBe(true);
  });
});

describe("tiktokSyncTitleOf", () => {
  it("is the row's label as the panel shows it — Pesanan, or Penyesuaian · its words — cut to 500", () => {
    expect(tiktokSyncTitleOf(order("1"))).toBe("Pesanan");
    // An order row never carries adjustment words, even when TikTok gave some.
    expect(tiktokSyncTitleOf(order("1", { otherFeeText: "anything", otherFeeType: 11 }))).toBe("Pesanan");
    expect(tiktokSyncTitleOf(adjustment("2"))).toBe("Penyesuaian · Penggantian Biaya Logistik");
    // No words of its own: the page's words for its kind.
    expect(tiktokSyncTitleOf(adjustment("3", { otherFeeText: undefined, otherFeeType: 20 }))).toBe("Penyesuaian · Penyesuaian komisi platform");
    // No words at all: the badge alone; no badge either: "" (the importer names it).
    expect(tiktokSyncTitleOf(adjustment("4", { otherFeeText: undefined, otherFeeType: 5 }))).toBe("Penyesuaian");
    expect(tiktokSyncTitleOf(adjustment("5", { tradeType: 77, label: "", otherFeeText: undefined, otherFeeType: undefined }))).toBe("");
    expect([...tiktokSyncTitleOf(adjustment("6", { otherFeeText: "é".repeat(600) }))]).toHaveLength(500);
  });
});

describe("tiktokSyncTransactionOf", () => {
  it("sends every field of an order row, its commission included", () => {
    expect(tiktokSyncTransactionOf(order("1"), -8_500)).toEqual({
      statementDetailId: "1",
      tradeType: 1,
      otherFeeType: 0,
      settlementStatus: 2,
      amount: 85_000,
      settledAt: 1_796_000_000n,
      orderId: "50001",
      referenceId: "50001",
      affiliateCommission: -8_500,
      title: "Pesanan",
    });
    // A commission of 0 is sent as 0, never left out.
    expect(tiktokSyncTransactionOf(order("1"), 0)).toMatchObject({ affiliateCommission: 0 });
  });

  it("never sends a commission on an adjustment, and none it was not given on an order", () => {
    const adj = tiktokSyncTransactionOf(adjustment("2"), -1_000);
    expect(adj).toEqual({
      statementDetailId: "2",
      tradeType: 2,
      otherFeeType: 11,
      settlementStatus: 2,
      amount: -25_000,
      settledAt: 1_796_000_000n,
      orderId: "",
      referenceId: "ADJ2",
      title: "Penyesuaian · Penggantian Biaya Logistik",
    });
    expect("affiliateCommission" in adj).toBe(false);
    expect("affiliateCommission" in tiktokSyncTransactionOf(order("1"), undefined)).toBe(false);
  });
});

describe("commissionIdsOf", () => {
  it("asks for the order rows only, each once, in order", () => {
    expect(commissionIdsOf([adjustment("9"), order("2"), order("1"), order("2"), adjustment("8", { tradeType: 9 })])).toEqual(["2", "1"]);
  });
});

describe("tiktokSyncOutcomeOf", () => {
  it("splits the answer by TikTok's id into posted, already there and not recorded with why", () => {
    const rows = [order("1"), order("2"), order("3"), order("4"), order("5"), order("6"), order("7")];
    const outcome = tiktokSyncOutcomeOf(rows, [
      result("2", TiktokStatementSyncOutcome.ALREADY_THERE),
      result("1", TiktokStatementSyncOutcome.POSTED),
      result("3", TiktokStatementSyncOutcome.BEFORE_FILE_LINE),
      result("4", TiktokStatementSyncOutcome.NOT_MAPPED),
      result("5", TiktokStatementSyncOutcome.REFUSED_OTHER_SHOP, " Melati Outlet's order "),
      result("6", TiktokStatementSyncOutcome.FAILED, "a fraction"),
    ]);

    expect(outcome.posted.map((row) => row.transactionId)).toEqual(["1"]);
    expect(outcome.already.map((row) => row.transactionId)).toEqual(["2"]);
    expect(outcome.refused.map(({ row, why, message }) => [row.transactionId, why, message])).toEqual([
      ["3", "before_file_line", ""],
      ["4", "not_mapped", ""],
      ["5", "other_shop", "Melati Outlet's order"],
      ["6", "failed", "a fraction"],
      ["7", "unknown", ""],
    ]);
    expect(tiktokSyncOutcomeOf([order("8")], [result("8", 99 as TiktokStatementSyncOutcome, "new")]).refused[0]).toMatchObject({ why: "unknown", message: "new" });
  });
});

/** The two calls, recorded — details answer each id asked with its commission (−100 × its number) unless told. */
function calls(over: Partial<TiktokSyncCalls> = {}) {
  const log: { details: string[][]; syncs: { id: string; commission: number | undefined }[][] } = { details: [], syncs: [] };
  const made: TiktokSyncCalls = {
    readDetails: async (ids) => {
      log.details.push(ids);

      return ids.map((id) => ({ transactionId: id, affiliateCommission: -100 * Number(id) }));
    },
    sync: async (transactions) => {
      log.syncs.push(transactions.map((t) => ({ id: t.statementDetailId ?? "", commission: t.affiliateCommission })));

      return transactions.map((t) => result(t.statementDetailId ?? "", TiktokStatementSyncOutcome.POSTED));
    },
    ...over,
  };

  return { log, made };
}

describe("runTiktokSync", () => {
  it("reads the order rows' commissions first, ≤ 20 a call in order, then syncs every row ≤ 200 a call with them joined", async () => {
    const rows = [...Array.from({ length: 23 }, (_, i) => order(String(i + 1))), adjustment("99")];
    const { log, made } = calls();

    const run = await runTiktokSync(rows, made);

    expect(log.details).toEqual([Array.from({ length: 20 }, (_, i) => String(i + 1)), ["21", "22", "23"]]);
    expect(log.syncs).toHaveLength(1);
    expect(log.syncs[0]).toHaveLength(24);
    expect(log.syncs[0]![0]).toEqual({ id: "1", commission: -100 });
    expect(log.syncs[0]![22]).toEqual({ id: "23", commission: -2_300 });
    expect(log.syncs[0]![23]).toEqual({ id: "99", commission: undefined });
    expect(run).toEqual({ kind: "synced", results: rows.map((row) => result(row.transactionId, TiktokStatementSyncOutcome.POSTED)), unsent: [] });
  });

  it("splits the sync by the limits it is given — and reads no detail when no order row goes", async () => {
    const was = { ...tiktokSyncLimits };
    tiktokSyncLimits.batch = 2;
    tiktokSyncLimits.detail = 1;
    try {
      const { log, made } = calls();
      await runTiktokSync([order("1"), adjustment("2"), order("3")], made);
      expect(log.details).toEqual([["1"], ["3"]]);
      expect(log.syncs.map((batch) => batch.map((t) => t.id))).toEqual([["1", "2"], ["3"]]);

      const none = calls();
      await runTiktokSync([adjustment("4")], none.made);
      expect(none.log.details).toEqual([]);
      expect(none.log.syncs).toEqual([[{ id: "4", commission: undefined }]]);
    } finally {
      Object.assign(tiktokSyncLimits, was);
    }
  });

  it("sends NOTHING when a commission read fails — the later reads are not asked either", async () => {
    const was = { ...tiktokSyncLimits };
    tiktokSyncLimits.detail = 1;
    try {
      const refused = new Error("Seller Center does not give the settlement details");
      const asked: string[][] = [];
      const { log, made } = calls({
        readDetails: async (ids) => {
          asked.push(ids);
          if (asked.length === 2) {
            throw refused;
          }

          return ids.map((id) => ({ transactionId: id, affiliateCommission: 0 }));
        },
      });

      const run = await runTiktokSync([order("1"), order("2"), order("3")], made);

      expect(run).toEqual({ kind: "commission", error: refused, missing: [] });
      expect(asked).toEqual([["1"], ["2"]]);
      expect(log.syncs).toEqual([]);
    } finally {
      Object.assign(tiktokSyncLimits, was);
    }
  });

  it("sends NOTHING when the detail answers no commission for an order row", async () => {
    const rows = [order("1"), order("2"), adjustment("3")];
    const { log, made } = calls({ readDetails: async () => [{ transactionId: "1", affiliateCommission: -5 }] });

    const run = await runTiktokSync(rows, made);

    expect(run).toEqual({ kind: "commission", error: undefined, missing: [rows[1]] });
    expect(log.syncs).toEqual([]);
  });

  it("rejects when the first sync call fails; a later one failing answers what was not sent", async () => {
    const was = { ...tiktokSyncLimits };
    tiktokSyncLimits.batch = 1;
    try {
      const down = new Error("the importer did not answer");
      const first = calls({
        sync: async () => {
          throw down;
        },
      });
      await expect(runTiktokSync([adjustment("1"), adjustment("2")], first.made)).rejects.toBe(down);

      let n = 0;
      const later = calls({
        sync: async (transactions) => {
          n += 1;
          if (n === 2) {
            throw down;
          }

          return transactions.map((t) => result(t.statementDetailId ?? "", TiktokStatementSyncOutcome.POSTED));
        },
      });
      const rows = [adjustment("1"), adjustment("2"), adjustment("3")];
      const run = await runTiktokSync(rows, later.made);

      expect(run).toEqual({ kind: "synced", results: [result("1", TiktokStatementSyncOutcome.POSTED)], unsent: [rows[1], rows[2]], error: down });
      expect(n).toBe(2);
    } finally {
      Object.assign(tiktokSyncLimits, was);
    }
  });
});
