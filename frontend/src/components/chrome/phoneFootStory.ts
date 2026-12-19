import { expect, waitFor } from "storybook/test";

// STORY-ONLY — what a phone page's act at the foot of the screen owes every page that has one
// (a-foot-button-takes-the-tab-bars-place, a-phones-dialog-is-a-drawer). Imported by `*.stories.tsx` only.

/** The button is in sight at the foot of the screen, the thumb's size, 12px of ground under it. */
export async function atThePhonesFoot(button: HTMLElement) {
  await waitFor(() => expect(Math.abs(window.innerHeight - button.getBoundingClientRect().bottom - 12)).toBeLessThanOrEqual(1));
  await expect(button.offsetHeight).toBe(40);
}

/** The dialog came up from the foot of the screen, its whole width. */
export async function isABottomDrawer(dialog: HTMLElement) {
  await waitFor(() => expect(Math.abs(dialog.getBoundingClientRect().bottom - window.innerHeight)).toBeLessThanOrEqual(1));
  await expect(Math.round(dialog.getBoundingClientRect().width)).toBe(window.innerWidth);
}
