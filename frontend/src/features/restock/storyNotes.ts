// STORY-ONLY helpers for the restock's notes timeline (a-restocks-notes-are-a-timeline-added-to-never-edited, the
// RestockNoteTimeline the popup, both restock pages and Terima draw). Imported by `*.stories.tsx` only. A note's test id
// carries its id, which depends on every restock's notes the stub holds — so a story reads the notes BY POSITION, top to
// bottom, as a person does.

/** The notes as drawn inside `root`, top to bottom (the last added first). */
export function drawnNotes(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>("[data-testid^='restock-note-item-'][data-side]")];
}

/** One part of a drawn note — its team's badge (`side`), its writer (`by`), its time (`at`) or its words (`text`). */
export function notePart(note: HTMLElement, part: "side" | "by" | "at" | "text"): HTMLElement {
  const el = note.querySelector<HTMLElement>(`[data-testid="${note.dataset.testid}-${part}"]`);
  if (!el) throw new Error(`${note.dataset.testid}-${part} is not drawn`);

  return el;
}

/** The notes' words as drawn inside `root`, top to bottom. */
export function noteTexts(root: HTMLElement): string[] {
  return drawnNotes(root).map((note) => notePart(note, "text").textContent ?? "");
}
