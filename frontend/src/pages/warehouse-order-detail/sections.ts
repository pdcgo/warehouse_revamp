// THE SECTIONS OF THE WAREHOUSE'S ORDER PAGE, IN ORDER — the one list the navigation and the page both read, as the
// batch, rack and product pages' `sections.ts` are. The key is also the section's DOM id (`warehouse-order-section-<key>`),
// which the nav scrolls to; the icon is the card's and the nav item's.
//
// The names and the shape of the warehouse's other parcel pages: what goes in the parcel first, then where it is going,
// whose order it is, what was written about it — Catatan above Tag (notes-sit-above-tags) — and what has happened to it.
// A wide screen puts Kiriman, Info and Tag in the side column. On a phone they are tabs, Info part of Kiriman.
//
// RETUR, UNDER PRODUK, ON A RETURN ONLY (the-warehouse-order-page-has-a-retur-section) — what came back, right under what
// went out; an order that was never returned has no Retur section and no nav item for one.
import type { LucideIcon } from "lucide-react";
import { History, Info, NotebookText, Package, Tags, Truck, Undo2 } from "lucide-react";

export type WarehouseOrderSectionKey = "items" | "return" | "shipping" | "info" | "notes" | "tags" | "timeline";

export const WAREHOUSE_ORDER_SECTIONS: { key: WarehouseOrderSectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "items", titleKey: "restock.detail.products", icon: Package },
  { key: "return", titleKey: "warehouseOrderDetail.section.return", icon: Undo2 },
  { key: "shipping", titleKey: "restock.detail.delivery", icon: Truck },
  { key: "info", titleKey: "warehouseOrderDetail.section.info", icon: Info },
  { key: "notes", titleKey: "orderDetail.notes.title", icon: NotebookText },
  { key: "tags", titleKey: "orders.tags.title", icon: Tags },
  { key: "timeline", titleKey: "restock.detail.tab.timeline", icon: History },
];

/** Every key, in order — the stable list `useScrollSpy` reads. */
export const WAREHOUSE_ORDER_SECTION_KEYS: WarehouseOrderSectionKey[] = WAREHOUSE_ORDER_SECTIONS.map((s) => s.key);

/** The keys THIS order's page has, in order — Retur only on a return. */
export function warehouseOrderSectionKeys(isReturn: boolean): WarehouseOrderSectionKey[] {
  return isReturn ? WAREHOUSE_ORDER_SECTION_KEYS : WAREHOUSE_ORDER_SECTION_KEYS.filter((key) => key !== "return");
}

/**
 * The sections scrolling may light while the side column stands beside them — the main column's. The side cards are
 * short and sit high, so they would win while the reader is halfway down the lines; they light when clicked.
 */
export const WAREHOUSE_ORDER_MAIN_SECTIONS: WarehouseOrderSectionKey[] = ["items", "return", "notes", "timeline"];

/** The side column's, top to bottom, on a wide screen. */
export const WAREHOUSE_ORDER_SIDE_SECTIONS: WarehouseOrderSectionKey[] = ["shipping", "info", "tags"];

/** The DOM id a section carries and the nav scrolls to. */
export function warehouseOrderSectionDomId(key: WarehouseOrderSectionKey): string {
  return `warehouse-order-section-${key}`;
}

/** The section's entry — its icon and its title. */
export function warehouseOrderSection(key: WarehouseOrderSectionKey) {
  return WAREHOUSE_ORDER_SECTIONS.find((s) => s.key === key)!;
}
