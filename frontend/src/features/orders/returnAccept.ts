import { useLocation, useNavigate } from "react-router-dom";

import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";

// THE RETURN ACCEPT PAGE'S ADDRESS AND ITS WAY IN (the-return-accept-page-is-accepted). The accept with its stock half is
// a page — racks per line need the room Accept Delivery and a transfer's accept have — and a page of RETUR, under its
// path, since the returns are handled there and not on the order list (returns-are-handled-by-retur-not-the-order-list).
// It is opened by Retur's rows, Retur's Terima Retur (its found order), and the warehouse order's own page.

export const RETURN_ACCEPT_PATH = "/inventories/returns/:orderId/accept";

/**
 * WHETHER THIS WAREHOUSE IS OFFERED TERIMA FOR A RETURN (only-the-return-warehouse-accepts-a-return): a writer of the
 * order's return warehouse — `returnWarehouseId`, read now by OrderList and OrderDetail — while the order is in `return`.
 * Retur's row (Terima) and the order's and the return's own page (the header's Terima Retur) ask this one test, so neither
 * offers a button the accept page would refuse: the warehouse that SHIPPED a return bound elsewhere gets none.
 * `warehouseId` is the current team when it is a warehouse, else undefined; `mayWrite` is `canWrite(current)` (a
 * monitor reads only).
 */
export function acceptsReturnHere(
  order: { status: OrderStatus; returnWarehouseId: bigint },
  warehouseId: bigint | undefined,
  mayWrite: boolean,
): boolean {
  return mayWrite && order.status === OrderStatus.RETURN && warehouseId !== undefined && order.returnWarehouseId === warehouseId;
}

export function returnAcceptPath(orderId: bigint): string {
  return `/inventories/returns/${orderId}/accept`;
}

/** What the page goes back to — the screen that opened it, carried in the navigation's state. */
export interface ReturnAcceptEntryState {
  from?: string;
}

/**
 * Opens the accept page for an order, carrying where it was opened from so the page's Back (and the accept) return
 * there.
 */
export function useOpenReturnAccept(): (orderId: bigint) => void {
  const navigate = useNavigate();
  const location = useLocation();

  return (orderId) => {
    const state: ReturnAcceptEntryState = { from: `${location.pathname}${location.search}` };
    navigate(returnAcceptPath(orderId), { state });
  };
}
