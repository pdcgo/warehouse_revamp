import type { OrderDraftByExternalRefsResponse } from "../../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderByExternalRefsResponse } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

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
//
// A CANCELLED ORDER (a-cancelled-order-can-be-sent-again-as-a-draft, owner 2026-12-12 — ⚠ my spec, every row): customer
// service may cancel an order and make a new one for the same number, so a cancelled order no longer holds it. The
// precedence is: a LIVE order (any status but cancel) — the newest live one, and how many LIVE ones (a cancelled one is
// not counted: it is nobody's label and no move's) — else the team's draft, else the NEWEST cancelled order (and how
// many cancelled ones). So a draft sent after the cancel shows as Draf, and once that draft is placed the new live order
// wins; a number whose orders are all cancelled reads as cancel, and the send area offers Kirim sebagai Draf again.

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

/** The newest of one kind of order on a number, and how many of that kind there are. */
interface Newest {
  at: bigint;
  id: bigint;
  status: OrderStatus;
  count: number;
}

/** `found` counted in, and kept when it is newer than what was kept. */
function keep(kept: Newest | undefined, found: { at: bigint; id: bigint; status: OrderStatus }): Newest {
  if (kept === undefined) {
    return { ...found, count: 1 };
  }

  return newer(found, kept) ? { ...found, count: kept.count + 1 } : { ...kept, count: kept.count + 1 };
}

/** Each asked number's mark: the newest LIVE order on it (with the live count), else the newest draft, else the newest
 *  cancelled order (with the cancelled count), else none. */
export function marksOf(
  numbers: readonly string[],
  orders: OrderByExternalRefsResponse,
  drafts: OrderDraftByExternalRefsResponse,
): SystemMarks {
  const marks: SystemMarks = {};

  for (const number of numbers) {
    let live: Newest | undefined;
    let cancelled: Newest | undefined;

    for (const item of orders.items[number]?.items ?? []) {
      if (item.d.case !== "orderRef") continue;

      for (const order of Object.values(item.d.value.mapData)) {
        const it = { at: order.createdAtUnix, id: order.orderId, status: order.status };
        if (order.status === OrderStatus.CANCEL) {
          cancelled = keep(cancelled, it);
        } else {
          live = keep(live, it);
        }
      }
    }

    if (live !== undefined) {
      marks[number] = { order: { id: live.id, status: live.status, count: live.count } };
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
      continue;
    }

    if (cancelled !== undefined) {
      marks[number] = { order: { id: cancelled.id, status: cancelled.status, count: cancelled.count } };
    }
  }

  return marks;
}

/** The numbers to ask about: each once, sorted (one read per set, whatever the rows' order), none empty — a row whose
 *  number Shopee did not show has nothing to match. */
export function markNumbers(orderSns: readonly string[]): string[] {
  return [...new Set(orderSns.filter((sn) => sn !== ""))].sort();
}
