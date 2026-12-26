import { expect, fireEvent, screen, waitFor } from "storybook/test";

import { layerTakesTheFocus, menuHearsOutside } from "../components/chrome/rowMenuStory";

// STORY-ONLY — imported by `*.stories.tsx` and story kits only.

/**
 * HOLDS A PHONE'S CARD past the long press (lib/useHold), as a finger does — then the click a browser may send after it,
 * which the hold swallows.
 */
export async function holdCard(card: HTMLElement) {
  const { left, top } = card.getBoundingClientRect();
  const at = { button: 0, clientX: left + 12, clientY: top + 12 };
  fireEvent.pointerDown(card, at);
  await new Promise((r) => setTimeout(r, 600));
  fireEvent.pointerUp(card, at);
  fireEvent.click(card, at);
}

/** The card held — its acts' sheet, once it holds the focus and hears a click outside. */
export async function holdForActs(card: HTMLElement, menuTestId: string): Promise<HTMLElement> {
  await holdCard(card);
  const sheet = await screen.findByTestId(menuTestId, {}, { timeout: 3000 });
  await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
  await layerTakesTheFocus(sheet);
  await menuHearsOutside();
  return sheet;
}
