import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { daysAgo } from "../../../../.storybook/fixtures";
import { restockWarehouseNoteForStory, restockWire } from "../../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../../.storybook/restockWriteScenario";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { layerHears } from "../../../components/chrome/layerStory";
import { menuHearsOutside } from "../../../components/chrome/rowMenuStory";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { drawnNotes, notePart, noteTexts } from "../../../features/restock/storyNotes";
import { userEvent } from "../../../lib/userEventStory";
import { SELLING_META, loaded, menuOf } from "./kit";

// RESTOCK SELLING — Catatan from the row (the-list-opens-the-notes-in-a-dialog): the restock's notes as ONE timeline read
// as the restock pages' Catatan — oldest first, the box to add one UNDER them, no Tutup (the-list-notes-dialog-adds-under-
// its-notes) — never edited (a-restocks-notes-are-a-timeline-added-to-never-edited).
// The page's stories are grouped by the part of the screen they are about (stories-are-grouped-by-the-part-of-the-screen);
// what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/List/Notes",
  ...SELLING_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function openNotes(canvas: Awaited<ReturnType<typeof loaded>>, id: number) {
  await menuOf(canvas, id);
  await userEvent.click(screen.getByTestId(`restock-action-notes-${id}`));
  const dialog = await screen.findByTestId("restock-notes-dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  await within(dialog).findByTestId("restock-note-timeline");
  // Handed back once it holds the focus and hears a click outside — one clicked before is not heard, and the popup
  // stays open whatever was typed (#382).
  await layerHears(dialog);

  return dialog;
}

// CATATAN FROM THE ROW — the title, the restock's reference, the timeline with the box under it, and no Tutup: the × closes
// it. What is typed survives a click outside; the add lands at the foot, right over the box, the box empties, and the popup
// stays open. The row does not open behind it.
export const NotesOpenFromTheRowAndAdd: Story = {
  name: "Open and add",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openNotes(canvas, 501);

    await expect(await within(dialog).findByTestId("restock-notes-reference")).toHaveTextContent("INV/2026/10/1001");
    await within(dialog).findByTestId("restock-note-list");
    await expect(noteTexts(dialog)).toEqual(["Untuk promo 10.10"]);
    await waitFor(() => expect(notePart(drawnNotes(dialog)[0]!, "by")).toHaveTextContent("Ani Rahayu"));
    // Nothing is edited any more — no Ubah on any note.
    await expect(within(dialog).queryByRole("button", { name: /^edit$/i })).toBeNull();
    await expect(within(dialog).queryByTestId("restock-notes-close")).toBeNull();
    await expect(within(dialog).getByTestId("restock-note-timeline")).toHaveAttribute("data-add-at", "bottom");

    // WHAT IS TYPED IS NOT THROWN AWAY by a click outside.
    const input = within(dialog).getByTestId("restock-note-add-input");
    await userEvent.type(input, "Urgent", { delay: 20 });
    await userEvent.click(dialog.parentElement!);
    // The click is judged a frame after it (zag's deferred outside check, reading `closeOnInteractOutside` then): wait
    // those frames, so the refusal is read — not a moment the check has not run yet (#382; was a 300 ms sleep).
    await menuHearsOutside();
    await expect(screen.getByTestId("restock-notes-dialog")).toBeVisible();
    // Not closing either — a closing popup is still drawn while it fades.
    await expect(screen.getByTestId("restock-notes-dialog")).toHaveAttribute("data-state", "open");
    await expect(input).toHaveValue("Urgent");

    const from = restockWriteScenario.writes.length;
    // A toast an earlier story left up would read as this add's — clear them first.
    toaster.remove();
    await waitFor(() => expect(screen.queryByText("Note added")).toBeNull());
    await userEvent.click(within(dialog).getByTestId("restock-note-add-submit"));

    await toastSays("Note added");
    await expect(restockWriteScenario.writes.slice(from)).toEqual([
      { rpc: "RestockRequestNoteAdd", teamId: 12n, requestId: 501n, note: "Urgent" },
    ]);
    // ADDING DOES NOT CLOSE IT — the new note at the foot, the box empty.
    await waitFor(() => expect(noteTexts(dialog)).toEqual(["Untuk promo 10.10", "Urgent"]));
    await expect(within(dialog).getByTestId("restock-note-add-input")).toHaveValue("");
    await expect(screen.getByTestId("restock-notes-dialog")).toBeVisible();
    await expect(canvas.queryByTestId("at-restock-detail")).toBeNull();
  },
};

// …with NOTHING typed, a click outside closes it, as any dialog.
export const AnEmptyBoxClosesOnAClickOutside: Story = {
  name: "Click outside, nothing typed",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openNotes(canvas, 501);

    await userEvent.click(dialog.parentElement!);
    await waitFor(() => expect(screen.queryByTestId("restock-notes-dialog")).toBeNull(), { timeout: 5000 });
  },
};

// MONITORING KEEPS WHAT ONLY READS (monitoring-keeps-what-only-reads) — the admin team reading this team: the row's ⋯ is
// Catatan alone (the-admin-team-monitors-read-only), and the notes are read with no box.
export const MonitoringReadsTheNotes: Story = {
  name: "Monitoring, read only",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(await menuOf(canvas, 501)).toEqual(["restock-action-notes-501"]);
    await userEvent.click(screen.getByTestId("restock-action-notes-501"));
    const dialog = await screen.findByTestId("restock-notes-dialog");
    await within(dialog).findByTestId("restock-note-list");

    await expect(noteTexts(dialog)).toEqual(["Untuk promo 10.10"]);
    await expect(within(dialog).queryByTestId("restock-note-add")).toBeNull();
    await expect(within(dialog).queryByTestId("restock-note-add-open")).toBeNull();
  },
};

// …ON A PHONE (a-phones-restock-acts-are-drawers) — a hold on the card, Catatan, and the notes are a drawer from the
// bottom; it is already its own surface, so the box adds where it is, not in a sheet stacked on top.
export const OnAPhoneThePopupAddsInPlace: Story = {
  name: "Phone · add in place",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openNotes(canvas, 501);

    const input = await within(dialog).findByTestId("restock-note-add-input");
    await expect(within(dialog).queryByTestId("restock-note-add-open")).toBeNull();
    await userEvent.type(input, "Cek resi", { delay: 20 });
    await userEvent.click(within(dialog).getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(dialog).at(-1)).toBe("Cek resi"));
    // A drawer from the bottom — its foot on the screen's foot.
    await expect(Math.abs(dialog.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1);
    await expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull();
  },
};

// A NOTE IS ADDED IN ANY STATUS (the-note-is-edited-in-any-status, 🔄 for adding) — 503 is accepted: the note lands at
// the foot and the restock is still accepted. Its first note was kept before its writer was: said, never invented.
export const AnAcceptedRestockTakesANote: Story = {
  name: "Accepted · added",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openNotes(canvas, 503);
    await within(dialog).findByTestId("restock-note-list");

    await expect(notePart(drawnNotes(dialog)[0]!, "by")).toHaveTextContent("writer not recorded");
    await userEvent.type(within(dialog).getByTestId("restock-note-add-input"), "Dicek ulang di gudang", { delay: null });
    await userEvent.click(within(dialog).getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(dialog)).toEqual(["Stok bulanan", "Dicek ulang di gudang"]));
    await expect(restockWire(503n).status).toBe(RestockRequestStatus.ACCEPTED);
  },
};

// THE WAREHOUSE'S NOTES ARE READ IN THE SAME TIMELINE — under the warehouse's badge, with who and when; never written from
// the selling team's popup (its add is the selling team's own, badged Penjual by the server).
const BUDI_AT = daysAgo(1);

export const TheWarehousesNoteIsReadInThePopup: Story = {
  name: "Warehouse's note, read",
  beforeEach: () => restockWarehouseNoteForStory(501n, "Kardus penyok di sudut, isi aman", 62n, BUDI_AT),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const dialog = await openNotes(canvas, 501);
    await within(dialog).findByTestId("restock-note-list");

    await expect(noteTexts(dialog)).toEqual(["Untuk promo 10.10", "Kardus penyok di sudut, isi aman"]);
    const [selling, warehouse] = drawnNotes(dialog);
    await expect(warehouse).toHaveAttribute("data-side", "warehouse");
    await expect(selling).toHaveAttribute("data-side", "selling");
    await waitFor(() => expect(notePart(warehouse!, "by")).toHaveTextContent("Budi Santoso"));
  },
};
