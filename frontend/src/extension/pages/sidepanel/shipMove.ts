import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import type { OrderStatusChangeResult } from "../../../gen/warehouse/selling/v1/order_pb";
import { TIKTOK_STATUS_WORDS } from "../../tiktok/orders";
import type { SystemMark } from "./marks";

// WHEN THE SIDE PANEL OFFERS SINKRONKAN STATUS, AND WHAT IT MOVES (the-panel-sets-dikirim-when-shopee-has-shipped,
// docs/technical/frontend/san_warehouse_extension_decision.md — #274's Jadikan Dikirim, then its 🔄 *One Sinkronkan
// status for Dikirim AND Selesai*, owner A) — ONE rule, shared by the order list's checkboxes and the order card's
// button, pure so it is unit-tested in Node (shipMove.test.ts):
//   Shopee has shipped    Shopee's own words for the order are "Sudah Kirim" or "Telah Dikirim" — what the cards of
//                         Seller Centre's Dikirim tab (order_list_tab 400) carried on the owner's shop, 2026-12-05
//                         (`status_info.status` — words only, no code beside them).
//   Shopee has completed  the words are "Selesai" — what every card of the Selesai tab (order_list_tab 500) carried on
//                         the owner's shop, 2026-12-08 (19 of 19). get_one_order's `status_info_v2.status` carries the
//                         same words for the order card. Any other word — one not seen yet included — offers nothing:
//                         never a wrong move.
//   our system            the order's mark (marks.ts) is ONE order (count 1): two orders on the number — which one
//                         moves is unclear, so nothing is offered; a draft or no mark — there is no order to move.
// The moves (customer-service-sets-shipped-and-problem-by-hand — customer service's own, by hand):
//   shipped   + ours Sudah diserahkan (SHIPPING)  → Dikirim (SHIPPED)
//   "Selesai" + ours Dikirim (SHIPPED)            → Selesai (COMPLETED)
//   "Selesai" + ours Sudah diserahkan             → Dikirim, then Selesai — the second only where the first moved
//   anything else — ours in Masalah (PROBLEM), already at or past the target, or before the handover → nothing.
// PER MARKETPLACE (the-panel-also-reads-tiktok-shop, step 4 — #310): the moves above are the SAME for every marketplace;
// only the words that say "shipped" and "completed" are the marketplace's own (`PLATFORM_WORDS`, one row each):
//   Shopee       its card words, as above.
//   TikTok Shop  the panel's words for TikTok's `main_order_status` (tiktok/orders.ts `TIKTOK_STATUS_WORDS` — the name of
//                the Seller Center list tab the status sits in, read 2026-12-10): 102 `MAIN_ORDER_SHIPPED` → "Dikirim"
//                is shipped, 103 `MAIN_ORDER_COMPLETED` → "Selesai" is completed; every other code (to ship, unpaid,
//                pending, cancelled — or one not in the table, which carries no words) offers nothing.
// One marketplace's words never count for another's: a TikTok "Dikirim" is not one of Shopee's shipped words.

/** Shopee's words for an order it has shipped — the Dikirim tab's, as read on the owner's shop (see above). */
export const SHOPEE_SHIPPED_WORDS: readonly string[] = ["Sudah Kirim", "Telah Dikirim"];

/** Shopee's words for an order it has completed — the Selesai tab's, as read on the owner's shop (see above). */
export const SHOPEE_COMPLETED_WORDS: readonly string[] = ["Selesai"];

/** TikTok Shop's words for an order it has shipped — the panel's words for `main_order_status` 102 (see above). */
export const TIKTOK_SHIPPED_WORDS: readonly string[] = [TIKTOK_STATUS_WORDS[102]!];

/** TikTok Shop's words for an order it has completed — the panel's words for `main_order_status` 103 (see above). */
export const TIKTOK_COMPLETED_WORDS: readonly string[] = [TIKTOK_STATUS_WORDS[103]!];

/** A marketplace whose orders Sinkronkan status follows. */
export type SyncMarketplace = Marketplace.SHOPEE | Marketplace.TIKTOK;

/** Each marketplace's words for shipped and for completed — the ONE table the rule reads. */
const PLATFORM_WORDS: Readonly<Record<SyncMarketplace, { shipped: readonly string[]; completed: readonly string[] }>> = {
  [Marketplace.SHOPEE]: { shipped: SHOPEE_SHIPPED_WORDS, completed: SHOPEE_COMPLETED_WORDS },
  [Marketplace.TIKTOK]: { shipped: TIKTOK_SHIPPED_WORDS, completed: TIKTOK_COMPLETED_WORDS },
};

/** Whether a marketplace's words for an order say it has shipped: trimmed, one of ITS shipped words exactly. */
export function platformHasShipped(words: string | undefined, marketplace: SyncMarketplace): boolean {
  return words !== undefined && PLATFORM_WORDS[marketplace].shipped.includes(words.trim());
}

/** Whether a marketplace's words for an order say it is completed: trimmed, one of ITS completed words exactly. */
export function platformHasCompleted(words: string | undefined, marketplace: SyncMarketplace): boolean {
  return words !== undefined && PLATFORM_WORDS[marketplace].completed.includes(words.trim());
}

/** Whether Shopee's words for an order say it has shipped: trimmed, one of `SHOPEE_SHIPPED_WORDS` exactly. */
export function shopeeHasShipped(words: string | undefined): boolean {
  return platformHasShipped(words, Marketplace.SHOPEE);
}

/** Whether Shopee's words for an order say it is completed: trimmed, one of `SHOPEE_COMPLETED_WORDS` exactly. */
export function shopeeHasCompleted(words: string | undefined): boolean {
  return platformHasCompleted(words, Marketplace.SHOPEE);
}

/** A status Sinkronkan status moves our order to. */
export type SyncTarget = OrderStatus.SHIPPED | OrderStatus.COMPLETED;

/** The moves, in order, the panel offers for ONE order: the marketplace's words for it (Shopee's when no marketplace is
 *  named), and its mark in our system. Empty = nothing offered; the last move is the order's TARGET (what its row and
 *  its button say). */
export function syncMovesOf(
  platformWords: string | undefined,
  mark: SystemMark | undefined,
  marketplace: SyncMarketplace = Marketplace.SHOPEE,
): SyncTarget[] {
  if (mark === undefined || !("order" in mark) || mark.order.count !== 1) {
    return [];
  }

  const ours = mark.order.status;

  if (platformHasShipped(platformWords, marketplace)) {
    return ours === OrderStatus.SHIPPING ? [OrderStatus.SHIPPED] : [];
  }

  if (platformHasCompleted(platformWords, marketplace)) {
    if (ours === OrderStatus.SHIPPING) {
      return [OrderStatus.SHIPPED, OrderStatus.COMPLETED];
    }

    if (ours === OrderStatus.SHIPPED) {
      return [OrderStatus.COMPLETED];
    }
  }

  return [];
}

/** One order a Sinkronkan status takes: the marketplace's order number, OUR order's id and status (the mark's), and its
 *  moves (never empty — the last is its target). */
export interface ShipPick {
  orderSn: string;
  orderId: bigint;
  from: OrderStatus;
  moves: SyncTarget[];
}

/** The pick for one order, when the rule offers it anything — on the marketplace's words (Shopee's by default). */
export function shipPickOf(
  orderSn: string,
  platformWords: string | undefined,
  mark: SystemMark | undefined,
  marketplace: SyncMarketplace = Marketplace.SHOPEE,
): ShipPick | undefined {
  const moves = syncMovesOf(platformWords, mark, marketplace);

  if (orderSn === "" || moves.length === 0 || mark === undefined || !("order" in mark)) {
    return undefined;
  }

  return { orderSn, orderId: mark.order.id, from: mark.order.status, moves };
}

/** Where a pick ends when every move goes: its last move. */
export function targetOf(pick: ShipPick): SyncTarget {
  return pick.moves[pick.moves.length - 1]!;
}

/** What one Sinkronkan status did: each order that moved at least once, with the status it reached; and each move
 *  that did not happen, with its target and why — the server's reason, or the failed call's words. In pick order. */
export interface ShipOutcome {
  moved: { pick: ShipPick; to: SyncTarget }[];
  refused: { pick: ShipPick; to: SyncTarget; reason: string }[];
}

/** The answer: the outcome — or, when no call got an answer at all, why. */
export type ShipAnswerOf = { outcome: ShipOutcome } | { failed: string };

/** One OrderStatusChange for the panel's team: these orders to `to`, the per-order results. */
export type MoveCall = (to: SyncTarget, orderIds: bigint[]) => Promise<readonly OrderStatusChangeResult[]>;

/** Every target, in the order the moves run: Dikirim before Selesai. */
const STEPS: readonly SyncTarget[] = [OrderStatus.SHIPPED, OrderStatus.COMPLETED];

/**
 * THE MOVES, ONE CALL PER TARGET (OrderStatusChange takes one `to`): first every pick whose first move is Dikirim, then
 * every pick whose next move is Selesai — those starting there, and the two-move ones whose Dikirim MOVED in the first
 * answer (a refused or failed Dikirim never goes on to Selesai). A target nobody takes makes no call.
 *
 * Each result is matched to its pick by our order id; a pick the answer does not mention is refused with no reason —
 * the panel never says an order moved unless the server said so. A CALL that fails refuses its picks with the
 * failure's words (`wordsOf`), and the other call still runs; when no call got an answer at all, the answer is
 * `{ failed }` — nothing moved.
 */
export async function runSyncMoves(picks: readonly ShipPick[], move: MoveCall, wordsOf: (err: unknown) => string): Promise<ShipAnswerOf> {
  const reached = new Map<ShipPick, SyncTarget>();
  const refused = new Map<ShipPick, { to: SyncTarget; reason: string }>();
  let answered = false;
  let failure: string | undefined;

  for (const to of STEPS) {
    const going = picks.filter((pick) => {
      const at = pick.moves.indexOf(to);

      return at >= 0 && (at === 0 || reached.get(pick) === pick.moves[at - 1]);
    });

    if (going.length === 0) {
      continue;
    }

    let results: readonly OrderStatusChangeResult[];
    try {
      results = await move(to, going.map((pick) => pick.orderId));
    } catch (err) {
      failure = wordsOf(err);
      for (const pick of going) {
        refused.set(pick, { to, reason: failure });
      }
      continue;
    }

    answered = true;
    for (const pick of going) {
      const result = results.find((r) => r.orderId === pick.orderId);

      if (result?.moved) {
        reached.set(pick, to);
      } else {
        refused.set(pick, { to, reason: result?.refusedReason ?? "" });
      }
    }
  }

  if (!answered && failure !== undefined) {
    return { failed: failure };
  }

  const outcome: ShipOutcome = { moved: [], refused: [] };
  for (const pick of picks) {
    const to = reached.get(pick);
    if (to !== undefined) outcome.moved.push({ pick, to });

    const no = refused.get(pick);
    if (no !== undefined) outcome.refused.push({ pick, ...no });
  }

  return { outcome };
}
