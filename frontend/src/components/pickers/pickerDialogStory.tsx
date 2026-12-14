import { type ReactNode, useEffect } from "react";
import { Dialog, Portal } from "@chakra-ui/react";
import { expect, waitFor } from "storybook/test";

import { menuHearsOutside, nextFrame } from "../chrome/rowMenuStory";

// A DIALOG WHOSE FOCUS STARTS ON A SEARCH PICKER KEEPS IT ONCE THE PICKER'S LIST LANDS (#388, #394 — the app's dialog
// rule: a dialog that opens holds the focus). The pickers load their list after they mount; they used to draw their
// field afresh the moment it landed (a `key`, loading → ready) and the focused field went with it: the focus fell to the
// page (`<body>`), behind the open dialog. A picker now reads its prefilled text again IN PLACE (ComboboxTextOnFill).
//
// The stories hold the list back until the field has the focus — the order a first opening has at a normal speed —
// then let it through, and read where the focus is once it has settled: the options in the DOM (the list still
// closed), then two frames and a task.
//
// A FOCUS GIVEN AS THE PICKER MOUNTS STAYS ON ITS FIELD (#398 — the four tag filters drew their field afresh right after
// EVERY mount, a `key` seeding → ready flipped in their first effect). A dialog never showed it: the remount landed
// before the dialog's trap put its first focus (a frame later), and the trap puts it on the new field anyway. What it
// threw away is a focus given in the mount's own effects pass — the earliest any caller can give it. `FocusAsItMounts`
// gives it there; `keepsTheFocusGivenAsItMounts` reads it once the picker has settled.

/** An open modal dialog whose body is the picker — the dialog's trap starts the focus on its field. */
export function InAnOpenDialog({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <Dialog.Root open>
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid={testId}>
            <Dialog.Body p="6">{children}</Dialog.Body>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/**
 * The focus the dialog put on the picker's field is still on it once the held list has landed. `field` and `options`
 * are read afresh each time (a remounted field would be a new node); `release` lets the list through. The trap puts the
 * first focus in the frame after the dialog opens: that frame first, then the clock (`layerTakesTheFocus`, #428).
 */
export async function keepsTheFocusOnceTheListLands({
  field,
  options,
  release,
}: {
  field: () => HTMLElement;
  options: () => HTMLElement[];
  release: () => void;
}): Promise<void> {
  await nextFrame();
  await waitFor(() => expect(field()).toHaveFocus(), { timeout: 3000 });
  await expect(options()).toHaveLength(0);

  release();
  await waitFor(() => expect(options().length).toBeGreaterThan(0), { timeout: 4000 });
  await menuHearsOutside();
  const at = document.activeElement;
  await expect(at, `focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(field());
}

/**
 * Puts the focus on the field `testId` in the same effects pass the picker mounts in. Render it right AFTER the picker,
 * outside any dialog (a trap would put the focus back on its own): siblings' effects run in order, so the picker's own
 * first effect has run and the re-render it asked for has not.
 */
export function FocusAsItMounts({ testId }: { testId: string }) {
  useEffect(() => {
    document.querySelector<HTMLElement>(`[data-testid="${testId}"]`)?.focus();
  }, [testId]);

  return null;
}

/** The focus `FocusAsItMounts` gave is still on the picker's field once it has settled — never on the page. */
export async function keepsTheFocusGivenAsItMounts({
  field,
  options,
}: {
  field: () => HTMLElement;
  options: () => HTMLElement[];
}): Promise<void> {
  await waitFor(() => expect(options().length).toBeGreaterThan(0), { timeout: 4000 });
  await menuHearsOutside();
  const at = document.activeElement;
  await expect(at, `focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(field());
}
