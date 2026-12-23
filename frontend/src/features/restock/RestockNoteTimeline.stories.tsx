import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { daysAgo } from "../../../.storybook/fixtures";
import { asTeam } from "../../../.storybook/pageStory";
import { refuseNoteAddForStory, restockNotesForStory, restockNotesOf, restockWire } from "../../../.storybook/restockStub";
import { restockWriteScenario } from "../../../.storybook/restockWriteScenario";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { RestockNoteSide, RestockRequestStatus } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { toaster } from "../../components/feedback/Toaster";
import { toastSays } from "../../components/feedback/toastStory";
import { formatUnixDateTimeLong, formatUnixDateTimeShort } from "../../lib/datetime";
import { userEvent } from "../../lib/userEventStory";
import { RestockNoteTimeline, description } from "./RestockNoteTimeline";
import { drawnNotes, notePart, noteTexts } from "./storyNotes";

// A RESTOCK'S NOTES AS ONE TIMELINE, ADDED TO AND NEVER EDITED (a-restocks-notes-are-a-timeline-added-to-never-edited) —
// the component the list's ⋯ Catatan popup, both restock pages' Catatan section and Terima's summary draw. READING first
// (the order, the badges, the writers, the empty and failed reads, the pager, who reads with no box), then ADDING (the
// box, what it sends, its refusals, the phone's sheet).
const meta = {
  title: "Features/Restock/RestockNoteTimeline",
  component: RestockNoteTimeline,
  parameters: { signedIn: true, docs: { description: { component: description } } },
  // 501 is raised by team 12 (Penjual) to warehouse 11 (Gudang); the reader here is the raising team.
  args: { teamId: 12n, requestId: 501n },
  beforeEach: () => {
    asTeam(12n)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta<typeof RestockNoteTimeline>;

export default meta;
type Story = StoryObj<typeof meta>;

const RAISED = daysAgo(2);
const NOTED = daysAgo(1);
const SELLING_BADGE = `team-type-badge-${TeamType.SELLING}`;
const WAREHOUSE_BADGE = `team-type-badge-${TeamType.WAREHOUSE}`;

// ── READING ──────────────────────────────────────────────────────────────────────────────────────────────────────────

// THE LAST ADDED ON TOP (owner: *"sorted by last inserted"*) — both teams' notes in one timeline, each under its team's
// badge, with its writer and its time in WIB (the canvas is wide: the date spelled out); the words as typed. Nobody edits one: no Ubah anywhere.
export const TheLastAddedIsOnTop: Story = {
  name: "Read · last added on top",
  beforeEach: () =>
    restockNotesForStory(501n, [
      { side: "selling", note: "Untuk promo 10.10", by: 61n, at: RAISED },
      { side: "warehouse", note: "Kardus penyok di sudut, isi aman", by: 62n, at: NOTED },
      { side: "selling", note: "Tolong dicek\nlagi besok", by: 61n, at: NOTED + 600n },
    ]),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    await expect(noteTexts(canvasElement)).toEqual(["Tolong dicek\nlagi besok", "Kardus penyok di sudut, isi aman", "Untuk promo 10.10"]);
    const [top, warehouse, first] = drawnNotes(canvasElement);
    await expect(top).toHaveAttribute("data-side", "selling");
    await expect(within(notePart(top!, "side")).getByTestId(SELLING_BADGE)).toBeVisible();
    await expect(warehouse).toHaveAttribute("data-side", "warehouse");
    await expect(within(notePart(warehouse!, "side")).getByTestId(WAREHOUSE_BADGE)).toBeVisible();
    // A line break stays one.
    await expect(getComputedStyle(notePart(top!, "text")).whiteSpace).toBe("pre-wrap");
    await waitFor(() => expect(notePart(warehouse!, "by")).toHaveTextContent("Budi Santoso"));
    await expect(notePart(first!, "by")).toHaveTextContent("Ani Rahayu");
    await expect(notePart(warehouse!, "at")).toHaveTextContent(formatUnixDateTimeLong(NOTED));
    await expect(notePart(first!, "at")).toHaveTextContent(formatUnixDateTimeLong(RAISED));
    await expect(canvas.queryByRole("button", { name: /^edit$/i })).toBeNull();
    // Three fit one page: no pager (a-short-section-hides-its-pager).
    await expect(canvas.queryByTestId("restock-note-pager")).toBeNull();
  },
};

// ROOT OR THE SYSTEM ADMINISTRATOR adding from outside the team is said beside the name (an-override-shows-a-platform-badge).
export const ARootNoteIsBadged: Story = {
  name: "Read · Root team badge",
  beforeEach: () =>
    restockNotesForStory(501n, [
      { side: "selling", note: "Untuk promo 10.10", by: 61n, at: RAISED },
      { side: "warehouse", note: "Dicek oleh tim pusat", by: 62n, at: NOTED, isOverride: true },
    ]),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("restock-note-list");
    const [root, own] = drawnNotes(canvasElement);

    await waitFor(() => expect(notePart(root!, "by")).toHaveTextContent(/^Budi Santoso/));
    await expect(within(notePart(root!, "by")).getByTestId("root-team-badge")).toBeVisible();
    await expect(within(notePart(own!, "by")).queryByTestId("root-team-badge")).toBeNull();
  },
};

// A NOTE KEPT BEFORE ITS WRITER WAS (writer 0, 00050) is said as that — never a person invented for it.
export const AnUnrecordedWriterIsSaid: Story = {
  name: "Read · writer not recorded",
  beforeEach: () => restockNotesForStory(501n, [{ side: "selling", note: "Stok bulanan", by: 0n, at: RAISED }]),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("restock-note-list");
    const [note] = drawnNotes(canvasElement);

    await expect(notePart(note!, "by")).toHaveTextContent("writer not recorded");
    await expect(notePart(note!, "at")).toHaveTextContent(formatUnixDateTimeLong(RAISED));
  },
};

// NONE YET — said, and the box is still there to add the first.
export const NoNotesYet: Story = {
  name: "Read · none yet",
  args: { requestId: 502n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("restock-note-empty")).toHaveTextContent("No notes yet.");
    await expect(canvas.queryByTestId("restock-note-list")).toBeNull();
    await expect(canvas.getByTestId("restock-note-add")).toBeVisible();
  },
};

// A READ THE SERVER REFUSES says why, in the app's error colour — never an empty timeline that reads as "no notes". Team
// 13 is neither 501's raising team nor its warehouse.
export const ARefusedReadSaysWhy: Story = {
  name: "Read · refused",
  args: { teamId: 13n },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("restock-note-error")).toHaveTextContent(/not found/i);
    await expect(canvas.queryByTestId("restock-note-empty")).toBeNull();
  },
};

// FIVE FIT ONE PAGE (owner: "make note limit 5") — five notes, no pager (a-short-section-hides-its-pager).
export const FiveFitOnePage: Story = {
  name: "Read · five fit one page",
  beforeEach: () =>
    restockNotesForStory(
      501n,
      Array.from({ length: 5 }, (_, i) => ({
        side: "selling" as const,
        note: `Catatan ke-${i + 1}`,
        by: 61n,
        at: RAISED + BigInt(i * 60),
      })),
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    await waitFor(() => expect(noteTexts(canvasElement)).toHaveLength(5));
    await expect(canvas.queryByTestId("restock-note-pager")).toBeNull();
  },
};

// MORE THAN A PAGE (HARD RULE 9) — five a page (owner: "make note limit 5"): the newest five, then › opens the next five
// and the last two, ‹ goes back; a timeline that fits has none.
export const MorePagesGrow: Story = {
  name: "Read · more pages",
  beforeEach: () =>
    restockNotesForStory(
      501n,
      Array.from({ length: 12 }, (_, i) => ({
        side: i % 2 === 0 ? ("selling" as const) : ("warehouse" as const),
        note: `Catatan ke-${i + 1}`,
        by: 61n,
        at: RAISED + BigInt(i * 60),
      })),
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    const page = (from: number, to: number) =>
      Array.from({ length: from - to + 1 }, (_, i) => `Catatan ke-${from - i}`);
    await expect(noteTexts(canvasElement)).toEqual(page(12, 8));
    await userEvent.click(canvas.getByTestId("restock-note-pager-next"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(page(7, 3)));
    await userEvent.click(canvas.getByTestId("restock-note-pager-next"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(["Catatan ke-2", "Catatan ke-1"]));
    await userEvent.click(canvas.getByTestId("restock-note-pager-prev"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(page(7, 3)));
  },
};

// A RESTOCK PAGE READS LIKE A CHAT (`addBelow`, owner: *"catatannya bisa ascending?"*,
// the-restock-pages-notes-read-like-a-chat) — the same twelve notes: page 1 is still the newest five, but drawn OLDEST
// FIRST, the newest at the foot right over the box; the pager sits over the list, and › goes back to older ones.
export const ARestockPageReadsLikeAChat: Story = {
  name: "Read · a restock page, like a chat",
  args: { addBelow: true },
  beforeEach: () =>
    restockNotesForStory(
      501n,
      Array.from({ length: 12 }, (_, i) => ({
        side: i % 2 === 0 ? ("selling" as const) : ("warehouse" as const),
        note: `Catatan ke-${i + 1}`,
        by: 61n,
        at: RAISED + BigInt(i * 60),
      })),
    ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    const before = (a: HTMLElement, b: HTMLElement) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    const page = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => `Catatan ke-${from + i}`);

    await expect(canvas.getByTestId("restock-note-timeline")).toHaveAttribute("data-order", "oldest-first");
    await expect(noteTexts(canvasElement)).toEqual(page(8, 12));
    // The pager over the list, the list over the box.
    await expect(before(canvas.getByTestId("restock-note-pager"), canvas.getByTestId("restock-note-list"))).toBe(true);
    await expect(before(canvas.getByTestId("restock-note-list"), canvas.getByTestId("restock-note-add"))).toBe(true);

    await userEvent.click(canvas.getByTestId("restock-note-pager-next"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(page(3, 7)));
    await userEvent.click(canvas.getByTestId("restock-note-pager-next"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(["Catatan ke-1", "Catatan ke-2"]));

    // A note added is the newest: back to page 1, at its foot.
    await userEvent.type(canvas.getByTestId("restock-note-add-input"), "Catatan baru", { delay: 20 });
    await userEvent.click(canvas.getByTestId("restock-note-add-submit"));
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual([...page(9, 12), "Catatan baru"]));
  },
};

/** A theme token's colour as the browser computes it. */
function tokenColour(token: string): string {
  const probe = document.createElement("span");
  probe.style.color = `var(--chakra-colors-${token.replace(".", "-")})`;
  document.body.appendChild(probe);
  const colour = getComputedStyle(probe).color;
  probe.remove();
  return colour;
}

// A NOTE AS THE OWNER DREW IT (owner, 2026-12-16: *"untuk yang catatan ada card dengan background abu-abu untuk isi
// catatannya"*, then *"… masih badge seperti sebelumnya dan masuk di dalam card abu-abu catatan"*,
// a-note-is-a-grey-card-under-its-date-and-writer) — its date and writer first (TimelineHead), then a grey card holding the
// words and, under them, the team's badge. The story's canvas is wide: the date is spelled out, the writer right after it.
export const ANoteIsAGreyCard: Story = {
  name: "Read · a note is a grey card",
  args: { readOnly: true },
  beforeEach: () =>
    restockNotesForStory(501n, [{ side: "warehouse", note: "Kardus penyok di sudut, isi aman", by: 62n, at: NOTED }]),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("restock-note-list");
    const [note] = drawnNotes(canvasElement);
    const part = (name: string) => note!.querySelector<HTMLElement>(`[data-testid="${note!.dataset.testid}-${name}"]`)!;
    const box = (el: HTMLElement) => el.getBoundingClientRect();

    // The head: the date, then the writer right after it.
    await expect(part("head")).toHaveAttribute("data-wide", "true");
    await expect(notePart(note!, "at")).toHaveTextContent(/^\d{1,2} [A-Z][a-z]+ \d{4} \d{2}:\d{2}$/);
    await waitFor(() => expect(notePart(note!, "by")).toHaveTextContent(/^Budi Santoso$/));
    await expect(box(notePart(note!, "by")).left - box(notePart(note!, "at")).right).toBeLessThanOrEqual(16);

    // Under it, the grey card: the words, then the team's badge — both inside the card.
    const card = part("card");
    await expect(getComputedStyle(card).backgroundColor).toBe(tokenColour("bg.muted"));
    await expect(box(card).top).toBeGreaterThanOrEqual(box(part("head")).bottom);
    await expect(card).toContainElement(notePart(note!, "text"));
    await expect(card).toContainElement(notePart(note!, "side"));
    await expect(within(notePart(note!, "side")).getByTestId(WAREHOUSE_BADGE)).toBeVisible();
    await expect(box(notePart(note!, "side")).top).toBeGreaterThanOrEqual(box(notePart(note!, "text")).bottom);
  },
};

// A POPUP OR A PHONE IS NARROW — the short date, the writer at the far right of the line.
export const ANarrowNoteHasTheShortDate: Story = {
  name: "Read · narrow, the short date",
  args: { readOnly: true },
  globals: { viewport: { value: "mobile1" } },
  beforeEach: () =>
    restockNotesForStory(501n, [{ side: "selling", note: "Untuk promo 10.10", by: 61n, at: NOTED }]),
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByTestId("restock-note-list");
    const [note] = drawnNotes(canvasElement);
    const head = note!.querySelector<HTMLElement>(`[data-testid="${note!.dataset.testid}-head"]`)!;

    await expect(head).toHaveAttribute("data-wide", "false");
    await expect(notePart(note!, "at")).toHaveTextContent(formatUnixDateTimeShort(NOTED));
    await waitFor(() => expect(notePart(note!, "by")).toHaveTextContent("Ani Rahayu"));
    await expect(Math.abs(head.getBoundingClientRect().right - notePart(note!, "by").getBoundingClientRect().right)).toBeLessThan(1.5);
  },
};

// TERIMA READS, NEVER ADDS (`readOnly`) — the timeline alone.
export const ReadOnlyHasNoBox: Story = {
  name: "Read · read-only",
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    await expect(noteTexts(canvasElement)).toEqual(["Untuk promo 10.10"]);
    await expect(canvas.queryByTestId("restock-note-add")).toBeNull();
    await expect(canvas.queryByTestId("restock-note-add-open")).toBeNull();
  },
};

// A MONITORING TEAM READS (the-admin-team-monitors-read-only, monitoring-keeps-what-only-reads) — the timeline, and no box:
// the gate today's Ubah had, moved here. Its allowed side is every adding story below.
export const AMonitorHasNoBox: Story = {
  name: "Read · monitoring, no box",
  beforeEach: () => asAdminTeam()(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    await expect(noteTexts(canvasElement)).toEqual(["Untuk promo 10.10"]);
    await expect(canvas.queryByTestId("restock-note-add")).toBeNull();
    await expect(canvas.queryByTestId("restock-note-add-input")).toBeNull();
  },
};

// ── ADDING ───────────────────────────────────────────────────────────────────────────────────────────────────────────

// AN ADD LANDS ON TOP AND THE BOX EMPTIES — the example in the box, its count, Tambah Catatan off while blank; the add
// sends the team, the restock and the TRIMMED words, the server badges it the raising team's (Penjual), a toast says so,
// and the timeline is read again with the new note on top. Nothing else of the restock moves — no trail row either.
export const AnAddLandsOnTop: Story = {
  name: "Add · lands on top",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    const input = canvas.getByTestId("restock-note-add-input");
    const add = canvas.getByTestId("restock-note-add-submit");

    await expect(input).toHaveAttribute("placeholder", expect.stringMatching(/^Example: /));
    await expect(input).toHaveAttribute("maxlength", "1000");
    await expect(canvas.getByTestId("restock-note-add-count")).toHaveTextContent("0/1000");
    await expect(add).toBeDisabled();

    await userEvent.type(input, "  Kardus penyok di sudut  ", { delay: 10 });
    await expect(canvas.getByTestId("restock-note-add-count")).toHaveTextContent("26/1000");
    await expect(add).toBeEnabled();
    const from = restockWriteScenario.writes.length;
    // A toast an earlier story left up would read as this add's — clear them first.
    toaster.remove();
    await waitFor(() => expect(screen.queryByText("Note added")).toBeNull());
    await userEvent.click(add);

    await toastSays("Note added");
    await expect(restockWriteScenario.writes.slice(from)).toEqual([
      { rpc: "RestockRequestNoteAdd", teamId: 12n, requestId: 501n, note: "Kardus penyok di sudut" },
    ]);
    await waitFor(() => expect(input).toHaveValue(""));
    await expect(add).toBeDisabled();
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(["Kardus penyok di sudut", "Untuk promo 10.10"]));
    const [added] = drawnNotes(canvasElement);
    await expect(added).toHaveAttribute("data-side", "selling");
    await waitFor(() => expect(notePart(added!, "by")).toHaveTextContent("Ani Rahayu"));
    await expect(restockWire(501n).status).toBe(RestockRequestStatus.ONGOING);
    await expect(restockWire(501n).logs).toHaveLength(1);
  },
};

// ON A RESTOCK PAGE THE ADD LANDS LAST, RIGHT OVER THE BOX (`addBelow`, the-restock-pages-notes-read-like-a-chat) — one
// earlier note, a new one added: drawn oldest first, the new note the last in the list and the box right under it.
// Acceptance: docs/acceptances/inventory/restock.md given 87.
export const OnARestockPageAnAddLandsLast: Story = {
  name: "Add · on a restock page, last over the box",
  args: { addBelow: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    await expect(noteTexts(canvasElement)).toEqual(["Untuk promo 10.10"]);

    await userEvent.type(canvas.getByTestId("restock-note-add-input"), "Titip ke driver", { delay: 10 });
    await userEvent.click(canvas.getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(["Untuk promo 10.10", "Titip ke driver"]));
    const notes = drawnNotes(canvasElement);
    const last = notes[notes.length - 1]!;
    const box = canvas.getByTestId("restock-note-add");
    // Right over the box: the box comes after the last note, and starts below it.
    await expect(last.compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(canvas.getByTestId("restock-note-list").compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(box.getBoundingClientRect().top + 1);
  },
};

// BLANK IS NO NOTE — spaces alone keep Tambah Catatan off, and nothing is sent.
export const BlankKeepsTheButtonOff: Story = {
  name: "Add · blank is off",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = await canvas.findByTestId("restock-note-add-input");
    const from = restockWriteScenario.writes.length;

    await userEvent.type(input, "   ", { delay: 10 });
    await expect(canvas.getByTestId("restock-note-add-count")).toHaveTextContent("3/1000");
    await expect(canvas.getByTestId("restock-note-add-submit")).toBeDisabled();
    await expect(restockWriteScenario.writes.slice(from)).toEqual([]);
  },
};

// THE LIMIT FITS — 1000 characters go in (the count turns amber, full), one more does not, and the note is added whole.
export const AThousandFits: Story = {
  name: "Add · 1000 fits",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    const input = canvas.getByTestId("restock-note-add-input");
    const words = "a".repeat(1000);

    await userEvent.click(input);
    await userEvent.paste(`${words}b`);
    await expect(input).toHaveValue(words);
    const count = canvas.getByTestId("restock-note-add-count");
    await expect(count).toHaveTextContent("1000/1000");
    await expect(count).toHaveAttribute("data-full", "true");
    await userEvent.click(canvas.getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(canvasElement)[0]).toBe(words));
    await expect(restockNotesOf(501n)[0]?.note).toBe(words);
  },
};

// THE WAREHOUSE ADDS AS GUDANG — the same box read as the receiving warehouse (team 11): the server takes the side from
// the team the add is scoped to, and the note lands on top under the warehouse's badge.
export const TheWarehouseAddsAsGudang: Story = {
  name: "Add · the warehouse as Gudang",
  args: { teamId: 11n },
  beforeEach: () => {
    asTeam(11n)();
    asRole(Role.WAREHOUSE_STAFF)();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");

    await userEvent.type(canvas.getByTestId("restock-note-add-input"), "Kardus penyok di sudut, isi aman", { delay: 5 });
    await userEvent.click(canvas.getByTestId("restock-note-add-submit"));

    await waitFor(() => expect(noteTexts(canvasElement)[0]).toBe("Kardus penyok di sudut, isi aman"));
    const [added] = drawnNotes(canvasElement);
    await expect(added).toHaveAttribute("data-side", "warehouse");
    await expect(within(notePart(added!, "side")).getByTestId(WAREHOUSE_BADGE)).toBeVisible();
    await expect(restockNotesOf(501n)[0]?.side).toBe(RestockNoteSide.WAREHOUSE);
  },
};

// A REFUSED ADD says the server's words and KEEPS what was typed — nothing lands on the timeline.
export const ARefusalKeepsTheText: Story = {
  name: "Add · refused, text kept",
  beforeEach: () => refuseNoteAddForStory("restock request not found"),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    const input = canvas.getByTestId("restock-note-add-input");

    await userEvent.type(input, "Dus basah", { delay: 10 });
    toaster.remove();
    await waitFor(() => expect(screen.queryByText("Couldn't add the note")).toBeNull());
    await userEvent.click(canvas.getByTestId("restock-note-add-submit"));

    await toastSays("Couldn't add the note");
    await toastSays(/restock request not found/);
    await expect(input).toHaveValue("Dus basah");
    await expect(noteTexts(canvasElement)).toEqual(["Untuk promo 10.10"]);
  },
};

// ON A PHONE, A RESTOCK PAGE ADDS IN A SHEET (a-phone-edits-the-note-in-a-sheet, 🔄 for adding) — Tambah Catatan opens it,
// the textarea focused, Batal | Simpan two equal halves; Batal throws the words away, Simpan shuts it with the note on top.
export const OnAPhoneThePageAddsInASheet: Story = {
  name: "Add · phone, sheet",
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await canvas.findByTestId("restock-note-list");
    await expect(canvas.queryByTestId("restock-note-add-input")).toBeNull();

    await userEvent.click(canvas.getByTestId("restock-note-add-open"));
    const sheet = await screen.findByTestId("restock-note-add-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    const input = within(sheet).getByTestId("restock-note-add-input");
    await waitFor(() => expect(input).toHaveFocus());
    const cancel = within(sheet).getByTestId("restock-note-add-cancel").getBoundingClientRect();
    const save = within(sheet).getByTestId("restock-note-add-submit").getBoundingClientRect();
    await expect(Math.abs(cancel.width - save.width)).toBeLessThan(2);

    await userEvent.type(input, "Dibuang", { delay: null });
    await userEvent.click(within(sheet).getByTestId("restock-note-add-cancel"));
    await waitFor(() => expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull());
    await userEvent.click(canvas.getByTestId("restock-note-add-open"));
    const again = await screen.findByTestId("restock-note-add-sheet");
    await waitFor(() => expect(again).toBeVisible());
    await expect(within(again).getByTestId("restock-note-add-input")).toHaveValue("");

    await userEvent.type(within(again).getByTestId("restock-note-add-input"), "Dikirim ulang besok", { delay: null });
    await userEvent.click(within(again).getByTestId("restock-note-add-submit"));
    await waitFor(() => expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull());
    await waitFor(() => expect(noteTexts(canvasElement)).toEqual(["Dikirim ulang besok", "Untuk promo 10.10"]));
  },
};

// …WHILE THE POPUP ADDS IN PLACE (`inPlace`) — already its own surface, so no sheet stacked on it.
export const OnAPhoneThePopupAddsInPlace: Story = {
  name: "Add · phone, in place",
  args: { inPlace: true },
  globals: { viewport: { value: "mobile1" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("restock-note-add-input")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("restock-note-add-open")).toBeNull();
    await expect(screen.queryByTestId("restock-note-add-sheet")).toBeNull();
  },
};
