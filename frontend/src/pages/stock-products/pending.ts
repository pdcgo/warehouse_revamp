import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT PRODUK (THONI) CANNOT DO YET — see `features/pending` for the kinds and why a badge's number is its position here.

/** One unwired part. The id is also its i18n key (`stock.products.pending.<id>`). */
export type StockProductsPendingId = "adjust" | "move";

const PARTS: PendingPart<StockProductsPendingId>[] = [
  // Adjust and Move sit in the row's menu as on the inventory Products (owner, 2026-11-18: *"action nya samakan dulu tapi
  // sekedar di UI"*) — shown, disabled: stock_service has no adjustment nor move yet.
  { id: "adjust", kind: "dropped" },
  { id: "move", kind: "dropped" },
];

export const STOCK_PRODUCTS_PENDING: PendingList<StockProductsPendingId> = { ns: "stock.products", parts: PARTS };
