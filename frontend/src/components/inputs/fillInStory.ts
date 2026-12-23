import { userEvent } from "../../lib/userEventStory";

// STORY-ONLY — giving a text field its value in one go. Imported by `*.stories.tsx` and story kits only.

/**
 * FILLS IN A FIELD WHOSE TYPING IS NOT WHAT THE STORY IS ABOUT — a search word, a resi, a name, a note: the field
 * emptied, then `text` pasted, ONE input event (a value a person can give the field too, as restock-accept's kit does).
 *
 * Typed key by key, every key draws the page again — ~200 ms a key on Discover in the story browser, over a second on
 * a busy full run — and where the field feeds a 250 ms debounced search or check, the pause then runs out BETWEEN two
 * keys: every prefix becomes a read and a render of its own, and the story runs past vitest's 15 s, or reads a prefix's
 * answer as the word's (#482, the CPU-throttle probe). Keys stay typed where the keys are the point: a debounce's own
 * story types its word in one burst (`delay: null`), a count into a NumberInput goes through `typeNumber`.
 */
export async function fillIn(field: HTMLElement, text: string): Promise<void> {
  await userEvent.clear(field);
  if (text !== "") await userEvent.paste(text);
}
