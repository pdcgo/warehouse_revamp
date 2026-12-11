import { expect, userEvent, waitFor } from "storybook/test";

import { menuHearsOutside } from "./rowMenuStory";

// STORY-ONLY — a dialog, popover, sheet, menu or select list a story opens ITSELF (not through rowMenuStory.ts's
// openers, which wait the same way). Imported by `*.stories.tsx` only.

/** The open layer `el` sits in — the innermost zag content (a dialog's, popover's, drawer's, menu's, select's) — or `el`. */
function layerOf(el: HTMLElement): HTMLElement {
  return el.closest<HTMLElement>('[data-part="content"]') ?? el;
}

/**
 * THE OPEN LAYER HEARS WHAT COMES NEXT — waits until the layer `el` sits in (the dialog, popover, sheet, menu or select
 * list itself, or any element inside it) is visible, holds the focus, and its dismissable layer has armed
 * (`menuHearsOutside`: two frames and a task after it mounts). Before that an Esc or a click outside is not heard and the
 * layer stays open; a click inside lands on `pointer-events: none` (a modal turns the page's pointer events off, and the
 * layer's own back on only once armed); and text typed into a field loses keys to the focus the layer moves in a frame
 * later. On a loaded PC the frames come late and the story's act wins (#382; the row menus' own openers since #379).
 */
export async function layerHears(el: HTMLElement): Promise<void> {
  const layer = layerOf(el);
  await waitFor(() => expect(layer).toBeVisible(), { timeout: 5000 });
  await waitFor(() => expect(layer.contains(document.activeElement)).toBe(true), { timeout: 3000 });
  await menuHearsOutside();
}

/** Esc on the open layer `el` sits in, once it hears it (`layerHears`). */
export async function escapeFrom(el: HTMLElement): Promise<void> {
  await layerHears(el);
  await userEvent.keyboard("{Escape}");
}

/**
 * Picks `option` from a select's open list once it takes the click (`layerHears`), then waits until the closed list has
 * handed the focus back to its `trigger` — zag does that a frame later (`focusTriggerEl`), so a field typed into before
 * loses its keys to the trigger (#382).
 */
export async function pickOption(trigger: HTMLElement, option: HTMLElement): Promise<void> {
  await layerHears(option);
  await userEvent.click(option);
  await waitFor(() => expect(trigger).toHaveFocus(), { timeout: 3000 });
}
