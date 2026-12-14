import { isReversed, type OrderSettlement } from "./model";

// WHICH TAB AN ORDER SITS IN — the settlement list's tab row (the-settlement-list-prototype-is-accepted, backlog #212).
//
// The rule as the STORIES filter with it. The live page never calls this: the server picks each tab's rows, and the
// count, the page and the sums all read the tab — it mirrors this rule in `tabClause`
// (backend/services/settlement_service/settlement_v1/settlement_list.go). Every order is in *Semua*; besides it, each
// order is in AT MOST ONE other tab, checked in this order:
//
//   Tanpa harga jual     no recorded sale (`initialTotal === 0`) — and nowhere else: its balance is payout with nothing
//                        to measure against, so it is never a minus or a plus (the-settlement-list-sorts-by-its-headings)
//   Belum cair           a recorded sale with no PAYOUT — no live `fund` entry, i.e. none that is not itself a reversal
//                        and not reversed (a payout reversed in full is no payout). Any other entry, an ads fee, is not
//                        a payout
//   Penyesuaian minus    a payout, and `lastBalance < 0`
//   Penyesuaian plus     a payout, and `lastBalance > 0`
//   (none)               an exact match, `lastBalance === 0` — in *Semua* only (the server reads 0 within the money
//                        tolerance, san_money.ZeroBelow)
//
// ⚠ `paidOut` reads the order's ENTRIES, which only a story's rows carry — a live list row arrives without them
// (adapt.ts).

/** The tab row's tabs, in their order. `all` is the default. */
export const SETTLEMENT_TABS = ["all", "awaiting", "minus", "plus", "unrecorded"] as const;
export type SettlementTab = (typeof SETTLEMENT_TABS)[number];

/** The one tab besides *Semua* an order sits in — `null` for an exact match, which is in *Semua* only. */
export function settlementTabOf(order: OrderSettlement): Exclude<SettlementTab, "all"> | null {
  if (order.initialTotal === 0) return "unrecorded";
  const paidOut = order.entries.some(
    (e) => e.settlementType === "fund" && e.reversesId === undefined && !isReversed(order, e),
  );
  if (!paidOut) return "awaiting";
  if (order.lastBalance < 0) return "minus";
  if (order.lastBalance > 0) return "plus";
  return null;
}

/** Whether a tab shows the order. */
export function inSettlementTab(order: OrderSettlement, tab: SettlementTab): boolean {
  return tab === "all" || settlementTabOf(order) === tab;
}
