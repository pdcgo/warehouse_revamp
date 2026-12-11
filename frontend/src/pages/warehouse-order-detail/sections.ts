// THE SECTIONS OF THE WAREHOUSE'S ORDER PAGE, IN ORDER — the one list the navigation and the page both read, as the
// batch, rack and product pages' `sections.ts` are. The key is also the section's DOM id (`warehouse-order-section-<key>`),
// which the nav scrolls to; the icon is the card's and the nav item's.
//
// What goes in the parcel first, and where each line was taken from — the building's own question about an order; then
// WHOSE ORDER IT IS — Info, which holds the shop, its Order ID and the seller as well as the order's record, right under
// Barang and ABOVE TAG (owner: *"order id dan info di atas taruh saja di info order, info order di atas tag"*,
// info-carries-the-subject-above-tag — against info-is-the-last-section, which this page no longer follows: see its
// Contradiction); what somebody wrote about it and its tags — CATATAN ABOVE TAG (owner: *"catatan di atas tags"*,
// notes-sit-above-tags — against the-order-tags-prototype-is-accepted's Tag-first: see the Contradiction) — where it is
// going, and then what has happened to it: PENGIRIMAN ABOVE TIMELINE (owner: *"pengiriman di atas timeline"*,
// shipping-sits-above-the-timeline). A wide screen puts Info at the top of the side column, Catatan and Tag under it.
//
// RETUR, UNDER BARANG, ON A RETURN ONLY (owner: *"buat, klik di tabel buka detail"*,
// the-warehouse-order-page-has-a-retur-section) — what came back, right under what went out; an order that was never
// returned has no Retur section and no nav item for one.
import type { LucideIcon } from "lucide-react";
import { FileText, History, Package, StickyNote, Tag, Truck, Undo2 } from "lucide-react";

export type WarehouseOrderSectionKey = "items" | "return" | "notes" | "timeline" | "shipping" | "tags" | "info";

export const WAREHOUSE_ORDER_SECTIONS: { key: WarehouseOrderSectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "items", titleKey: "warehouseOrderDetail.section.items", icon: Package },
  { key: "return", titleKey: "warehouseOrderDetail.section.return", icon: Undo2 },
  { key: "info", titleKey: "warehouseOrderDetail.section.info", icon: FileText },
  { key: "notes", titleKey: "orderDetail.notes.title", icon: StickyNote },
  { key: "tags", titleKey: "orders.tags.title", icon: Tag },
  { key: "shipping", titleKey: "orderDetail.shipping.title", icon: Truck },
  { key: "timeline", titleKey: "orderDetail.timeline.title", icon: History },
];

/** Every key, in order — the stable list `useScrollSpy` reads. */
export const WAREHOUSE_ORDER_SECTION_KEYS: WarehouseOrderSectionKey[] = WAREHOUSE_ORDER_SECTIONS.map((s) => s.key);

/**
 * The keys THIS order's page has, in order — Retur only on a return, and FIRST on the return's own address
 * (`/inventories/returns/:orderId`, a-return-has-its-own-address): there the page is about the return.
 */
export function warehouseOrderSectionKeys(isReturn: boolean, returnLeads = false): WarehouseOrderSectionKey[] {
  const rest = WAREHOUSE_ORDER_SECTION_KEYS.filter((key) => key !== "return");
  if (!isReturn) return rest;

  return returnLeads ? ["return", ...rest] : WAREHOUSE_ORDER_SECTION_KEYS;
}

/**
 * The sections scrolling may light while the side column stands beside them — the main column's. The side cards are
 * short and sit high, so they would win while the reader is halfway down the lines; they light when clicked.
 */
export const WAREHOUSE_ORDER_MAIN_SECTIONS: WarehouseOrderSectionKey[] = ["items", "return", "shipping", "timeline"];

/** The side column's, top to bottom, on a wide screen. */
export const WAREHOUSE_ORDER_SIDE_SECTIONS: WarehouseOrderSectionKey[] = ["info", "notes", "tags"];

/** The DOM id a section carries and the nav scrolls to. */
export function warehouseOrderSectionDomId(key: WarehouseOrderSectionKey): string {
  return `warehouse-order-section-${key}`;
}

/** The section's entry — its icon and its title. */
export function warehouseOrderSection(key: WarehouseOrderSectionKey) {
  return WAREHOUSE_ORDER_SECTIONS.find((s) => s.key === key)!;
}
