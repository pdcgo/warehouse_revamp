// THE SECTIONS OF A SELLING TEAM'S BATCH PAGE, IN ORDER — the one list the navigation and the page both read, as the
// warehouse's batch page's `sections.ts` (the-selling-team-has-a-batch-list). Its Penempatan is the warehouse's — the
// racks the accept put the batch on — so here there is what has happened to the batch, then its own record; Info the
// lowest, so the last on a narrow screen and the card beside Riwayat on a wide one (info-batch-comes-last).
import type { LucideIcon } from "lucide-react";
import { FileText, History } from "lucide-react";

export type SellingBatchSectionKey = "history" | "info";

export const SELLING_BATCH_SECTIONS: { key: SellingBatchSectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "history", titleKey: "batchDetail.tabHistory", icon: History },
  { key: "info", titleKey: "batchDetail.tabInfo", icon: FileText },
];

/** Every key, in order — the stable list `useScrollSpy` reads. */
export const SELLING_BATCH_SECTION_KEYS: SellingBatchSectionKey[] = SELLING_BATCH_SECTIONS.map((s) => s.key);

/** The sections scrolling may light while Info stands beside them — Riwayat; Info lights when clicked. */
export const SELLING_BATCH_MAIN_SECTIONS: SellingBatchSectionKey[] = ["history"];

/** The DOM id a section carries and the nav scrolls to. */
export function sellingBatchSectionDomId(key: SellingBatchSectionKey): string {
  return `selling-batch-section-${key}`;
}

/** The section's entry — its icon and its title. */
export function sellingBatchSection(key: SellingBatchSectionKey) {
  return SELLING_BATCH_SECTIONS.find((s) => s.key === key)!;
}
