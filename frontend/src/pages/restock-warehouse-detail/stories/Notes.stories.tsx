import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { daysAgo } from "../../../../.storybook/fixtures";
import { restockNoteByForStory, restockNotesOf, restockWire } from "../../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../../.storybook/restockWriteScenario";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { RestockNoteSide, RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { drawnNotes, notePart, noteTexts } from "../../../features/restock/storyNotes";
import { userEvent } from "../../../lib/userEventStory";
import { At503, WAREHOUSE_DETAIL_META, loaded } from "./kit";

// RESTOCK WAREHOUSE DETAIL — Catatan: the restock's notes as ONE timeline, the NEWEST FIRST until the section's date
// toggle turns it over (a-timeline-reads-newest-first — it replaced the-restock-pages-notes-read-like-a-chat's chat order),
// the box under them; this warehouse ADDS its own, badged Gudang,
// and edits none (a-restocks-notes-are-a-timeline-added-to-never-edited, 🔄 on the-warehouse-writes-its-own-note). The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Detail/Notes",
  ...WAREHOUSE_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function notesSection(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  const section = canvas.getByTestId("restock-detail-note-section");
  await within(section).findByTestId("restock-note-list");

  return { canvas, section };
}

// THE WAREHOUSE ADDS AS GUDANG — the same box as the selling team's; the add is scoped to this warehouse, so the server
// badges it Gudang, and it lands on top, over the selling team's note. No Ubah on either.
export const TheWarehouseAddsAsGudang: Story = {
  name: "Add as Gudang",
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await expect(within(section).queryByRole("button", { name: /^edit$/i })).toBeNull();
    await userEvent.type(within(section).getByTestId("restock-note-add-input"), "Dus penyok di sudut", { delay: 20 });
    const from = restockWriteScenario.writes.length;
    toaster.remove();
    await waitFor(() => expect(screen.queryByText("Note added")).toBeNull());
    await userEvent.click(within(section).getByTestId("restock-note-add-submit"));

    await toastSays("Note added");
    await expect(restockWriteScenario.writes.slice(from)).toEqual([
      { rpc: "RestockRequestNoteAdd", teamId: 11n, requestId: 501n, note: "Dus penyok di sudut" },
    ]);
    await waitFor(() => expect(noteTexts(section)).toEqual(["Dus penyok di sudut", "Untuk promo 10.10"]));
    const [own, selling] = drawnNotes(section);
    await expect(own).toHaveAttribute("data-side", "warehouse");
    await expect(within(notePart(own!, "side")).getByTestId(`team-type-badge-${TeamType.WAREHOUSE}`)).toBeVisible();
    await expect(selling).toHaveAttribute("data-side", "selling");
    // The data the warehouse was served says the same: the stub kept it on the warehouse's side.
    await expect(restockNotesOf(501n)[0]?.side).toBe(RestockNoteSide.WAREHOUSE);
  },
};

// THE NOTES FIRST, THE BOX UNDER THEM (owner, 2026-12-16: *"catatan restok taruh di atas tambah catatannya"*,
// the-restock-pages-notes-sit-above-the-add-box) — the timeline, then the box and its Tambah Catatan. The newest first
// (a-timeline-reads-newest-first): a note added lands on top. The section's toggle turns it over — the oldest first, as a
// chat, a note added then at the list's foot, right over the box.
export const TheNotesSitAboveTheAddBox: Story = {
  name: "Notes above the add box",
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    const above = (a: HTMLElement, b: HTMLElement) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

    await expect(within(section).getByTestId("restock-note-timeline")).toHaveAttribute("data-add-at", "bottom");
    await expect(within(section).getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "newest-first");
    await expect(above(within(section).getByTestId("restock-note-list"), within(section).getByTestId("restock-note-add"))).toBe(true);
    await expect(
      within(section).getByTestId("restock-note-list").getBoundingClientRect().bottom,
    ).toBeLessThanOrEqual(within(section).getByTestId("restock-note-add-input").getBoundingClientRect().top);

    await userEvent.type(within(section).getByTestId("restock-note-add-input"), "Dus penyok di sudut", { delay: 20 });
    await userEvent.click(within(section).getByTestId("restock-note-add-submit"));
    await waitFor(() => expect(noteTexts(section)).toEqual(["Dus penyok di sudut", "Untuk promo 10.10"]));
    await expect(above(within(section).getByTestId("restock-note-list"), within(section).getByTestId("restock-note-add"))).toBe(true);

    // Turned over: the oldest first, the box still under them.
    await userEvent.click(canvasElement.querySelector<HTMLElement>("[data-testid='restock-detail-note-sort']")!);
    await waitFor(() => expect(within(section).getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "oldest-first"));
    await expect(noteTexts(section)).toEqual(["Untuk promo 10.10", "Dus penyok di sudut"]);
    await expect(within(section).getByTestId("restock-note-timeline")).toHaveAttribute("data-add-at", "bottom");
  },
};

// THE SELLING TEAM'S NOTE IS READ HERE WITH ITS OWN WRITER — Budi wrote it yesterday, after Ani raised the restock: the
// warehouse reads Budi and when, under the selling team's badge.
const BUDI_AT = daysAgo(1);

export const TheSellingNoteIsReadWithItsWriter: Story = {
  name: "Selling team's note, read",
  beforeEach: () => restockNoteByForStory(501n, 62n, BUDI_AT),
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    const [note] = drawnNotes(section);

    await expect(note).toHaveAttribute("data-side", "selling");
    await waitFor(() => expect(notePart(note!, "by")).toHaveTextContent("Budi Santoso"));
    await expect(notePart(note!, "text")).toHaveTextContent("Untuk promo 10.10");
  },
};

// …IN ANY STATUS: from which status the warehouse may write is not decided, so nothing refuses one — an accepted restock
// takes the warehouse's note on top, and stays accepted.
export const AnAcceptedRestockTakesTheWarehousesNote: Story = {
  name: "Accepted · added",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await userEvent.type(within(section).getByTestId("restock-note-add-input"), "Rusak 2, sudah difoto", { delay: 20 });
    await userEvent.click(within(section).getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(section)).toEqual(["Rusak 2, sudah difoto", "Stok bulanan"]));
    await expect(drawnNotes(section)[0]).toHaveAttribute("data-side", "warehouse");
    await expect(restockWire(503n).status).toBe(RestockRequestStatus.ACCEPTED);
  },
};

// A MONITORING TEAM READS THE WAREHOUSE'S RESTOCK — the timeline, no box: the gate of the warehouse note's Ubah, moved.
export const AMonitorReadsWithNoBox: Story = {
  name: "Monitoring, no box",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await expect(noteTexts(section)).toEqual(["Untuk promo 10.10"]);
    await expect(within(section).queryByTestId("restock-note-add")).toBeNull();
  },
};
