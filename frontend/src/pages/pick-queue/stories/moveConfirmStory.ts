import { expect, screen, userEvent, waitFor, within } from "storybook/test";

// A MOVE ASKS BEFORE IT RUNS (a-move-confirms-first-and-a-bulk-one-lists-its-orders) — what every story that moves an
// order from the list shares: wait for the move's confirm, read it, say yes or no.

/** The move's confirm, once it is open — the dialog itself, to read its sentence and its list. */
export async function moveConfirmDialog(): Promise<HTMLElement> {
  const body = await screen.findByTestId("pick-queue-move-confirm", {}, { timeout: 4000 });
  const dialog = body.closest<HTMLElement>('[role="alertdialog"]')!;
  await waitFor(() => expect(within(dialog).getByTestId("confirm-action")).toBeVisible());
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
