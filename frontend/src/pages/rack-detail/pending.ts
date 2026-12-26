import type { PendingList, PendingPart } from "../../features/pending/registry";

// What Rack detail admits it cannot do yet.
//
// The number on a badge is the position in this list. The count lock left it on 2026-11-04, when it was found built
// (RackStockLine.counting, a-lock-stops-sales-and-cancels-too).

/** One unwired part of the page. The id is also its i18n key (`racks.detail.pending.<id>`). */
export type RackDetailPendingId = "record";

const PARTS: PendingPart<RackDetailPendingId>[] = [
  // ⚠ NOT ON SCREEN. A movement comes with no word of the restock, order or transfer behind it, so Riwayat says what
  // happened and not which record did it. The rows name and open it the day they carry one (MovementRow.record).
  { id: "record", kind: "missing" },
];

export const RACK_DETAIL_PENDING: PendingList<RackDetailPendingId> = {
  ns: "racks.detail",
  parts: PARTS,
};
