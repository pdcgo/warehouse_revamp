import { expect, screen, waitFor, within } from "storybook/test";

import { layerHears } from "../../../components/chrome/layerStory";
import { userEvent } from "../../../lib/userEventStory";

// A MOVE ASKS BEFORE IT RUNS (a-move-confirms-first-and-a-bulk-one-lists-its-orders) — what every story that moves an
// order from the list shares: wait for the move's confirm, read it, say yes or no.

/**
 * The move's confirm, once it TAKES A CLICK — the dialog itself, to read its sentence and its list. Visible is not
 * enough: while a modal layer holds the page (the body at `pointer-events: none`), a dialog opened on top takes pointer
 * events only once its OWN dismissable layer has armed — a frame after it mounts (zag defers it) — and a click on
 * Konfirmasi or Batal before that throws *pointer-events: none*. So: the dialog holds the focus and has armed
 * (`layerHears`), and its confirm no longer reads `pointer-events: none` — what the click itself checks. Every caller
 * (confirmMove, cancelMove, a story reading the list first) gets the wait (#399).
 */
export async function moveConfirmDialog(): Promise<HTMLElement> {
  const body = await screen.findByTestId("pick-queue-move-confirm", {}, { timeout: 4000 });
  const dialog = body.closest<HTMLElement>('[role="alertdialog"]')!;
  await layerHears(dialog);
  const action = within(dialog).getByTestId("confirm-action");
  await waitFor(
    () => {
      expect(action).toBeVisible();
      expect(getComputedStyle(action).pointerEvents).not.toBe("none");
    },
    { timeout: 5000 },
  );
  return dialog;
}

/** Says yes to the move's confirm, and returns the dialog it was. */
export async function confirmMove(): Promise<HTMLElement> {
  const dialog = await moveConfirmDialog();
  await userEvent.click(within(dialog).getByTestId("confirm-action"));
  return dialog;
}

/** Says no — Batal — and waits for the confirm to close. */
export async function cancelMove(): Promise<void> {
  const dialog = await moveConfirmDialog();
  await userEvent.click(within(dialog).getByTestId("confirm-dismiss"));
  await waitFor(() => expect(screen.queryByTestId("pick-queue-move-confirm")).toBeNull());
}
