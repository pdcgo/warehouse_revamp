import { expect } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

// BIAYA'S CARD STRIP — since #460 (docs/technical/frontend/financial_accounts_decision.md
// #the-expenses-list-takes-the-list-shape, accepted 2026-12-15). The month card is gone: the period's figures are
// READ-ONLY cards (`expenses-strip`) — Total · Biaya · Uang masuk · Modal (`expenses-strip-figures`), then one card per
// group the team may use (`expenses-strip-groups`). A card's figure is `expenses-card-<key>-value`, its text exactly the
// old figure's ("Rp 800.000"). A group's type lines (the month card drew them under the group) sit behind the card's
// *Rincian ›* (`expenses-card-<key>-detail`, only on a group with lines) — a dialog `expenses-breakdown` holding the old
// line ids `expenses-total-type-<typeKey>` / `expenses-total-type-none-<kind>` and the group's figure
// `expenses-breakdown-total`. The dialog follows the live totals while it is open, so an assertion in it still retries
// across a refetch.
//
// ⚠ The cards count the period and every filter BUT Jenis (README row 5 of the accept): picking a group or a type in
// Jenis narrows the ROWS, never the cards.

/** A group card's key, by ExpenseKind number (ADS 1 · PAYROLL 2 · OPERATIONAL 3 · OTHER 4 · STOCK_LOSS 5). */
export const EXPENSE_GROUP_KEY: Record<number, string> = {
  1: "ads",
  2: "payroll",
  3: "operational",
  4: "other",
  5: "stock-loss",
};

const keyOf = (key: string | number) => (typeof key === "number" ? EXPENSE_GROUP_KEY[key]! : key);

/** A card — `total`, `spending`, `money-in`, `capital`, or a group (its key or its ExpenseKind number). */
export function expenseCard(page: Page, key: string | number): Locator {
  return page.getByTestId(`expenses-card-${keyOf(key)}`);
}

/** A card's figure — its text is the figure alone ("Rp 800.000"). */
export function expenseCardValue(page: Page, key: string | number): Locator {
  return page.getByTestId(`expenses-card-${keyOf(key)}-value`);
}

/** Open a group card's Rincian › — the dialog holding its type lines. Close it with `closeExpenseDetails`. */
export async function openExpenseDetails(page: Page, group: string | number): Promise<Locator> {
  await page.getByTestId(`expenses-card-${keyOf(group)}-detail`).click();
  const dialog = page.getByTestId("expenses-breakdown");
  await expect(dialog).toBeVisible();

  return dialog;
}

/** Close the Rincian dialog (Escape), and wait until it has gone. */
export async function closeExpenseDetails(page: Page): Promise<void> {
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("expenses-breakdown")).toHaveCount(0);
}

/** Read a group's type lines: open its Rincian, run `check` on the dialog, close it — the dialog closed either way. */
export async function inExpenseDetails(
  page: Page,
  group: string | number,
  check: (dialog: Locator) => Promise<void>,
): Promise<void> {
  const dialog = await openExpenseDetails(page, group);
  try {
    await check(dialog);
  } finally {
    await closeExpenseDetails(page);
  }
}

/** Pick a group (`<kind>` number) or one type (`type-<typeKey>`) in the Jenis filter. */
export async function pickExpenseKind(page: Page, option: string | number): Promise<void> {
  await page.getByTestId("expenses-filter-kind").click();
  await page.getByTestId(`expenses-filter-kind-${option}`).click();
}
