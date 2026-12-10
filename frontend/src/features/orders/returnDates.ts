import type { Order, OrderTimelineLog } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

// A RETURN'S TWO DATES, FROM THE ORDER'S TIMELINE — read by Terima Retur's info and the warehouse order page's Retur.

/**
 * Since when the return has waited — the FIRST timeline row into `return`, as Retur's Menunggu dates a row (an order
 * claimed back twice keeps its first day); 0 when no row records it.
 */
export function waitingSince(order: Pick<Order, "timelineLogs">): bigint {
  let first = 0n;
  for (const log of order.timelineLogs) {
    if (log.status !== OrderStatus.RETURN || log.createdAtUnix <= 0n) continue;
    if (first === 0n || log.createdAtUnix < first) first = log.createdAtUnix;
  }

  return first;
}

/**
 * The row that accepted the return — the LAST move into `return_completed`: when, who (`actorId`) and in which warehouse
 * (`acceptingWarehouseId`, the-accept-records-where-it-was-accepted). Undefined when no row records it.
 */
export function acceptedLog(order: Pick<Order, "timelineLogs">): OrderTimelineLog | undefined {
  let last: OrderTimelineLog | undefined;
  for (const log of order.timelineLogs) {
    if (log.status !== OrderStatus.RETURN_COMPLETED) continue;
    if (!last || log.createdAtUnix >= last.createdAtUnix) last = log;
  }

  return last;
}
