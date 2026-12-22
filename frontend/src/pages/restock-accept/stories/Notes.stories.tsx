import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { daysAgo } from "../../../../.storybook/fixtures";
import { restockNotesForStory } from "../../../../.storybook/restockStub";
import { drawnNotes, notePart, noteTexts } from "../../../features/restock/storyNotes";
import { ACCEPT_META, AtArrived, AtOngoing, loaded } from "./kit";

// RESTOCK ACCEPT — the summary's notes: the restock's ONE timeline, the last added on top, READ by the person at the door
// with no box to add one (a-restocks-notes-are-a-timeline-added-to-never-edited — Terima reads it). It replaced the
// selling team's single note line. The page's stories are grouped by the part of the screen they are about
// (stories-are-grouped-by-the-part-of-the-screen); what they share is ./kit.tsx.

const meta = {
  title: "Pages/Warehouse/Inventories/Restock/Accept/Notes",
  ...ACCEPT_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// BOTH TEAMS' NOTES, READ — the warehouse's own note over the selling team's, each under its badge, its writer named.
export const TerimaReadsTheTimeline: Story = {
  name: "Read, no box",
  render: () => <AtArrived />,
  beforeEach: () =>
    restockNotesForStory(502n, [
      { side: "selling", note: "Bonus 2 dari supplier", by: 61n, at: daysAgo(3) },
      { side: "warehouse", note: "Kardus basah di bawah", by: 62n, at: daysAgo(1) },
    ]),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const notes = canvas.getByTestId("accept-notes");
    await within(notes).findByTestId("restock-note-list");

    await expect(noteTexts(notes)).toEqual(["Kardus basah di bawah", "Bonus 2 dari supplier"]);
    const [warehouse, selling] = drawnNotes(notes);
    await expect(warehouse).toHaveAttribute("data-side", "warehouse");
    await expect(selling).toHaveAttribute("data-side", "selling");
    await expect(notePart(selling!, "by")).toHaveTextContent("Ani Rahayu");
    // Terima reads; nothing is added here.
    await expect(within(notes).queryByTestId("restock-note-add")).toBeNull();
    await expect(within(notes).queryByTestId("restock-note-add-open")).toBeNull();
    // A card of their own, after the parcel's and not inside it (the-accept-notes-are-a-card-of-their-own).
    const parcel = canvas.getByTestId("accept-parcel");
    await expect(within(parcel).queryByTestId("accept-notes")).toBeNull();
    await expect(within(parcel).queryByTestId("restock-note-list")).toBeNull();
    await expect(parcel.compareDocumentPosition(notes) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

// A RESTOCK STILL ON ITS WAY, counted in at the door: its one note (the raise's) is read the same way.
export const TheRaisesNoteIsRead: Story = {
  name: "The raise's note",
  render: () => <AtOngoing />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const notes = canvas.getByTestId("accept-notes");
    await within(notes).findByTestId("restock-note-list");

    await expect(noteTexts(notes)).toEqual(["Untuk promo 10.10"]);
    await expect(within(notes).queryByTestId("restock-note-add")).toBeNull();
  },
};

// NONE YET — said, with no box under it.
export const NoNotesYet: Story = {
  name: "None yet",
  render: () => <AtArrived />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const notes = canvas.getByTestId("accept-notes");

    await expect(await within(notes).findByTestId("restock-note-empty")).toHaveTextContent("No notes yet.");
    await expect(within(notes).queryByTestId("restock-note-add")).toBeNull();
  },
};
