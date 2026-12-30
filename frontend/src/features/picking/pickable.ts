import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

/**
 * THE STATUSES AN ORDER IS PICKED AT (picked-stands-between-confirmed-and-packed): Pengambilan as a rule, Perlu konfirmasi
 * too — the pick then confirms it on the way — and Pengemasan, whose goods may still be taken. In the order they are named.
 */
export const PICK_STATUSES = [OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED];

/** Whether an order at this status may still be picked. */
export function isPickable(status: OrderStatus): boolean {
  return PICK_STATUSES.includes(status);
}
