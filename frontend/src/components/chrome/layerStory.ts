import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { layerTakesTheFocus, menuHearsOutside, nextFrame } from "./rowMenuStory";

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
 * The focus is waited for by the frame it comes in first when it is not in yet, then by the clock
 * (`layerTakesTheFocus`, #428): a frame the browser did not draw for 3 s while the timers ran on turned the clock-only
 * wait red (#414, #420).
 */
export async function layerHears(el: HTMLElement): Promise<void> {
  const layer = layerOf(el);
  await waitFor(() => expect(layer).toBeVisible(), { timeout: 5000 });
  await layerTakesTheFocus(layer);
  await menuHearsOutside();
}

/**
 * THE OPEN LAYER `el` SITS IN HAS THE FOCUS — `layerTakesTheFocus` on that layer (a dialog's content): no frame when the
 * focus is in already, else its frame first, then the clock. For TYPING into a just-opened dialog: its focus trap moves
 * the focus in a frame after it opens, and keys typed before then go where it lands — its × (a space presses it and the
 * dialog closes unsaved), its first control ("JN" for "JNE5566", "Rp 1" for 12500) (#422, #442). It does not wait for
 * the layer's arming as `layerHears` does (two more frames every call): a dialog's own pointer events and the page's are
 * set in the same call (zag's dismissable layer), so a field inside it takes the click `userEvent.type` starts with. An
 * Esc, a click outside, or a list opened in the dialog still want `layerHears` / `pickOption`.
 */
export async function layerHasTheFocus(el: HTMLElement): Promise<void> {
  await layerTakesTheFocus(layerOf(el));
}

/** Esc on the open layer `el` sits in, once it hears it (`layerHears`). */
export async function escapeFrom(el: HTMLElement): Promise<void> {
  await layerHears(el);
  await userEvent.keyboard("{Escape}");
}

/**
 * Esc on a select's open list once the LIST hears it (`escapeFrom` on `inList`, any element inside the list), then waits
 * until the list has shut and zag has handed the focus back to its `trigger` (a frame later). An Esc pressed before the
 * list's own layer has armed is not the list's: a dialog under it takes it and closes — New Account's type pills and the
 * Adjust dialog's amount were then *Unable to find* (#408) — or nothing hears it and the list stays open. The list leaves
 * and the trigger takes the focus in the frame after the Esc (zag's presence, `focusTriggerEl`): that frame first, then
 * the clock (#428).
 */
export async function escapeList(trigger: HTMLElement, inList: HTMLElement): Promise<void> {
  await escapeFrom(inList);
  await nextFrame();
  await waitFor(() => expect(inList).not.toBeVisible(), { timeout: 3000 });
  await waitFor(() => expect(trigger).toHaveFocus(), { timeout: 3000 });
}

/**
 * Picks `option` from a select's open list once it takes the click (`layerHears`), then waits until the closed list has
 * handed the focus back to its `trigger` — zag does that a frame later (`focusTriggerEl`), so a field typed into before
 * loses its keys to the trigger (#382). That frame first when the trigger has not got the focus yet, then the clock
 * (#428).
 */
export async function pickOption(trigger: HTMLElement, option: HTMLElement): Promise<void> {
  await layerHears(option);
  await userEvent.click(option);
  if (document.activeElement !== trigger) await nextFrame();
  await waitFor(() => expect(trigger).toHaveFocus(), { timeout: 3000 });
}

/**
 * A COMBOBOX'S LIST TAKES A CLICK — the add list of a Tag box (CustomShipmentTagsBox, OrderTagsBox, ProductTagsBox,
 * RestockTagsBox …), open under its input. A combobox's list never takes the focus (it stays in the input), so
 * `layerHears` does not fit; this waits until a click on it can land: until Floating UI has placed it (a frame after it
 * opens) its positioner holds it off the screen with `pointer-events: none`, and inside a modal it stays `none` until its
 * own dismissable layer arms — visible to a test meanwhile, yet a click on an option throws *Unable to perform pointer
 * interaction as the element has pointer-events: none*. Open the list once the dialog holding it hears (`layerHears`):
 * the dialog's own layer arming later turns the page's pointer events off again (#381).
 */
export async function comboboxListTakesAClick(list: HTMLElement): Promise<void> {
  await waitFor(() => expect(getComputedStyle(list).pointerEvents).not.toBe("none"), { timeout: 5000 });
}

/**
 * A PICK FROM A COMBOBOX'S LIST HAS SETTLED — the list has closed, and the frame in which the combobox refocuses its input
 * has run. zag queues that refocus a frame after the list opens (`setInitialFocus`) and again a frame after a pick closes
 * it (`setFinalFocus`); the input usually holds the focus already, so `pickOption`'s focus wait passes at once and proves
 * nothing here. A dialog closed in between (Done or Esc straight after the pick, quicker than any person — the frame that
 * paints the closed list runs the refocus first) gives the focus back to its opener, the queued refocus then lands in the
 * closing dialog, and the focus falls to the page (`<body>`, #381). The list leaves in a frame too (zag's presence): that
 * frame first while it still shows, then the clock — a held frame turned the clock-only wait red (#428).
 */
export async function comboboxPickSettled(list: HTMLElement): Promise<void> {
  if (list.checkVisibility()) await nextFrame();
  await waitFor(() => expect(list).not.toBeVisible(), { timeout: 3000 });
  await nextFrame();
}
