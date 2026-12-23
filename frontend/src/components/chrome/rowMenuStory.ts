import { expect, fireEvent, screen, waitFor, within } from "storybook/test";

import { userEvent } from "../../lib/userEventStory";

// STORY-ONLY — driving a list row's menu (RowMenu.tsx) from a page story. Imported by `*.stories.tsx` only.
//
// The owner's answer "B" (2026-12-01): a right-click on a row opens NOTHING of ours — the browser's own menu shows; the
// desktop menu opens only from the ⋯ at the row's right end, as a dropdown under it.

/**
 * A right-click on the row (at its first cell) opens nothing of ours: the event is left to the browser, no menu shows.
 * A menu an earlier open left is waited out first — closed and inert, it stays mounted until its exit's frame, and read
 * then it would count as one the right-click opened (#383: a story's second round, the frames late on a loaded PC).
 */
export async function rightClickOpensNothing(row: HTMLElement, menuTestId: string): Promise<void> {
  await waitFor(() => expect(screen.queryByTestId(menuTestId)).toBeNull(), { timeout: 5000 });
  const cell = row.querySelector<HTMLElement>("td") ?? row;
  const rect = cell.getBoundingClientRect();
  const notTaken = fireEvent.contextMenu(cell, { clientX: rect.left + 8, clientY: rect.top + rect.height / 2, button: 2 });
  await expect(notTaken).toBe(true);
  await new Promise((r) => setTimeout(r, 150));
  await expect(screen.queryByTestId(menuTestId)).toBeNull();
}

/**
 * THE OPEN MENU HEARS ESC AND A CLICK OUTSIDE — a moment after it shows. zag's dismissable layer arms itself a frame
 * after the menu mounts (Esc), and its outside-pointerdown listener a second frame and a task later
 * (`trackDismissableElement` → `trackInteractOutside`, each deferred a frame, then `setTimeout(0)`). A click outside
 * before that is not heard and the menu stays open — under a full run's load the frames came late and the story's click
 * won (#265). Waits those two frames and the task, in their order, so the press or click that follows is heard.
 */
export async function menuHearsOutside(): Promise<void> {
  for (let i = 0; i < 2; i += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** The next frame the browser draws — once every requestAnimationFrame callback asked for before this one has run. */
export function nextFrame(): Promise<void> {
  return new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

/**
 * THE OPEN LAYER HAS TAKEN THE FOCUS — `layer` (a menu, sheet, dialog, popover or select list just opened, or an element
 * the focus goes into) holds it: at once when the focus is in already; else waited for by its FRAME first and only then
 * by the clock. zag moves the focus into a layer it opens in the frame after the open (`setInitialFocus`, a dialog's
 * focus trap: a requestAnimationFrame the open asks for). A wait counting 3 s of the clock from the open ran out when the
 * browser drew no frame for that long while the page's timers ran on — a starved compositor on a loaded PC (#414's
 * load-loop reds, #420's rack picker): with every frame after a layer opened held 3.5 s on purpose, 412 of the 1,445
 * stories reaching these kits went red at their focus waits (#428). The frame this asks for comes after zag's, so the
 * focus is in once it has run; the 3 s left are for a focus a task later. No frame when the focus is in already — in a
 * plain run it always was (971 of 971 calls), so a frame each time would only have made every story slower.
 */
export async function layerTakesTheFocus(layer: HTMLElement): Promise<void> {
  if (!layer.contains(document.activeElement)) await nextFrame();
  await waitFor(() => expect(layer.contains(document.activeElement)).toBe(true), { timeout: 3000 });
}

/** The desktop row's ⋯ — the last menu trigger in the row (RowMenuDots, in its last cell). */
export function rowDots(row: HTMLElement): HTMLElement {
  const dots = [...row.querySelectorAll<HTMLElement>('[data-scope="menu"][data-part="trigger"]')].at(-1);
  if (!dots) throw new Error(`no ⋯ in ${row.dataset.testid ?? "the row"}`);
  return dots;
}

/**
 * Opens a DESKTOP row's menu from its ⋯ and waits for it — after pinning that a right-click on the row opened nothing.
 * Returns the menu and the ⋯'s bottom-right corner (the menu's top-right sits there).
 */
export async function openRowMenu(row: HTMLElement, menuTestId: string): Promise<{ menu: HTMLElement; x: number; y: number }> {
  await rightClickOpensNothing(row, menuTestId);
  const dots = rowDots(row);
  const rect = dots.getBoundingClientRect();
  await userEvent.click(dots);
  const menu = await screen.findByTestId(menuTestId, {}, { timeout: 3000 });
  await waitFor(() => expect(menu).toBeVisible(), { timeout: 5000 });
  // The menu takes the focus a frame after it shows, and hears Esc a frame later still — a key pressed before goes to the
  // page (openRowSheet).
  await layerTakesTheFocus(menu);
  await menuHearsOutside();

  return { menu, x: Math.round(rect.right), y: Math.round(rect.bottom) };
}

/** The old name, kept so the stories written for the right-click run on: it now pins "nothing of ours", then the ⋯. */
export const rightClickRow = openRowMenu;

/**
 * Taps a phone block's ⋯ (or clicks a desktop row's) and waits for the sheet or menu it opens — until it holds the focus
 * and hears Esc and a click outside (menuHearsOutside). Handed back as soon as it was visible, a story's Esc went to the
 * page before the menu took the focus or zag's dismissable layer armed (a frame later): on a loaded PC the frame comes
 * late and the menu stays open for good — `expected <div data-scope="menu" …> to be null` (#378, #379).
 */
export async function openRowSheet(dots: HTMLElement, menuTestId: string): Promise<HTMLElement> {
  await userEvent.click(dots);
  const sheet = await screen.findByTestId(menuTestId, {}, { timeout: 3000 });
  await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });
  await layerTakesTheFocus(sheet);
  await menuHearsOutside();

  return sheet;
}

/**
 * Picks one item of an open menu or sheet, once it can take the click.
 *
 * A MENU's item (zag) is pointed at first, and clicked only once it is drawn highlighted — as a person's click comes
 * after the item lit under the pointer. zag acts on the item its LAST RENDER highlighted (`invokeOnSelect` reads
 * `highlightedValue` from the render, not from the click), so a click landing before the pointer's highlight has been
 * drawn closes the menu and selects NOTHING. On a slow CPU the click came 20–30 ms after the pointer and the highlight
 * was drawn 130–175 ms after it (#485, CPU 3.5×: *A Deleted Channel Is Restored* — Restore never sent, the channel
 * stayed *Deleted*, every round). A disabled item never lights (its select never fires either): clicked as it is. A
 * sheet's item (the phone's bottom sheet, a plain button) is clicked as it is.
 */
export async function pickRowMenuItem(menu: HTMLElement, testId: string): Promise<void> {
  const item = within(menu).getByTestId(testId);
  await waitFor(() => expect(item).toBeVisible(), { timeout: 5000 });
  if (item.matches('[data-scope="menu"][data-part="item"]:not([data-disabled])')) {
    await userEvent.hover(item);
    await waitFor(() => expect(item).toHaveAttribute("data-highlighted"), { timeout: 5000 });
  }
  await userEvent.click(item);
}

/**
 * Picks one item of an open menu the instant it can take the click — the pointer lands on it and clicks in one go, in
 * the frame of its first move over the item, as a Playwright click does. Only the focus round trips pick this way
 * (`dialogGivesTheFocusBack`, `menuDialogGivesTheFocusBack`): it is the pick that leaves zag's `focusMenu` queued
 * behind the menu's close — the race `useClosingMenuLetsGoOfTheFocus` closes (#240). Picked as a person picks
 * (`pickRowMenuItem`, the item lit first) nothing is left queued: with that fix taken out, 35 round-trip stories went
 * red this way and 1 the person's way (#485). The price: on a slow CPU this pick can be dropped (the highlight not yet
 * drawn — `pickRowMenuItem`); no round trip went red that way at CPU 3.5× (#484's sweep).
 */
async function pickAtOnce(menu: HTMLElement, testId: string): Promise<void> {
  const item = within(menu).getByTestId(testId);
  await waitFor(() => expect(item).toBeVisible(), { timeout: 5000 });
  await userEvent.click(item);
}

/** The test ids of an open menu / sheet, top to bottom — its title, its items and the rule before a risky one. */
export const rowMenuOrder = (menu: HTMLElement) =>
  [...menu.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid")).filter((id) => id !== null);

/** The dialog open now — a ConfirmDialog is an `alertdialog`, the rest (RowTagsPopup, a form) a `dialog`; null once none is. */
export const openDialog = (): HTMLElement | null => screen.queryAllByRole("alertdialog")[0] ?? screen.queryAllByRole("dialog")[0] ?? null;

/**
 * A round trip's `close`: first the focus is in the dialog's field `testId` — the dialog handed it there (`initialFocusEl`)
 * — then Esc.
 */
export const escapeFromItsField =
  (testId: string) =>
  async (dialog: HTMLElement): Promise<void> => {
    await waitFor(() => expect(document.activeElement).toBe(within(dialog).getByTestId(testId)), { timeout: 3000 });
    await menuHearsOutside();
    await userEvent.keyboard("{Escape}");
  };

/** How a round-trip story closes the dialog (Esc unless said) and how many rounds it runs (3 unless said). */
export interface RoundTrips {
  times?: number;
  close?: (dialog: HTMLElement) => Promise<void>;
  /**
   * A PHONE block's ⋯ (RowMenuButton): each round opens the block's bottom sheet from it, not a desktop row's menu, and
   * the focus must come back to it (#245).
   */
  sheetDots?: HTMLElement;
}

/**
 * A DIALOG A ROW-MENU ITEM OPENS GIVES THE FOCUS BACK TO THE ROW'S ⋯ — every time (#240). `times` over (3 by default),
 * the pointer left where the item was: open the DESKTOP row's menu from its ⋯ — or, given `sheetDots`, a PHONE block's
 * sheet from its ⋯ (#245) — pick `itemTestId`, wait until the dialog holds the focus, close it (Esc, unless `close` says
 * how) and read the focus on the ⋯ once the dialog has gone — never on the page (`<body>`). One round proves little:
 * the race RowMenu closes (`useClosingMenuLetsGoOfTheFocus` — the closing menu's queued refocus) lost about one open in
 * three, sometimes far more; the sheet's (`RowMenuButton` — the item's dialog recording the sheet item) a first round.
 */
export async function dialogGivesTheFocusBack(
  row: HTMLElement,
  menuTestId: string,
  itemTestId: string,
  { sheetDots, ...trips }: RoundTrips = {},
): Promise<void> {
  if (sheetDots) {
    await focusComesBack(
      sheetDots,
      async () => {
        await pickRowMenuItem(await openRowSheet(sheetDots, menuTestId), itemTestId);
        // The sheet is a dialog itself: the item's dialog is the one open once the sheet has gone.
        await waitFor(() => expect(screen.queryByTestId(menuTestId)).toBeNull(), { timeout: 5000 });
      },
      itemTestId,
      trips,
    );
    return;
  }
  // Picked at once, in the frame of the pointer's first move — the pick that provokes the race (#240, `pickAtOnce`).
  const opens = async () => pickAtOnce((await openRowMenu(row, menuTestId)).menu, itemTestId);
  await focusComesBack(rowDots(row), opens, itemTestId, trips);
}

/** Opens a ⋯ menu from its trigger (a page header's, a detail's — any `Menu.Trigger`) and waits until it holds the focus. */
export async function openMenuFrom(trigger: HTMLElement): Promise<HTMLElement> {
  await userEvent.click(trigger);
  const menu = await waitFor(
    () => {
      const id = trigger.getAttribute("aria-controls");
      const content = id ? document.getElementById(id) : null;
      expect(content, `${trigger.getAttribute("data-testid") ?? "the ⋯"} opened no menu`).not.toBeNull();
      return content as HTMLElement;
    },
    { timeout: 3000 },
  );
  await waitFor(() => expect(menu).toBeVisible(), { timeout: 5000 });
  await layerTakesTheFocus(menu);
  await menuHearsOutside();

  return menu;
}

/**
 * A DIALOG A ⋯ MENU'S ITEM OPENS GIVES THE FOCUS BACK TO THAT ⋯ — a page header's (`CompactActions`) or any other own ⋯
 * `Menu` spreading `useClosingMenuLetsGoOfTheFocus` (#246): the same round trips as `dialogGivesTheFocusBack`, the menu
 * opened from `trigger` itself.
 */
export async function menuDialogGivesTheFocusBack(trigger: HTMLElement, itemTestId: string, trips: RoundTrips = {}): Promise<void> {
  await focusComesBack(trigger, async () => pickAtOnce(await openMenuFrom(trigger), itemTestId), itemTestId, trips);
}

/**
 * A DIALOG A BUTTON OPENS GIVES THE FOCUS BACK TO THE BUTTON — a page header's action (Serah Terima, a scan door), every
 * time (#246): the same round trips, the dialog opened by a click on `button`.
 */
export async function buttonDialogGivesTheFocusBack(button: HTMLElement, trips: RoundTrips = {}): Promise<void> {
  const name = button.getAttribute("data-testid") ?? "the button";
  await focusComesBack(button, () => userEvent.click(button), name, trips);
}

/** The round trips themselves — `opens` opens the dialog (through a menu, a sheet or a button), named `what` in a failure. */
async function focusComesBack(dots: HTMLElement, opens: () => Promise<void>, what: string, { times = 3, close }: RoundTrips): Promise<void> {
  for (let round = 1; round <= times; round++) {
    await opens();
    const dialog = await waitFor(
      () => {
        const shown = openDialog();
        expect(shown, `round ${round}: ${what} opened no dialog`).not.toBeNull();
        return shown as HTMLElement;
      },
      { timeout: 3000 },
    );
    await waitFor(() => expect(dialog).toBeVisible(), { timeout: 5000 });
    await layerTakesTheFocus(dialog);
    // The dialog hears Esc, a click on its backdrop or outside only once its own dismissable layer has armed.
    await menuHearsOutside();
    if (close) await close(dialog);
    else await userEvent.keyboard("{Escape}");
    // It leaves in a frame (zag's presence), like it took the focus: that frame first while it is still open, then the
    // clock (#428). Gone already (it often is), it waits for nothing.
    if (openDialog() !== null) await nextFrame();
    await waitFor(() => expect(openDialog()).toBeNull(), { timeout: 3000 });
    await waitFor(
      () => {
        const at = document.activeElement;
        expect(at, `round ${round}: focus on ${at?.tagName} ${at?.getAttribute("data-testid") ?? ""}`).toBe(dots);
      },
      { timeout: 3000 },
    );
  }
}
