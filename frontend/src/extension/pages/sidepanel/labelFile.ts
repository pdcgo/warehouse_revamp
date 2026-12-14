import { orderStatusMeta } from "../../../components/badges/OrderStatusBadge";
import { rowActionsFor } from "../../../features/orders/rowActions";
import type { MarkReceipt, SystemMark } from "./marks";

// THE LABEL FILE IN THE SIDE PANEL (the-panel-uploads-the-label-file, docs/technical/frontend/
// san_warehouse_extension_decision.md, owner A) — the rules of the order card's two ways in, pure so they are unit-tested
// in Node (labelFile.test.ts):
//   no mark / a Draf mark  the send area's File resi field rides on the draft push (`receiptToSend`)
//   an order's mark        Unggah Resi / Ganti Resi opens the web app's Edit Resi (`canEditReceipt`)

/** No file — what a field with nothing attached holds (the web app's `emptyReceipt`). */
export const NO_FILE: MarkReceipt = { documentId: "", filename: "", mimeType: "" };

/** Whether a value holds a file — a document id; the two labels go with it. */
export function hasFile(file: MarkReceipt | undefined): boolean {
  return (file?.documentId ?? "") !== "";
}

/**
 * What the File resi field shows: the person's pick in this panel (`null` = untouched — a removed file is a pick too,
 * of NO_FILE), else the draft's own file under a Draf mark (the ref item's `receipt`, #336), else nothing.
 */
export function shownFile(pick: MarkReceipt | null, draftFile: MarkReceipt | undefined): MarkReceipt {
  return pick ?? draftFile ?? NO_FILE;
}

/**
 * What the push carries as `OrderDraftPushRequest.receipt` — `undefined` = left OUT, and the draft keeps its file:
 *   Kirim sebagai Draf (no draft — `draftFile` undefined): the shown file when it holds one; none → out
 *   Perbarui Draf (a Draf mark): the shown file ONLY when it differs from the draft's by document id — a replaced file,
 *     or a removed one (NO_FILE, which clears it); unchanged → out, so a push for a resi Shopee assigned later never
 *     touches the file (⚠ my spec, *Perbarui Draf sends the file only when it differs* — Edit Resi's "sends only what
 *     changed")
 */
export function receiptToSend(shown: MarkReceipt, draftFile: MarkReceipt | undefined): MarkReceipt | undefined {
  if (draftFile === undefined) {
    return hasFile(shown) ? shown : undefined;
  }

  return shown.documentId !== draftFile.documentId ? shown : undefined;
}

/**
 * Whether the card offers Unggah Resi / Ganti Resi on this mark: ONE order holds the number (several → whose label?, as
 * Sinkronkan status; a cancelled one holds it no longer and is not counted — marks.ts) and its status is one the web
 * app's Edit Resi is offered in — the order list's own table
 * (features/orders/rowActions.ts, the selling side: pending, processed, picked —
 * the-seller-edits-the-resi-until-handover), never a second copy of it.
 */
export function canEditReceipt(mark: SystemMark | undefined): boolean {
  if (mark === undefined || !("order" in mark) || mark.order.count !== 1) {
    return false;
  }

  const stage = orderStatusMeta(mark.order.status)?.id;

  return stage !== undefined && rowActionsFor(stage, "selling").some((action) => action.id === "editReceipt");
}
