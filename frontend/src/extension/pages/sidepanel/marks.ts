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

/** A label file as the order and the draft carry it (warehouse.selling.v1.OrderReceipt) — the web app's
 *  `ReceiptValue`; an empty `documentId` = none. */
export interface MarkReceipt {
  documentId: string;
  filename: string;
  mimeType: string;
}

/** What one Shopee order number is in our system — absent from the map when it is in neither. A draft carries its
 *  label file (`OrderDraftRefItem.receipt`, the-panel-uploads-the-label-file), so the send area starts with it, and its
 *  author (`author_user_id`): a draft is personal — only its author opens it (OrderDraftDetail / OrderDraftUpdate narrow
 *  to the author) — so the buyer dialog (the-panel-fills-in-the-buyer-by-hand) writes a draft at once only when it is the
 *  signed-in person's own. Unset reads as nobody's (a hand-written mark). */
export type SystemMark =
  | { order: { id: bigint; status: OrderStatus; count: number } }
  | { draft: { id: bigint; receipt: MarkReceipt; authorUserId?: bigint } };

/** The marks, keyed by Shopee order number. */
export type SystemMarks = Record<string, SystemMark>;

/** The draft's label file as the ref item carries it — always a message, an empty `document_id` = none; an absent one
 *  (a server before selling `00062`) is none too. An empty id takes its two labels with it, as the server stores it. */
export function receiptOf(receipt: { documentId: string; filename: string; mimeType: string } | undefined): MarkReceipt {
  const documentId = receipt?.documentId ?? "";

  return documentId === ""
    ? { documentId: "", filename: "", mimeType: "" }
    : { documentId, filename: receipt?.filename ?? "", mimeType: receipt?.mimeType ?? "" };
}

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

    let draft: { at: bigint; id: bigint; receipt: MarkReceipt; authorUserId: bigint } | undefined;

    for (const item of drafts.items[number]?.items ?? []) {
      if (item.d.case !== "draftRef") continue;

      for (const found of Object.values(item.d.value.mapData)) {
        const it = { at: found.createdAtUnix, id: found.draftId, receipt: receiptOf(found.receipt), authorUserId: found.authorUserId };
        if (draft === undefined || newer(it, draft)) draft = it;
      }
    }

    if (draft !== undefined) {
      marks[number] = { draft: { id: draft.id, receipt: draft.receipt, authorUserId: draft.authorUserId } };
    }
  }

  return marks;
}

/** The numbers to ask about: each once, sorted (one read per set, whatever the rows' order), none empty — a row whose
 *  number Shopee did not show has nothing to match. */
export function markNumbers(orderSns: readonly string[]): string[] {
  return [...new Set(orderSns.filter((sn) => sn !== ""))].sort();
}
