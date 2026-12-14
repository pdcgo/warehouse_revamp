import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { RestockNoteTimeline } from "./RestockNoteTimeline";

// A RESTOCK PAGE'S CATATAN SECTION — the restock's notes as ONE timeline, the last added on top, with the box to add one
// over it (a-restocks-notes-are-a-timeline-added-to-never-edited). The same on the selling team's page and the receiving
// warehouse's: each adds on its own team's side, which the server works out from the team the page is read as — so the
// page says nothing about whose page it is. Nothing is edited any more: the two one-note blocks, their Ubah and the
// stand-in by-line are gone. On a phone the add opens a bottom sheet (a-phone-edits-the-note-in-a-sheet).
export function RestockNotes({ request, teamId }: { request: RestockRequest; teamId: bigint }) {
  return <RestockNoteTimeline teamId={teamId} requestId={request.id} />;
}
