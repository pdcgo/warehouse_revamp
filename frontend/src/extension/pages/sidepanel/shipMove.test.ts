import { create } from "@bufbuild/protobuf";
import { describe, expect, it } from "vitest";

import { OrderStatus, OrderStatusChangeResultSchema } from "../../../gen/warehouse/selling/v1/order_pb";
import type { OrderStatusChangeResult } from "../../../gen/warehouse/selling/v1/order_pb";
import type { SystemMark } from "./marks";
import {
  SHOPEE_COMPLETED_WORDS,
  SHOPEE_SHIPPED_WORDS,
  runSyncMoves,
  shipPickOf,
  shopeeHasCompleted,
  shopeeHasShipped,
  syncMovesOf,
  targetOf,
} from "./shipMove";
import type { MoveCall, ShipPick, SyncTarget } from "./shipMove";

// The panel's one Sinkronkan status rule (the-panel-sets-dikirim-when-shopee-has-shipped, its 🔄 *One Sinkronkan status
// for Dikirim AND Selesai*). Made-up ids and numbers only.

const ours = (status: OrderStatus, count = 1): SystemMark => ({ order: { id: 4101n, status, count } });
const handedOver = ours(OrderStatus.SHIPPING);
const { SHIPPED, COMPLETED } = OrderStatus;

describe("Shopee's words — shipped and completed", () => {
  it("shipped is each of the Dikirim tab's two words; completed is the Selesai tab's one", () => {
    expect(SHOPEE_SHIPPED_WORDS).toEqual(["Sudah Kirim", "Telah Dikirim"]);
    expect(SHOPEE_COMPLETED_WORDS).toEqual(["Selesai"]);
    expect(shopeeHasShipped("Sudah Kirim")).toBe(true);
    expect(shopeeHasShipped("Telah Dikirim")).toBe(true);
    expect(shopeeHasCompleted("Selesai")).toBe(true);
  });

  it("reads the words trimmed", () => {
    expect(shopeeHasShipped("  Sudah Kirim ")).toBe(true);
    expect(shopeeHasShipped("\tTelah Dikirim\n")).toBe(true);
    expect(shopeeHasCompleted(" Selesai\n")).toBe(true);
  });

  it("is false for every other word — the other tabs', a near miss, a word not seen yet, none", () => {
    for (const words of ["Perlu Dikirim", "Belum Bayar", "Selesai", "Dibatalkan", "Sudah", "Kirim", "sudah kirim", "Sudah Kirim!", "Dikirim", ""]) {
      expect(shopeeHasShipped(words)).toBe(false);
    }
    for (const words of ["selesai", "SELESAI", "Pesanan Selesai", "Selesai!", "Sudah Kirim", "Telah Dikirim", "Pengembalian", "Dibatalkan", ""]) {
      expect(shopeeHasCompleted(words)).toBe(false);
    }
    expect(shopeeHasShipped(undefined)).toBe(false);
    expect(shopeeHasCompleted(undefined)).toBe(false);
  });
});

describe("syncMovesOf — every row of the 🔄 line", () => {
  it("shipped + ours Sudah diserahkan → Dikirim", () => {
    expect(syncMovesOf("Sudah Kirim", handedOver)).toEqual([SHIPPED]);
    expect(syncMovesOf("Telah Dikirim", handedOver)).toEqual([SHIPPED]);
  });

  it("Selesai + ours Dikirim → Selesai", () => {
    expect(syncMovesOf("Selesai", ours(OrderStatus.SHIPPED))).toEqual([COMPLETED]);
  });

  it("Selesai + ours Sudah diserahkan → Dikirim, then Selesai — two moves, in that order", () => {
    expect(syncMovesOf("Selesai", handedOver)).toEqual([SHIPPED, COMPLETED]);
  });

  it("ours in Masalah → nothing, whatever Shopee says", () => {
    for (const words of ["Selesai", "Sudah Kirim", "Telah Dikirim"]) {
      expect(syncMovesOf(words, ours(OrderStatus.PROBLEM))).toEqual([]);
    }
  });

  it("ours already AT the target → nothing", () => {
    expect(syncMovesOf("Sudah Kirim", ours(OrderStatus.SHIPPED))).toEqual([]);
    expect(syncMovesOf("Telah Dikirim", ours(OrderStatus.SHIPPED))).toEqual([]);
    expect(syncMovesOf("Selesai", ours(OrderStatus.COMPLETED))).toEqual([]);
  });

  it("ours PAST the target, or off the path → nothing", () => {
    for (const status of [OrderStatus.COMPLETED, OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED, OrderStatus.LOST, OrderStatus.CANCEL]) {
      expect(syncMovesOf("Sudah Kirim", ours(status))).toEqual([]);
      if (status !== OrderStatus.COMPLETED) expect(syncMovesOf("Selesai", ours(status))).toEqual([]);
    }
  });

  it("ours BEFORE the handover → nothing (the warehouse's moves are not the panel's)", () => {
    for (const status of [OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PACKED]) {
      expect(syncMovesOf("Sudah Kirim", ours(status))).toEqual([]);
      expect(syncMovesOf("Selesai", ours(status))).toEqual([]);
    }
  });

  it("several orders on the number → nothing — which one moves is unclear", () => {
    expect(syncMovesOf("Sudah Kirim", ours(OrderStatus.SHIPPING, 2))).toEqual([]);
    expect(syncMovesOf("Selesai", ours(OrderStatus.SHIPPED, 2))).toEqual([]);
    expect(syncMovesOf("Selesai", ours(OrderStatus.SHIPPING, 3))).toEqual([]);
  });

  it("a draft or no mark → nothing — no order to move", () => {
    expect(syncMovesOf("Sudah Kirim", { draft: { id: 5101n, receipt: { documentId: "", filename: "", mimeType: "" } } })).toEqual([]);
    expect(syncMovesOf("Selesai", { draft: { id: 5101n, receipt: { documentId: "", filename: "", mimeType: "" } } })).toEqual([]);
    expect(syncMovesOf("Sudah Kirim", undefined)).toEqual([]);
    expect(syncMovesOf("Selesai", undefined)).toEqual([]);
  });

  it("a word that says neither — another tab's or one not seen yet — → nothing (never a wrong move)", () => {
    for (const words of ["Perlu Dikirim", "Dalam Pengiriman", "Pengembalian", "selesai", "", undefined]) {
      expect(syncMovesOf(words, handedOver)).toEqual([]);
      expect(syncMovesOf(words, ours(OrderStatus.SHIPPED))).toEqual([]);
    }
  });
});

describe("shipPickOf / targetOf — a row's pick and its target", () => {
  it("carries Shopee's number, our id and status, its moves; the target is the last move", () => {
    const two = shipPickOf("251208SWXT001", "Selesai", handedOver);
    expect(two).toEqual({ orderSn: "251208SWXT001", orderId: 4101n, from: OrderStatus.SHIPPING, moves: [SHIPPED, COMPLETED] });
    expect(targetOf(two!)).toBe(COMPLETED);
    expect(targetOf(shipPickOf("251208SWXT002", "Sudah Kirim", handedOver)!)).toBe(SHIPPED);
  });

  it("is none where the rule offers nothing, or the order has no number", () => {
    expect(shipPickOf("251208SWXT003", "Selesai", ours(OrderStatus.PROBLEM))).toBeUndefined();
    expect(shipPickOf("", "Sudah Kirim", handedOver)).toBeUndefined();
  });
});

// ── The moves ──────────────────────────────────────────────────────────────────────────────────────────────────────

const pick = (n: number, from: OrderStatus, moves: SyncTarget[]): ShipPick => ({ orderSn: `251208SWXM00${n}`, orderId: BigInt(4200 + n), from, moves });
const toDikirim = pick(1, OrderStatus.SHIPPING, [SHIPPED]);
const toSelesai = pick(2, OrderStatus.SHIPPED, [COMPLETED]);
const twoMoves = pick(3, OrderStatus.SHIPPING, [SHIPPED, COMPLETED]);

/** A fake OrderStatusChange: records each call; moves every order but those `refuse` names (by id, per target), or
 *  throws for a target in `fail`. */
function fakeServer({ refuse = {}, fail = [] }: { refuse?: Record<string, { to: SyncTarget; reason: string }>; fail?: SyncTarget[] } = {}) {
  const calls: { to: SyncTarget; orderIds: bigint[] }[] = [];
  const move: MoveCall = async (to, orderIds) => {
    calls.push({ to, orderIds });
    if (fail.includes(to)) throw new Error(`down for ${to}`);

    return orderIds.map((orderId): OrderStatusChangeResult => {
      const no = refuse[orderId.toString()];
      return no !== undefined && no.to === to
        ? create(OrderStatusChangeResultSchema, { orderId, moved: false, refusedReason: no.reason })
        : create(OrderStatusChangeResultSchema, { orderId, moved: true, status: to });
    });
  };

  return { calls, move };
}

const words = (err: unknown) => (err instanceof Error ? err.message : "?");

describe("runSyncMoves — one call per target, Dikirim first, the second only where the first moved", () => {
  it("a mixed pick: Dikirim for the Dikirim and two-move orders, then Selesai for the Selesai and two-move ones", async () => {
    const server = fakeServer();

    const answer = await runSyncMoves([toDikirim, toSelesai, twoMoves], server.move, words);

    expect(server.calls).toEqual([
      { to: SHIPPED, orderIds: [4201n, 4203n] },
      { to: COMPLETED, orderIds: [4202n, 4203n] },
    ]);
    expect(answer).toEqual({
      outcome: {
        moved: [
          { pick: toDikirim, to: SHIPPED },
          { pick: toSelesai, to: COMPLETED },
          { pick: twoMoves, to: COMPLETED },
        ],
        refused: [],
      },
    });
  });

  it("a target nobody takes makes no call", async () => {
    const onlyDikirim = fakeServer();
    await runSyncMoves([toDikirim], onlyDikirim.move, words);
    expect(onlyDikirim.calls).toEqual([{ to: SHIPPED, orderIds: [4201n] }]);

    const onlySelesai = fakeServer();
    await runSyncMoves([toSelesai], onlySelesai.move, words);
    expect(onlySelesai.calls).toEqual([{ to: COMPLETED, orderIds: [4202n] }]);
  });

  it("a REFUSED Dikirim never goes on to Selesai — the order stays out of the second call", async () => {
    const server = fakeServer({ refuse: { "4203": { to: SHIPPED, reason: "not handed over yet" } } });

    const answer = await runSyncMoves([toSelesai, twoMoves], server.move, words);

    expect(server.calls).toEqual([
      { to: SHIPPED, orderIds: [4203n] },
      { to: COMPLETED, orderIds: [4202n] },
    ]);
    expect(answer).toEqual({
      outcome: {
        moved: [{ pick: toSelesai, to: COMPLETED }],
        refused: [{ pick: twoMoves, to: SHIPPED, reason: "not handed over yet" }],
      },
    });
  });

  it("a refused Selesai after a moved Dikirim: the order moved to Dikirim AND its Selesai is refused", async () => {
    const server = fakeServer({ refuse: { "4203": { to: COMPLETED, reason: "a return is open" } } });

    const answer = await runSyncMoves([twoMoves], server.move, words);

    expect(server.calls.map((c) => c.to)).toEqual([SHIPPED, COMPLETED]);
    expect(answer).toEqual({
      outcome: { moved: [{ pick: twoMoves, to: SHIPPED }], refused: [{ pick: twoMoves, to: COMPLETED, reason: "a return is open" }] },
    });
  });

  it("a FAILED first call: its orders refused with the failure's words, no two-move order goes on, the Selesai call still runs", async () => {
    const server = fakeServer({ fail: [SHIPPED] });

    const answer = await runSyncMoves([toDikirim, toSelesai, twoMoves], server.move, words);

    expect(server.calls).toEqual([
      { to: SHIPPED, orderIds: [4201n, 4203n] },
      { to: COMPLETED, orderIds: [4202n] },
    ]);
    expect(answer).toEqual({
      outcome: {
        moved: [{ pick: toSelesai, to: COMPLETED }],
        refused: [
          { pick: toDikirim, to: SHIPPED, reason: `down for ${SHIPPED}` },
          { pick: twoMoves, to: SHIPPED, reason: `down for ${SHIPPED}` },
        ],
      },
    });
  });

  it("no call answered at all → failed, with the words — nothing said moved", async () => {
    const server = fakeServer({ fail: [SHIPPED, COMPLETED] });

    expect(await runSyncMoves([toDikirim, toSelesai], server.move, words)).toEqual({ failed: `down for ${COMPLETED}` });
    expect(await runSyncMoves([twoMoves], fakeServer({ fail: [SHIPPED] }).move, words)).toEqual({ failed: `down for ${SHIPPED}` });
  });

  it("a pick the answer does not mention is refused with no reason — never said moved, never sent on", async () => {
    const calls: SyncTarget[] = [];
    const silent: MoveCall = async (to) => {
      calls.push(to);
      return [];
    };

    expect(await runSyncMoves([twoMoves], silent, words)).toEqual({
      outcome: { moved: [], refused: [{ pick: twoMoves, to: SHIPPED, reason: "" }] },
    });
    expect(calls).toEqual([SHIPPED]);
  });
});
