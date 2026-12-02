import { expect, fireEvent, screen, userEvent, waitFor, within } from "storybook/test";

// STORY-ONLY — driving a list row's menu (RowMenu.tsx) from a page story. Imported by `*.stories.tsx` only.
//
// The owner's answer "B" (2026-12-01): a right-click on a row opens NOTHING of ours — the browser's own menu shows; the
// desktop menu opens only from the ⋯ at the row's right end, as a dropdown under it.

/** A right-click on the row (at its first cell) opens nothing of ours: the event is left to the browser, no menu shows. */
export async function rightClickOpensNothing(row: HTMLElement, menuTestId: string): Promise<void> {
  const cell = row.querySelector<HTMLElement>("td") ?? row;
  const rect = cell.getBoundingClientRect();
  const notTaken = fireEvent.contextMenu(cell, { clientX: rect.left + 8, clientY: rect.top + rect.height / 2, button: 2 });
  await expect(notTaken).toBe(true);
  await new Promise((r) => setTimeout(r, 150));
  await expect(screen.queryByTestId(menuTestId)).toBeNull();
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
  // The menu takes the focus a beat after it shows — a key pressed before that goes to the page.
  await waitFor(() => expect(menu.contains(document.activeElement)).toBe(true), { timeout: 3000 });

  return { menu, x: Math.round(rect.right), y: Math.round(rect.bottom) };
}

/** The old name, kept so the stories written for the right-click run on: it now pins "nothing of ours", then the ⋯. */
export const rightClickRow = openRowMenu;

/** Taps a phone block's ⋯ (or clicks a desktop row's) and waits for the sheet or menu it opens. */
export async function openRowSheet(dots: HTMLElement, menuTestId: string): Promise<HTMLElement> {
  await userEvent.click(dots);
  const sheet = await screen.findByTestId(menuTestId, {}, { timeout: 3000 });
  await waitFor(() => expect(sheet).toBeVisible(), { timeout: 5000 });

  return sheet;
}

/** Picks one item of an open menu or sheet, once it can take the click. */
export async function pickRowMenuItem(menu: HTMLElement, testId: string): Promise<void> {
  const item = within(menu).getByTestId(testId);
  await waitFor(() => expect(item).toBeVisible(), { timeout: 5000 });
  await userEvent.click(item);
}

/** The test ids of an open menu / sheet, top to bottom — its title, its items and the rule before a risky one. */
export const rowMenuOrder = (menu: HTMLElement) =>
  [...menu.querySelectorAll("[data-testid]")].map((el) => el.getAttribute("data-testid")).filter((id) => id !== null);
