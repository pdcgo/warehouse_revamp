import { expect, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";
import { fillIn } from "../inputs/fillInStory";

// STORY-ONLY — a team code searched in a TeamSelect, and the list it narrows to. Imported by `*.stories.tsx` only.

/** The codes of the teams the box's own list offers now (its options' test ids), read afresh on every call. */
export function codesOffered(input: HTMLElement): string[] {
  const list = document.getElementById(input.getAttribute("aria-controls") ?? "");
  if (!list) return [];

  return within(list)
    .queryAllByTestId(/^team-select-option-/)
    .map((option) => option.dataset.testid!.replace("team-select-option-", ""));
}

/**
 * SEARCHES A TEAM BY ITS `code` IN A TeamSelect AND WAITS FOR THE LIST TO OFFER THAT TEAM ALONE: the list opened, the
 * code in one go (`fillIn`), then the box's own list holds that one option.
 *
 * Typed key by key, this controlled box can drop a key on a loaded PC and then matches nothing: under the CPU-throttle
 * probe it held *SL-1* for *SL-01* (#583, #584) — the shape of RoleSelect's red on the 2026-12-31 full run, which #581
 * fixed the same way. TeamSelect filters the list it already holds, so the narrowing is a render, not a read: wait for
 * it before the option is read or clicked, read the option then (`screen.getByTestId("team-select-option-<code>")`),
 * and wait for it to be visible before a click (the list animates in). Only where the code names one team.
 */
export async function searchTeamCode(input: HTMLElement, code: string): Promise<void> {
  await userEvent.click(input);
  await fillIn(input, code);
  await waitFor(() => expect(codesOffered(input)).toEqual([code]), { timeout: 5000 });
}
