import { useLocation, useNavigate } from "react-router-dom";

// THE RETURN ACCEPT PAGE'S ADDRESS AND ITS WAY IN (the-return-accept-page-is-accepted). The accept with its stock half is
// a page — racks per line need the room Accept Delivery and a transfer's accept have — and a page of RETUR, under its
// path, since the returns are handled there and not on the order list (returns-are-handled-by-retur-not-the-order-list).
// It is opened by Retur's rows, Retur's Terima Retur (its found order), and the warehouse order's own page.

export const RETURN_ACCEPT_PATH = "/inventories/returns/:orderId/accept";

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
