import { ShopListStatus, ShopStatus, type Shop, type ShopListStatusCounts } from "../../gen/warehouse/selling/v1/selling_pb";

// A SHOP IS CLOSED, NEVER DELETED (a-shop-is-closed-never-deleted): `status` (open · closed) and `closed_at_unix`. A
// closed shop takes no new selling — the order form never offers it, a pushed draft is refused — while its money keeps
// running: its statements import, its placed orders move, expenses name it (a-closed-shop-refuses-only-new-selling).

/** The shops list's status — its tabs since open-and-closed-shops-are-tabs: open by default, closed, or both. */
export type ShopStatusFilter = "open" | "closed" | "all";

export const SHOP_STATUS_FILTERS = ["open", "closed", "all"] as const satisfies readonly ShopStatusFilter[];

/** ShopList's `status` for each filter. */
export const SHOP_LIST_STATUS: Record<ShopStatusFilter, ShopListStatus> = {
  open: ShopListStatus.OPEN,
  closed: ShopListStatus.CLOSED,
  all: ShopListStatus.ALL,
};

/** How many shops each /shops tab holds under the search and the filters (open-and-closed-shops-are-tabs). */
export type ShopStatusCounts = Record<ShopStatusFilter, number>;

/** ShopList's `status_counts` as the tabs read it — All is the other two together; absent when the server sent none. */
export function shopStatusCounts(
  counts: Pick<ShopListStatusCounts, "open" | "closed"> | undefined,
): ShopStatusCounts | undefined {
  if (!counts) return undefined;

  const open = Number(counts.open);
  const closed = Number(counts.closed);

  return { open, closed, all: open + closed };
}

/** Whether the shop is closed — false for a shop not loaded yet. */
export function isShopClosed(shop: Pick<Shop, "status"> | null | undefined): boolean {
  return shop?.status === ShopStatus.CLOSED;
}
