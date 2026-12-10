import type { PendingList, PendingPart } from "../../features/pending/registry";

// WHAT RETUR CANNOT DO YET — in ONE list (features/pending). The number on a badge is the position in this array.

/** One unwired part of the screen. The id is also its i18n key (`returnList.pending.<id>`). */
export type PendingId = "acceptedDate";

const PARTS: PendingPart<PendingId>[] = [
  // ⚠ THE VALUE IS THROWN AWAY. The date filter offers *Diterima* beside *Menunggu*, named as the tabs (owner,
  // retur-dates-follow-the-tabs), but the list cannot be read by the day a return was accepted yet — so with Diterima picked the window is
  // left out and the list is not narrowed by date at all.
  { id: "acceptedDate", kind: "dropped" },
];

/** What the badges and the summary on Retur read. */
export const RETURNS_PENDING: PendingList<PendingId> = { ns: "returnList", parts: PARTS };
