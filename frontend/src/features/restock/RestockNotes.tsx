import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import type { DateOrder } from "../../components/chrome/DateSortToggle";
import { RestockNoteTimeline } from "./RestockNoteTimeline";

// A RESTOCK PAGE'S CATATAN SECTION — the restock's notes as ONE timeline with the box to add one UNDER it
// (a-restocks-notes-are-a-timeline-added-to-never-edited; the box moved below the notes by
// the-restock-pages-notes-sit-above-the-add-box — owner, 2026-12-16),
// in the date order the section's toggle picks — the newest first until it is turned over (owner, 2026-12-21; it used to
// read like a chat, the-restock-pages-notes-read-like-a-chat).
// The same on the selling team's page and the receiving warehouse's: each adds on its own team's side, which the server
// works out from the team the page is read as — so the page says nothing about whose page it is. Nothing is edited any
// more: the two one-note blocks, their Ubah and the stand-in by-line are gone. On a phone the add opens a bottom sheet
// (a-phone-edits-the-note-in-a-sheet).
//
// `fill` — a phone's Catatan tab: the notes in a card, Tambah Catatan at the foot of the screen
// (a-phones-tab-button-sits-at-the-foot).
export function RestockNotes({
  request,
  teamId,
  fill,
  atFoot,
  order = "newest",
}: {
  request: RestockRequest;
  teamId: bigint;
  /** The notes' date order — the section's toggle (DateSortToggle). */
  order?: DateOrder;
  fill?: boolean;
  /** With `fill`, on a page with no tab bar: the button a size up, held at the foot of the screen. */
  atFoot?: boolean;
}) {
  return <RestockNoteTimeline teamId={teamId} requestId={request.id} addBelow fill={fill} atFoot={atFoot} order={order} />;
}
