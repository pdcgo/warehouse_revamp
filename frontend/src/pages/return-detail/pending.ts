import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT A RETURN'S PAGE CANNOT SHOW YET — in ONE list (features/pending). The number on a badge is the position in this
// array.

/** One unwired part of the page. The id is also its i18n key (`returnDetail.pending.<id>`). */
export type PendingId = "count";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ NOT ON SCREEN. What Terima Retur recorded — each line's good, broken and missing, the racks the good units went
  // onto, the labels printed, the courier's charge — is stored but no read gives it back, so an accepted return's cards
  // and its lines' columns read "—". ReturnLines draws them from its `counts` the day there is one.
  { id: "count", kind: "missing" },
];

/** What the badges and the summary on a return's page read. */
export const RETURN_DETAIL_PENDING: PendingList<PendingId> = { ns: "returnDetail", parts: PARTS };
