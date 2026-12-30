import type { TFunction } from "i18next";

import type { OrderStatusChangeResult } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

// TWO PEOPLE, ONE ORDER — a move says the status its screen read each order at (`seen_statuses`), and the server refuses an
// order that is at another one by now (picked-stands-between-confirmed-and-packed): of two crew picking one order, the
// second is told instead of packing goods the first already took.

/** The status each order was read at, by id — what `OrderStatusChange` takes. */
export type SeenStatuses = Record<string, OrderStatus>;

export function seenOf(orders: { id: bigint; status: OrderStatus }[]): SeenStatuses {
  return Object.fromEntries(orders.map((order) => [order.id.toString(), order.status]));
}

/**
 * Why an order was not moved: that it changed since it was read, and where it is now, in the app's words — else the
 * server's reason. Never *somebody else*: it may be the same person in another tab.
 */
export function refusalOf(
  result: OrderStatusChangeResult,
  seen: SeenStatuses,
  labelOf: (status: OrderStatus) => string,
  t: TFunction,
): string {
  const was = seen[result.orderId.toString()];
  const moved = was !== undefined && result.status !== OrderStatus.UNSPECIFIED && result.status !== was;

  return moved ? t("orders.movedSince", { status: labelOf(result.status) }) : result.refusedReason;
}
