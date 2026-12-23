import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { daysAgo } from "../../../../.storybook/fixtures";
import { restockNoteByForStory, restockNotesForStory, restockWire } from "../../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../../.storybook/restockWriteScenario";
import { asAdminTeam } from "../../../../.storybook/sessionScenario";
import { userClient } from "../../../api/clients";
import { RestockRequestStatus } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { drawnNotes, notePart, noteTexts } from "../../../features/restock/storyNotes";
import { userEvent } from "../../../lib/userEventStory";
import { At503, SELLING_DETAIL_META, loaded, trailRows } from "./kit";

// RESTOCK SELLING DETAIL — Catatan: the restock's notes as ONE timeline, the NEWEST FIRST until the section's date toggle
// turns it over (a-timeline-reads-newest-first — it replaced the chat order of the-restock-pages-notes-read-like-a-chat),
// with the box to add one under it (a-restocks-notes-are-a-timeline-added-to-never-edited,
// the-restock-pages-notes-sit-above-the-add-box) — no Ubah; on a phone the add is a sheet.
// The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Selling/Inventories/Restock/Detail/Notes",
  ...SELLING_DETAIL_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const BUDI_AT = daysAgo(1);

async function notesSection(canvasElement: HTMLElement) {
  const canvas = await loaded(canvasElement);
  // A phone's Catatan is a tab — picked first.
  const tab = canvas.queryByTestId("restock-detail-tab-note");
  if (tab) await userEvent.click(tab);
  const section = await canvas.findByTestId("restock-detail-note-section");
  await within(section).findByTestId("restock-note-list");

  return { canvas, section };
}

// ONE TIMELINE FOR BOTH TEAMS — each note under its team's badge with its writer and time, the last added on top. The two
// one-note blocks, their Ubah and the stand-in by-line are gone.
export const TheNotesAreOneTimeline: Story = {
  name: "One timeline",
  beforeEach: () =>
    restockNotesForStory(501n, [
      { side: "selling", note: "Untuk promo 10.10", by: 61n, at: daysAgo(2) },
      { side: "warehouse", note: "Kardus penyok di sudut, isi aman", by: 62n, at: BUDI_AT },
    ]),
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await expect(noteTexts(section)).toEqual(["Kardus penyok di sudut, isi aman", "Untuk promo 10.10"]);
    const [warehouse, selling] = drawnNotes(section);
    await expect(warehouse).toHaveAttribute("data-side", "warehouse");
    await expect(selling).toHaveAttribute("data-side", "selling");
    await waitFor(() => expect(notePart(warehouse!, "by")).toHaveTextContent("Budi Santoso"));
    await expect(within(section).queryByRole("button", { name: /^edit$/i })).toBeNull();
    await expect(within(section).getByTestId("restock-note-add")).toBeVisible();
  },
};

// A NOTE KEPT BEFORE ITS WRITER WAS (503, written before 00050) — writer 0 on the timeline, said as that, at the raise's
// time; no stand-in borrowed from the restock's last change any more, and no ⚠ on it.
export const AnOldNotesWriterIsNotRecorded: Story = {
  name: "Writer not recorded",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const { canvas, section } = await notesSection(canvasElement);

    await expect(noteTexts(section)).toEqual(["Stok bulanan"]);
    await expect(notePart(drawnNotes(section)[0]!, "by")).toHaveTextContent("writer not recorded");
    await expect(canvas.queryByTestId("not-implemented-sellingNoteBy")).toBeNull();
  },
};

// THE NOTE'S OWN WRITER, AND ROOT'S BADGE — Budi wrote 501's note yesterday as Root from outside the team: moved onto the
// timeline with his name, his time and the shared badge (an-override-shows-a-platform-badge).
export const ARootNoteIsBadged: Story = {
  name: "Root team badge",
  beforeEach: () => restockNoteByForStory(501n, 62n, BUDI_AT, true),
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    const [note] = drawnNotes(section);

    await waitFor(() => expect(notePart(note!, "by")).toHaveTextContent(/^Budi Santoso/));
    await expect(within(notePart(note!, "by")).getByTestId("root-team-badge")).toBeVisible();
  },
};

// ONE LOOKUP OF THE PEOPLE (the speed audit's "one read twice") — the notes arrive after the restock, and their writer
// here is the raiser the Riwayat has already asked about: the timeline's name lookup is answered by that one, never a
// second UserByIDs for the same person.
let asked: bigint[][] = [];

export const OneLookupOfThePeople: Story = {
  name: "One lookup of the people",
  beforeEach: () => {
    asked = [];
    const real = userClient.userByIDs.bind(userClient);
    const spy = spyOn(userClient, "userByIDs").mockImplementation(async (req, options) => {
      asked.push([...(req.filter?.ids ?? [])]);
      return real(req, options);
    });

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const { canvas, section } = await notesSection(canvasElement);

    await waitFor(() => expect(notePart(drawnNotes(section)[0]!, "by")).toHaveTextContent("Ani Rahayu"));
    await waitFor(() => expect(within(canvas.getByTestId("restock-detail-timeline-section")).getByText("Ani Rahayu")).toBeVisible());
    // Give a late second lookup the time to show.
    await new Promise((r) => setTimeout(r, 300));
    await expect(asked.filter((ids) => ids.length === 1 && ids[0] === 61n)).toHaveLength(1);
  },
};

// THE SELLING TEAM ADDS ON THE PAGE — the box under the timeline: what it sends, the toast, the note on top as Penjual,
// the box empty. The Riwayat gains NO row: the timeline is its own history.
export const TheSellingTeamAddsOnThePage: Story = {
  name: "Add on the page",
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    const trailBefore = trailRows(canvasElement).length;
    const input = within(section).getByTestId("restock-note-add-input");

    await userEvent.type(input, "Urgent ", { delay: 20 });
    const from = restockWriteScenario.writes.length;
    toaster.remove();
    await waitFor(() => expect(screen.queryByText("Note added")).toBeNull());
    await userEvent.click(within(section).getByTestId("restock-note-add-submit"));

    await toastSays("Note added");
    await expect(restockWriteScenario.writes.slice(from)).toEqual([
      { rpc: "RestockRequestNoteAdd", teamId: 12n, requestId: 501n, note: "Urgent" },
    ]);
    await waitFor(() => expect(noteTexts(section)).toEqual(["Urgent", "Untuk promo 10.10"]));
    await expect(drawnNotes(section)[0]).toHaveAttribute("data-side", "selling");
    await expect(input).toHaveValue("");
    await expect(trailRows(canvasElement)).toHaveLength(trailBefore);
  },
};

// …IN ANY STATUS — 503 is accepted: the note lands on top, the restock stays accepted.
export const AnAcceptedRestockTakesANote: Story = {
  name: "Accepted · added",
  render: () => <At503 />,
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await userEvent.type(within(section).getByTestId("restock-note-add-input"), "Sudah lunas", { delay: 10 });
    await userEvent.click(within(section).getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(section)).toEqual(["Sudah lunas", "Stok bulanan"]));
    await expect(restockWire(503n).status).toBe(RestockRequestStatus.ACCEPTED);
  },
};

// A MONITORING TEAM READS — the timeline, no box (the-admin-team-monitors-read-only).
export const AMonitorReadsWithNoBox: Story = {
  name: "Monitoring, no box",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);

    await expect(noteTexts(section)).toEqual(["Untuk promo 10.10"]);
    await expect(within(section).queryByTestId("restock-note-add")).toBeNull();
  },
};

// ON A PHONE THE ADD IS A SHEET (owner: *"edit catatan di mobile tidak bagus"*, a-phone-edits-the-note-in-a-sheet, 🔄 for
// adding) — Tambah Catatan opens a bottom sheet with the textarea focused and Batal | Simpan as two equal halves; nothing
// is typed in the page. Simpan shuts it, and the page reads the new note on top.
export const OnAPhoneTheAddIsASheet: Story = {
  name: "Phone · add in a sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    await expect(within(section).queryByTestId("restock-note-add-input")).toBeNull();

    await userEvent.click(within(section).getByTestId("restock-note-add-open"));
    const sheet = await screen.findByTestId("restock-note-add-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const input = within(sheet).getByTestId("restock-note-add-input");
    await waitFor(() => expect(input).toHaveFocus());
    await expect(within(sheet).getByTestId("restock-note-add-count")).toHaveTextContent("0/1000");

    const cancel = within(sheet).getByTestId("restock-note-add-cancel").getBoundingClientRect();
    const save = within(sheet).getByTestId("restock-note-add-submit").getBoundingClientRect();
    await expect(Math.abs(cancel.width - save.width)).toBeLessThan(2);
    await expect(cancel.width + save.width).toBeGreaterThan(sheet.getBoundingClientRect().width * 0.8);

    await userEvent.type(input, "Urgent", { delay: 30 });
    await userEvent.click(within(sheet).getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull());
    await waitFor(() => expect(noteTexts(section)).toEqual(["Urgent", "Untuk promo 10.10"]));
  },
};

// …and Batal shuts the sheet with nothing added — and the words gone.
export const OnAPhoneBatalAddsNothing: Story = {
  name: "Phone · Batal adds nothing",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const { section } = await notesSection(canvasElement);
    const from = restockWriteScenario.writes.length;

    await userEvent.click(within(section).getByTestId("restock-note-add-open"));
    const sheet = await screen.findByTestId("restock-note-add-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    await userEvent.type(within(sheet).getByTestId("restock-note-add-input"), "lagi", { delay: 30 });
    await userEvent.click(within(sheet).getByTestId("restock-note-add-cancel"));

    await waitFor(() => expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull());
    await expect(noteTexts(section)).toEqual(["Untuk promo 10.10"]);
    await expect(restockWriteScenario.writes.slice(from)).toEqual([]);
  },
};
