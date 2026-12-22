// THE SECTIONS OF A WAREHOUSE'S PRODUCT PAGE, IN ORDER — the one list the navigation and the page both read, as the
// selling product page's and the batch page's `sections.ts` are (#446 — the-warehouse-product-pages-take-the-selling-shape:
// ONE page of sections in place of the six tabs). The key is also the section's DOM id (`wp-section-<key>`), which the nav
// scrolls to; the icon is the card's and the nav item's.
//
// Where it sits now first, then its batches and what they cost, then the two ledgers; INFO IS THE LOWEST, SO IT IS LAST
// (info-is-the-last-section) — on a narrow screen under the ledgers and last in the nav; on a wide one the card beside
// Rak, as a batch's Info stands beside its Penempatan.
import type { LucideIcon } from "lucide-react";
import { ArrowRightLeft, Coins, FileText, Grid3x3, History, Package } from "lucide-react";

export type WarehouseProductSectionKey = "racks" | "batches" | "cost" | "history" | "placementHistory" | "info";

export const WAREHOUSE_PRODUCT_SECTIONS: { key: WarehouseProductSectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "racks", titleKey: "warehouseProduct.section.racks", icon: Grid3x3 },
  { key: "batches", titleKey: "warehouseProduct.section.batches", icon: Package },
  { key: "cost", titleKey: "warehouseProduct.section.cost", icon: Coins },
  { key: "history", titleKey: "warehouseProduct.section.history", icon: History },
  { key: "placementHistory", titleKey: "warehouseProduct.section.placementHistory", icon: ArrowRightLeft },
  { key: "info", titleKey: "warehouseProduct.section.info", icon: FileText },
];

/** Every key, in order — the stable list `useScrollSpy` reads. */
export const WAREHOUSE_PRODUCT_SECTION_KEYS: WarehouseProductSectionKey[] = WAREHOUSE_PRODUCT_SECTIONS.map((s) => s.key);

/**
 * The sections scrolling may light while Info stands beside Rak — every one but Info. It is short and sits high, so it
 * would win while the reader is halfway down the batches; it lights when clicked.
 */
export const WAREHOUSE_PRODUCT_MAIN_SECTIONS: WarehouseProductSectionKey[] = WAREHOUSE_PRODUCT_SECTION_KEYS.filter(
  (key) => key !== "info",
);

/** The DOM id a section carries and the nav scrolls to. */
export function warehouseProductSectionDomId(key: WarehouseProductSectionKey): string {
  return `wp-section-${key}`;
}

/** The section's entry — its icon and its title. */
export function warehouseProductSection(key: WarehouseProductSectionKey) {
  return WAREHOUSE_PRODUCT_SECTIONS.find((s) => s.key === key)!;
}
