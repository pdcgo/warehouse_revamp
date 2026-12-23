import { expect, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { addSampleFactsForStory } from "../../../features/analytic/sample";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { jakartaToday } from "../../../lib/jakartaDay";
import { userEvent } from "../../../lib/userEventStory";
import { formatFigure } from "../format";
import { AnalyticPage } from "../index";

// WHAT THE EXPENSE-COLUMNS STORIES SHARE (ExpenseColumns.stories.tsx, ExpenseTypeColumns.stories.tsx) — the `frontend`
// givens of docs/acceptances/analytic/expense_metric.md: `selling:owner` wants to see statistics, grouped daily, with
// one case today; the WHEN is *add analytic metric* (Add Metric › Expense › Expenses on the composer); the THEN is how
// the table draws the answer — each kind in its own column (2), each expense type's column in Biaya's words holding
// today's figure, signed as Biaya shows it (7–39, "<type> shown").
//
// THE SEED'S SELLING 1 is Toko Anggrek (15) — a selling team the analytic sample gives no expense, so today's row holds
// the case alone, whatever day the story runs (Toko Melati's sample puts rent on every 1st, payroll on every last day,
// utilities on every 10th). Its owner is signed in. The case is served by the expense stub as expense_service answers
// it (the Go acceptance tests pin that answer: expense_v1/expense_metric_acceptance_test.go): the type's own field, its
// group's — or, for money in and capital, the summary the screen does not show — and the total.

export const EXPENSES = "metrics/expenses";

/** Toko Anggrek — the seed's Selling 1 here. */
export const SELLING_1 = 15n;

/** Today, as a person in Jakarta reads it — the case's day and the table's one row. */
export const TODAY = jakartaToday();

/** The report as the given opens it: grouped daily over today, no metric yet. */
export const TodaysReport = routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic?g=daily&r=${TODAY}..${TODAY}`);

/** Every story's `beforeEach`: Selling 1's owner, signed in. */
export const asSelling1Owner = [asTeam(SELLING_1), asRole(Role.SELLING_OWNER)];

/** The given's case — one expense today in Selling 1, as the server answers its fields. Returns the cleanup. */
export const theCase = (values: Record<string, number>) => () =>
  addSampleFactsForStory(EXPENSES, { day: TODAY, team: SELLING_1.toString(), user: "61", owner: SELLING_1.toString(), values });

/** THE WHEN — add analytic metric: Add Metric › Expense › Expenses, then today's row drawn. */
export async function addExpenses(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });

  await userEvent.click(canvas.getByTestId("analytic-add-metric"));
  const menu = within(await canvas.findByTestId("analytic-metric-menu"));
  await userEvent.click(menu.getByTestId("analytic-category-expense"));
  await userEvent.click(menu.getByTestId("analytic-metric-metrics-expenses"));

  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 4000 });
  await waitFor(() => expect(canvas.getByTestId(`analytic-row-${TODAY}`)).toBeVisible(), { timeout: 4000 });

  return canvas;
}

/** A heading's words as written — the table holds some of their spaces unbreakable (inTwoLines). */
const words = (el: HTMLElement) => (el.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * THE THEN "<field> shown": a column headed `heading` (Biaya's words) whose cell on today's row reads `amount` through
 * the app's own rupiah formatter — signed as Biaya shows it (money in and Setoran modal minus).
 */
export async function shown(canvas: ReturnType<typeof within>, field: string, heading: string, amount: number) {
  await waitFor(() => expect(words(canvas.getByTestId(`analytic-sort-${field}`))).toBe(heading));
  await waitFor(() => expect(words(canvas.getByTestId(`analytic-cell-${TODAY}-${field}`))).toBe(formatFigure("money", amount)));
}
