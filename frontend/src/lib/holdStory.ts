import { fireEvent } from "storybook/test";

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
