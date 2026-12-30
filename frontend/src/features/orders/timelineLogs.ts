import type { OrderTimelineLog } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus, OrderTimelineFrom } from "../../gen/warehouse/selling/v1/order_pb";

// AN ORDER'S TIMELINE ROWS ARE TWO THINGS (a-note-is-a-timeline-row): a STATUS row — the order moved, its reason in
// `note` when the move needed one — and a NOTE row, with no status at all, written by either side and never edited.
//
// `OrderDetail` returns both in one list. The detail splits them: the notes go to Catatan, the status rows to the
// Timeline. Splitting here, once, is what keeps the two screens that read them (the order detail and the pick
// screen) from disagreeing about which row is which.

/** A row with NO status — a note, not a move. */
export function isNoteLog(log: OrderTimelineLog): boolean {
  return log.status === OrderStatus.UNSPECIFIED;
}

/**
 * The order's notes, NEWEST FIRST. The latest instruction is the one somebody needs to read first; a tie on the
 * second falls back to the id, which the server hands out in writing order.
 */
export function orderNotes(logs: OrderTimelineLog[]): OrderTimelineLog[] {
  return logs
    .filter(isNoteLog)
    .sort((a, b) => Number(b.createdAtUnix - a.createdAtUnix) || Number(b.id - a.id));
}

/**
 * The status rows, in the order the server returned them (oldest first).
 *
 * ⚠ FILTER BEFORE INDEXING. A `pending` row past the first is a hand-back (`timelineTitleKey`), so a note written in
 * the same transaction as the order — the create form's note — must not push the placement to index 1.
 */
export function statusLogs(logs: OrderTimelineLog[]): OrderTimelineLog[] {
  return logs.filter((log) => !isNoteLog(log));
}

/**
 * The i18n key per event kind.
 *
 * ⚠ ONE MAP FOR EVERY SCREEN THAT NAMES AN ORDER'S EVENTS — the old tabbed timeline, the seller's rail, the warehouse's
 * order page and the order-detail preview. Two screens naming the same event differently is exactly what one shared map
 * prevents. Prefer `timelineTitleKey`, which also tells a placement from a hand-back.
 */
export const TIMELINE_TITLE: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.PENDING]: "orders.timeline.placed",
  [OrderStatus.PROCESSED]: "orders.timeline.confirmed",
  [OrderStatus.PICKED]: "orders.timeline.picked",
  [OrderStatus.PACKED]: "orders.timeline.packed",
  [OrderStatus.SHIPPING]: "orders.timeline.shipping",
  [OrderStatus.SHIPPED]: "orders.timeline.shipped",
  [OrderStatus.COMPLETED]: "orders.timeline.completed",
  [OrderStatus.PROBLEM]: "orders.timeline.problem",
  [OrderStatus.LOST]: "orders.timeline.lost",
  [OrderStatus.RETURN]: "orders.timeline.return",
  [OrderStatus.RETURN_COMPLETED]: "orders.timeline.returnCompleted",
  [OrderStatus.CANCEL]: "orders.timeline.cancelled",
};

/**
 * The i18n key for one STATUS row, given its place among the status rows (`statusLogs`).
 *
 * ⚠ A `pending` IS TWO DIFFERENT ROWS: the order being placed — always the first status row — or the warehouse
 * handing it back (goods on no rack, the platform cancelled), which carries a note saying why. A row with no status
 * at all is a NOTE, and is not on the timeline: it is in Catatan (a-note-is-a-timeline-row).
 */
export function timelineTitleKey(log: OrderTimelineLog, index: number): string {
  if (log.status === OrderStatus.PENDING && index > 0) {
    return "orders.timeline.handedBack";
  }

  return TIMELINE_TITLE[log.status] ?? "orders.timeline.unknown";
}

// The testid segment per status row. Stable strings rather than the enum's number, so a selector reads
// `order-timeline-shipped` and survives the enum gaining a value. Every timeline carries the same ones.
const SLUG: Partial<Record<OrderStatus, string>> = {
  [OrderStatus.PENDING]: "pending",
  [OrderStatus.PROCESSED]: "processed",
  [OrderStatus.PICKED]: "picked",
  [OrderStatus.PACKED]: "packed",
  [OrderStatus.SHIPPING]: "shipping",
  [OrderStatus.SHIPPED]: "shipped",
  [OrderStatus.COMPLETED]: "completed",
  [OrderStatus.PROBLEM]: "problem",
  [OrderStatus.LOST]: "lost",
  [OrderStatus.RETURN]: "return",
  [OrderStatus.RETURN_COMPLETED]: "return_completed",
  [OrderStatus.CANCEL]: "cancel",
};

/** A status row's test-id segment — `order-timeline-<slug>`. */
export function timelineSlug(log: OrderTimelineLog): string {
  return SLUG[log.status] ?? "unknown";
}

/** The i18n key of the side that wrote a row — a status row or a note — or "" when it is not recorded. */
export function timelineFromKey(from: OrderTimelineFrom): string {
  if (from === OrderTimelineFrom.WAREHOUSE) return "orders.timeline.from.warehouse";
  if (from === OrderTimelineFrom.SELLING) return "orders.timeline.from.selling";

  return "";
}
