import { expect, screen, waitFor } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { comboboxPickSettled } from "../chrome/layerStory";

// STORY-ONLY — picking from a FinancialAccountSelect. Imported by `*.stories.tsx` and story kits only.

/**
 * PICKS ACCOUNT `accountId` FROM THE FinancialAccountSelect `testId`. It is a search select
 * (a-picker-option-leads-with-its-kind): a click on its field opens the list, a click on the option picks it, and the pick
 * settles as a combobox's — its list never takes the focus (so `pickOption`'s wait for that never ends), and the focus goes
 * back to the field a frame after the pick, so a field typed into next waits for it (`comboboxPickSettled`, #425).
 */
export async function pickAccountFrom(testId: string, accountId: bigint): Promise<void> {
  await userEvent.click(await screen.findByTestId(testId));
  const option = await screen.findByTestId(`${testId}-option-${accountId}`, {}, { timeout: 4000 });
  await waitFor(() => expect(option).toBeVisible());
  await pickShownAccount(option);
}

/** Picks an account `option` its open list already shows — `pickAccountFrom`'s second half, for a story that opened it. */
export async function pickShownAccount(option: HTMLElement): Promise<void> {
  const list = option.closest<HTMLElement>('[data-part="content"]') ?? option;
  await userEvent.click(option);
  await comboboxPickSettled(list);
}
