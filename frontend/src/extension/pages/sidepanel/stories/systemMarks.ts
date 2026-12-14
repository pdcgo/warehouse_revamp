import { create } from "@bufbuild/protobuf";
import { Code, ConnectError } from "@connectrpc/connect";
import { spyOn } from "storybook/test";

import { orderClient, orderDraftClient } from "../../../../api/clients";
import { OrderDraftByExternalRefsResponseSchema } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import type { OrderDraftByExternalRefsRequest } from "../../../../gen/warehouse/selling/v1/order_draft_pb";
import {
  OrderByExternalRefsResponseSchema,
  OrderDetailResponseSchema,
  OrderReceiptUpdateResponseSchema,
  OrderStatus,
  OrderStatusChangeResponseSchema,
} from "../../../../gen/warehouse/selling/v1/order_pb";
import type {
  OrderByExternalRefsRequest,
  OrderDetailRequest,
  OrderReceiptUpdateRequest,
  OrderStatusChangeRequest,
} from "../../../../gen/warehouse/selling/v1/order_pb";

// "OUR SYSTEM" FOR THE MARK STORIES (the-panel-marks-what-is-already-in-our-system) — a story-side fake of the two reads
// behind every mark, OrderService.OrderByExternalRefs and OrderDraftService.OrderDraftByExternalRefs, on the app's own
// clients, answering as the handlers do: the team's orders on the numbers in every status, the team's drafts on them in
// EVERY shop when none is asked (never a `manual` one). Shared by the Marks stories and the Send-follows-the-mark
// stories, which read the same mark. MADE-UP orders, drafts and numbers only.
// It also answers the panel's ONE write on an order, OrderService.OrderStatusChange (Sinkronkan status,
// the-panel-sets-dikirim-when-shopee-has-shipped and its 🔄 *One Sinkronkan status for Dikirim AND Selesai*), as
// order_status_change.go does for customer service: one result per order in the order sent, a refusal never blocking the
// rest; an order of the team in Sudah diserahkan moves to Dikirim, one in Dikirim to Selesai (orderMoves' selling-side
// edges the panel uses) — our system then holds it there, so the marks' re-read shows it.
// And the label file (the-panel-uploads-the-label-file): a draft's `receipt` rides on its ref item, as #336's
// OrderDraftByExternalRefs answers it; an order's detail (OrderService.OrderDetail — what the card's Unggah / Ganti Resi
// and the web app's Edit Resi dialog read) and its Edit Resi (OrderService.OrderReceiptUpdate, as order_receipt_update.go
// answers the selling team: only what is sent changes, from `shipping` on refused) answer from the same orders.

export const AT = 1_764_800_000n; // a made-up moment; each order and draft is dated from it

/** A label file as the order and the draft carry it. */
export interface SystemFile {
  documentId: string;
  filename: string;
  mimeType: string;
}

export interface SystemOrder {
  ref: string;
  id: bigint;
  status: OrderStatus;
  at: bigint;
  teamId?: bigint;
  /** The order's resi and label file — what its detail answers; none when left out. */
  receiptCode?: string;
  receipt?: SystemFile;
  /** When the warehouse printed its label — the Edit Resi dialog's reprint hint; 0 / left out = not printed. */
  labelPrintedAt?: bigint;
}

export interface SystemDraft {
  ref: string;
  id: bigint;
  at: bigint;
  shopId: bigint;
  teamId?: bigint;
  source?: string;
  /** The draft's label file (selling `00062`) — its ref item always carries one, an empty id = none. */
  receipt?: SystemFile;
  /** Whose draft it is — the ref item's `author_user_id`; 7 (a colleague) when left out. The stories' signed-in person
   *  is 61 (stubTransport's checkAccess), so a draft of 61's is the person's OWN (the-panel-fills-in-the-buyer-by-hand). */
  authorUserId?: bigint;
}

/** What "our system" holds for a story, the reads it was asked, a gate holding their answers, and whether they fail. */
export const system = {
  orders: [] as SystemOrder[],
  drafts: [] as SystemDraft[],
  orderAsks: [] as { teamId: bigint; refs: string[] }[],
  draftAsks: [] as { teamId: bigint; shopId: bigint | undefined; refs: string[] }[],
  gate: undefined as Promise<void> | undefined,
  /** Both reads refuse (the server or the network failing) once the gate lets them through. */
  failing: false,
  /** Lets the held answers through. */
  release: () => {},
  /** Every OrderStatusChange the panel made, as asked. */
  moves: [] as { teamId: bigint; orderIds: bigint[]; to: OrderStatus; note: string }[],
  /** Orders the move refuses, by our order id, with the server's reason. */
  refuse: {} as Record<string, string>,
  /** Orders only the move to ONE status refuses (by our order id): that target and the server's reason. */
  refuseTo: {} as Record<string, { to: OrderStatus; reason: string }>,
  /** The move's CALL fails (the server or the network). */
  moveFailing: false,
  /** Only the call moving to this status fails. */
  moveFailingTo: undefined as OrderStatus | undefined,
  /** Every OrderDetail asked, by order id. */
  detailAsks: [] as bigint[],
  /** OrderDetail fails (the server or the network). */
  detailFailing: false,
  /** Every OrderReceiptUpdate the panel made, as asked — `receiptCode` / `receipt` undefined = left out. */
  receiptEdits: [] as { teamId: bigint; orderId: bigint; receiptCode: string | undefined; receipt: SystemFile | undefined }[],
};

type MapItems = Record<string, { items: { d: { case: string; value: { mapData: Record<string, object> } } }[] }>;

/** OrderByExternalRefs as order_by_external_refs.go answers: the team's orders on the refs, any status, any shop. */
async function answerOrders(req: OrderByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  system.orderAsks.push({ teamId: req.teamId, refs: [...refs] });
  await system.gate;
  if (system.failing) throw new ConnectError("the order service did not answer", Code.Unavailable);

  const items: MapItems = {};
  for (const o of system.orders) {
    if ((o.teamId ?? 12n) !== req.teamId || !refs.includes(o.ref)) continue;
    const list = (items[o.ref] ??= { items: [{ d: { case: "orderRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[o.id.toString()] = { orderId: o.id, shopId: 21n, status: o.status, createdAtUnix: o.at };
  }

  return create(OrderByExternalRefsResponseSchema, { items } as never);
}

/** OrderDraftByExternalRefs as order_draft_by_external_refs.go answers: the team's drafts on the refs, in the asked shop
 *  — in EVERY shop when none is asked — never a `manual` one. */
async function answerDrafts(req: OrderDraftByExternalRefsRequest) {
  const refs = req.filter?.refs ?? [];
  const shopId = req.filter?.shopId;
  system.draftAsks.push({ teamId: req.teamId, shopId, refs: [...refs] });
  await system.gate;
  if (system.failing) throw new ConnectError("the order service did not answer", Code.Unavailable);

  const items: MapItems = {};
  for (const d of system.drafts) {
    if ((d.teamId ?? 12n) !== req.teamId || !refs.includes(d.ref) || d.source === "manual") continue;
    if (shopId !== undefined && shopId > 0n && d.shopId !== shopId) continue;
    const list = (items[d.ref] ??= { items: [{ d: { case: "draftRef", value: { mapData: {} } } }] });
    list.items[0]!.d.value.mapData[d.id.toString()] = {
      draftId: d.id,
      shopId: d.shopId,
      authorUserId: d.authorUserId ?? 7n,
      createdAtUnix: d.at,
      receipt: d.receipt ?? { documentId: "", filename: "", mimeType: "" },
    };
  }

  return create(OrderDraftByExternalRefsResponseSchema, { items } as never);
}

/** The selling side's moves orderMoves allows that the panel makes: Sudah diserahkan → Dikirim, Dikirim → Selesai. */
const SELLING_MOVES: readonly (readonly [OrderStatus, OrderStatus])[] = [
  [OrderStatus.SHIPPING, OrderStatus.SHIPPED],
  [OrderStatus.SHIPPED, OrderStatus.COMPLETED],
];

/** OrderStatusChange as order_status_change.go answers customer service: per order, in the order sent — not the team's
 *  → refused, UNSPECIFIED; a refusal the story set → refused, its status unchanged; Sudah diserahkan → Dikirim or
 *  Dikirim → Selesai (moved, and our system holds it so from then on); any other move → refused. */
async function answerMove(req: OrderStatusChangeRequest) {
  system.moves.push({ teamId: req.teamId, orderIds: [...req.orderIds], to: req.to, note: req.note });
  if (system.moveFailing || system.moveFailingTo === req.to) {
    throw new ConnectError("the order service did not answer", Code.Unavailable);
  }

  const results = req.orderIds.map((orderId) => {
    const order = system.orders.find((o) => o.id === orderId && (o.teamId ?? 12n) === req.teamId);
    if (order === undefined) {
      return { orderId, moved: false, status: OrderStatus.UNSPECIFIED, refusedReason: "not one of the team's orders" };
    }
    const reason = system.refuse[orderId.toString()];
    if (reason !== undefined) return { orderId, moved: false, status: order.status, refusedReason: reason };
    const refusedTo = system.refuseTo[orderId.toString()];
    if (refusedTo !== undefined && refusedTo.to === req.to) {
      return { orderId, moved: false, status: order.status, refusedReason: refusedTo.reason };
    }
    if (!SELLING_MOVES.some(([from, to]) => from === order.status && to === req.to)) {
      return { orderId, moved: false, status: order.status, refusedReason: "this move is not allowed from the order's status" };
    }
    // A new object: the story's own constants stay as they were for the next story.
    system.orders = system.orders.map((o) => (o === order ? { ...o, status: req.to } : o));
    return { orderId, moved: true, status: req.to, refusedReason: "" };
  });

  return create(OrderStatusChangeResponseSchema, { results });
}

/** One order's detail as order_detail.go answers its selling team — only what the panel and Edit Resi read is filled. */
function detailOf(order: SystemOrder) {
  return {
    id: order.id,
    teamId: order.teamId ?? 12n,
    shopId: 21n,
    status: order.status,
    receiptCode: order.receiptCode ?? "",
    receipt: order.receipt ?? { documentId: "", filename: "", mimeType: "" },
    labelPrintedAtUnix: order.labelPrintedAt ?? 0n,
    createdAtUnix: order.at,
  };
}

/** OrderDetail: the team's order, else NotFound — the order list's read the Edit Resi dialog makes. */
async function answerDetail(req: OrderDetailRequest) {
  system.detailAsks.push(req.orderId);
  if (system.detailFailing) throw new ConnectError("the order service did not answer", Code.Unavailable);

  const order = system.orders.find((o) => o.id === req.orderId && (o.teamId ?? 12n) === req.teamId);
  if (order === undefined) throw new ConnectError("order not found", Code.NotFound);

  return create(OrderDetailResponseSchema, { order: detailOf(order) } as never);
}

/** The statuses Edit Resi may change an order in (the-seller-edits-the-resi-until-handover) — the server's rule. */
const EDITABLE = [OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PACKED];

/** OrderReceiptUpdate as order_receipt_update.go answers the selling team: another team's order → NotFound; from the
 *  handover on → refused; else only what is sent changes (an empty document id clearing the file and its labels), and
 *  our system holds it so from then on. */
async function answerReceiptEdit(req: OrderReceiptUpdateRequest) {
  const receipt = req.receipt === undefined ? undefined : { documentId: req.receipt.documentId, filename: req.receipt.filename, mimeType: req.receipt.mimeType };
  system.receiptEdits.push({ teamId: req.teamId, orderId: req.orderId, receiptCode: req.receiptCode, receipt });

  const order = system.orders.find((o) => o.id === req.orderId && (o.teamId ?? 12n) === req.teamId);
  if (order === undefined) throw new ConnectError("order not found", Code.NotFound);
  if (!EDITABLE.includes(order.status)) {
    throw new ConnectError("the resi can only be changed before the handover", Code.FailedPrecondition);
  }

  const edited: SystemOrder = {
    ...order,
    ...(req.receiptCode !== undefined ? { receiptCode: req.receiptCode } : {}),
    ...(receipt !== undefined ? { receipt: receipt.documentId === "" ? { documentId: "", filename: "", mimeType: "" } : receipt } : {}),
  };
  // A new object: the story's own constants stay as they were for the next story.
  system.orders = system.orders.map((o) => (o === order ? edited : o));

  return create(OrderReceiptUpdateResponseSchema, { order: detailOf(edited) } as never);
}

/** A `beforeEach`: our system holds these, the reads (and the move) answer through the fake, nothing held. */
export function holding(orders: SystemOrder[], drafts: SystemDraft[]) {
  return () => {
    system.orders = [...orders];
    system.drafts = [...drafts];
    system.orderAsks = [];
    system.draftAsks = [];
    system.gate = undefined;
    system.release = () => {};
    system.failing = false;
    system.moves = [];
    system.refuse = {};
    system.refuseTo = {};
    system.moveFailing = false;
    system.moveFailingTo = undefined;
    system.detailAsks = [];
    system.detailFailing = false;
    system.receiptEdits = [];

    const o = spyOn(orderClient, "orderByExternalRefs").mockImplementation(((req: OrderByExternalRefsRequest) =>
      answerOrders(req)) as never);
    const d = spyOn(orderDraftClient, "orderDraftByExternalRefs").mockImplementation(((req: OrderDraftByExternalRefsRequest) =>
      answerDrafts(req)) as never);
    const m = spyOn(orderClient, "orderStatusChange").mockImplementation(((req: OrderStatusChangeRequest) => answerMove(req)) as never);
    const od = spyOn(orderClient, "orderDetail").mockImplementation(((req: OrderDetailRequest) => answerDetail(req)) as never);
    const r = spyOn(orderClient, "orderReceiptUpdate").mockImplementation(((req: OrderReceiptUpdateRequest) =>
      answerReceiptEdit(req)) as never);

    return () => {
      o.mockRestore();
      d.mockRestore();
      m.mockRestore();
      od.mockRestore();
      r.mockRestore();
    };
  };
}
