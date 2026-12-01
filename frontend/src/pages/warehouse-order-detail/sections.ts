// THE SECTIONS OF THE WAREHOUSE'S ORDER PAGE, IN ORDER — the one list the navigation and the page both read, as the
// batch, rack and product pages' `sections.ts` are. The key is also the section's DOM id (`warehouse-order-section-<key>`),
// which the nav scrolls to; the icon is the card's and the nav item's.
//
// What goes in the parcel first, and where each line was taken from — the building's own question about an order; then
// its tags and what somebody wrote about it — Tag right before Catatan, as on every order page (the-order-tags-prototype-
// is-accepted) — what has happened to it, and where it is going. The order's own record — when it was
// written down, by whom — is the lowest, so INFO IS LAST (info-is-the-last-section): last on a narrow screen and in the
// nav, the bottom of the side column on a wide one.
import type { LucideIcon } from "lucide-react";
import { FileText, History, Package, StickyNote, Tag, Truck } from "lucide-react";

export type WarehouseOrderSectionKey = "items" | "notes" | "timeline" | "shipping" | "tags" | "info";

export const WAREHOUSE_ORDER_SECTIONS: { key: WarehouseOrderSectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "items", titleKey: "warehouseOrderDetail.section.items", icon: Package },
  { key: "tags", titleKey: "orders.tags.title", icon: Tag },
  { key: "notes", titleKey: "orderDetail.notes.title", icon: StickyNote },
  { key: "timeline", titleKey: "orderDetail.timeline.title", icon: History },
  { key: "shipping", titleKey: "orderDetail.shipping.title", icon: Truck },
  { key: "info", titleKey: "warehouseOrderDetail.section.info", icon: FileText },
];

/** Every key, in order — the stable list `useScrollSpy` reads. */
export const WAREHOUSE_ORDER_SECTION_KEYS: WarehouseOrderSectionKey[] = WAREHOUSE_ORDER_SECTIONS.map((s) => s.key);

/**
 * The sections scrolling may light while the side column stands beside them — the main column's. The side cards are
 * short and sit high, so they would win while the reader is halfway down the lines; they light when clicked.
 */
export const WAREHOUSE_ORDER_MAIN_SECTIONS: WarehouseOrderSectionKey[] = ["items", "timeline", "shipping"];

/** The side column's, top to bottom, on a wide screen. */
export const WAREHOUSE_ORDER_SIDE_SECTIONS: WarehouseOrderSectionKey[] = ["tags", "notes", "info"];

/** The DOM id a section carries and the nav scrolls to. */
export function warehouseOrderSectionDomId(key: WarehouseOrderSectionKey): string {
  return `warehouse-order-section-${key}`;
}

/** The section's entry — its icon and its title. */
export function warehouseOrderSection(key: WarehouseOrderSectionKey) {
  return WAREHOUSE_ORDER_SECTIONS.find((s) => s.key === key)!;
}
