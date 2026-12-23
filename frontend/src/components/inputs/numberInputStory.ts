import { expect, waitFor } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";

// STORY-ONLY — typing a number into a zag NumberInput box: QuantityInput, MeasureInput (and the bare `NumberInput.Input`
// any page draws). Imported by `*.stories.tsx` and story kits only.

/** A frame has run — the one in which zag's NumberInput writes the last change back into its box. */
export const aFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));

/**
 * TYPES `value` INTO A NUMBER BOX A KEY AT A TIME, THE BOX SETTLED AFTER EACH. zag's NumberInput writes every change back
 * into its `<input>` a frame later (`syncInputElement`'s raf) and puts the caret back where it recorded it, so a key typed
 * before that frame can land at the box's START — "57" for 75, "03" for 30, "01" for 10 — on a loaded PC whose frames
 * come late. A `delay` between the keys narrows that window but does not close it (#410's ReceivedCount, #418's sweep).
 * Clears the box first, waits a frame, then after every key waits a frame and for the box to hold what was typed so far.
 * Leaves the focus in the box: tab or click away when the page acts on the commit (a clamp, a blur).
 */
export async function typeNumber(input: HTMLElement, value: string): Promise<void> {
  await userEvent.clear(input);
  await aFrame();
  for (let i = 1; i <= value.length; i += 1) {
    await userEvent.type(input, value[i - 1]!);
    await aFrame();
    await waitFor(() => expect(input).toHaveValue(value.slice(0, i)));
  }
}
