// WHERE THE SHOP MAY BE FIXED — in EVERY status (the owner's "C" of 2026-12-01 on
// an-orders-shop-is-fixed-and-counted-on-the-day): pending through lost, a cancelled order included, as the server takes
// it (selling_v1/order_shop_update.go refuses no status). So the status is not asked here at all.
//
// THE ONE GATE (an-orders-shop-is-fixed-from-the-list-row): the order page's *Ubah Toko* button (ChangeShopAction) and
// the Pesanan row's fix (SellerOrders, per row) both ask `mayFixOrderShop`, never a rule of their own.

/**
 * Whether *Ubah Toko* is offered on this order: the team the fix is sent as is the order's own selling team (the
 * reader's, or from the root team the order's own — `actingTeamFor`) and it may write (useCanWrite — never while the
 * admin team monitors). Every status. Absent otherwise, never greyed.
 */
export function mayFixOrderShop(args: {
  writable: boolean;
  teamId: bigint | undefined;
  order: { teamId: bigint };
}): boolean {
  const { writable, teamId, order } = args;

  return writable && teamId !== undefined && teamId === order.teamId;
}
