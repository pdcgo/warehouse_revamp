import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT THE WAREHOUSE'S ORDER PAGE CANNOT SHOW YET — in ONE list (features/pending). The number on a badge is the
// position in this array.

/** One unwired part of the page. The id is also its i18n key (`warehouseOrderDetail.pending.<id>`). */
export type PendingId = "returnCount";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ NOT ON SCREEN. What Terima Retur recorded — each line's good, broken and missing, the racks the good units went
  // onto, the labels printed, the courier's charge — is stored but no read gives it back to a page, so an accepted
  // return's cards in Retur read "—" (the-warehouse-order-page-has-a-retur-section).
  { id: "returnCount", kind: "missing" },
];

/** What the badges and the summary on the warehouse's order page read. */
export const WAREHOUSE_ORDER_PENDING: PendingList<PendingId> = { ns: "warehouseOrderDetail", parts: PARTS };
