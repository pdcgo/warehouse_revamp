import type { OrderDraftByExternalRefsResponse } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderByExternalRefsResponse, OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

// WHERE EACH SHOPEE ORDER STANDS IN OUR SYSTEM — the side panel's marks
// (the-panel-marks-what-is-already-in-our-system, docs/technical/frontend/san_warehouse_extension_decision.md): for each
// Shopee order number the panel shows, the team's ORDER carrying it (its status), else the team's DRAFT carrying it,
// else nothing — not in the system yet, what is left to send.
//
// Pure, over the two existing reads' answers, so the rule is unit-tested in Node (marks.test.ts):
//   OrderService.OrderByExternalRefs         every order of the team on the numbers, any status, any shop
//   OrderDraftService.OrderDraftByExternalRefs  the team's drafts on the numbers in EVERY shop (asked with shop 0),
//                                             never a `manual` one — the server leaves those out
// ⚠ my spec, as the decision writes it: an order WINS over a draft; several orders on one number → the NEWEST by
// `created_at_unix` (a tie: the higher id, the later typed) and how many there are, for the mark's "2".

/** What one Shopee order number is in our system — absent from the map when it is in neither. */
export type SystemMark =
  | { order: { id: bigint; status: OrderStatus; count: number } }
  | { draft: { id: bigint } };

/** The marks, keyed by Shopee order number. */
export type SystemMarks = Record<string, SystemMark>;

/** Newer first: the later `created_at_unix`, then the higher id. */
function newer(a: { at: bigint; id: bigint }, b: { at: bigint; id: bigint }): boolean {
  return a.at !== b.at ? a.at > b.at : a.id > b.id;
}

/** Each asked number's mark: the newest order on it (with the count), else the newest draft, else none. */
export function marksOf(
  numbers: readonly string[],
  orders: OrderByExternalRefsResponse,
  drafts: OrderDraftByExternalRefsResponse,
): SystemMarks {
  const marks: SystemMarks = {};

  for (const number of numbers) {
    let count = 0;
    let newest: { at: bigint; id: bigint; status: OrderStatus } | undefined;

    for (const item of orders.items[number]?.items ?? []) {
      if (item.d.case !== "orderRef") continue;

      for (const order of Object.values(item.d.value.mapData)) {
        count++;
        const it = { at: order.createdAtUnix, id: order.orderId, status: order.status };
        if (newest === undefined || newer(it, newest)) newest = it;
      }
    }

    if (newest !== undefined) {
      marks[number] = { order: { id: newest.id, status: newest.status, count } };
      continue;
    }

    let draft: { at: bigint; id: bigint } | undefined;

    for (const item of drafts.items[number]?.items ?? []) {
      if (item.d.case !== "draftRef") continue;

      for (const found of Object.values(item.d.value.mapData)) {
        const it = { at: found.createdAtUnix, id: found.draftId };
        if (draft === undefined || newer(it, draft)) draft = it;
      }
    }

    if (draft !== undefined) {
      marks[number] = { draft: { id: draft.id } };
    }
  }

  return marks;
}

/** The numbers to ask about: each once, sorted (one read per set, whatever the rows' order), none empty — a row whose
 *  number Shopee did not show has nothing to match. */
export function markNumbers(orderSns: readonly string[]): string[] {
  return [...new Set(orderSns.filter((sn) => sn !== ""))].sort();
}
