import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { expenseCardValue } from "../shared/expense_strip";

// #170 — the expenses screen: money the business spent that NO ORDER caused.
//
// Root in A SELLING TEAM OF THIS SPEC'S OWN, created by the first test with root as its owner. The screen starts empty
// and its totals are the WHOLE month's of the team, so they must be a team only this spec writes to: in root's own
// team they also counted every expense an earlier spec (in name order, on the one shared database) had recorded there.

const SUFFIX = Date.now().toString().slice(-6);
const NOTE = `E2E electricity ${SUFFIX}`;
const TEAM_NAME = `E2E Expense Team ${SUFFIX}`;
const TEAM_CODE = `EXT${SUFFIX}`;
// The spec's own selling team — set by the first test, read by every test after it (the file is serial).
let team = "";

async function login(page: Page, username: string, password: string) {
  await signIn(page, username, password);

  // Work in the spec's own team: the active team is per tab, in sessionStorage (TeamContext) — the next page load
  // opens in it.
  if (team !== "") {
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);
  }
}

// rpc calls the API with the page's own token, so a seed runs as the person the UI is signed in as.
async function rpc<T = Record<string, unknown>>(page: Page, method: string, body: unknown): Promise<T> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");

      const res = await fetch(`${apiUrl}/warehouse.${m}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      if (!res.ok) throw new Error(`${m}: ${res.status} ${await res.text()}`);

      return res.json();
    },
    [method, body, API_URL] as const,
  ) as Promise<T>;
}

/** The period picker's label for a whole month, as its trigger writes it in English — "Dec 1, 2026 – Dec 31, 2026". */
function monthLabel(year: number, month: number): string {
  const day = (d: Date) => d.toLocaleDateString("en", { day: "numeric", month: "short", year: "numeric" });

  return `${day(new Date(year, month - 1, 1))} – ${day(new Date(year, month, 0))}`;
}

test.describe.configure({ mode: "serial" });

test("Expenses: the screen opens on this month and starts empty", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      type: "TEAM_TYPE_SELLING",
      name: TEAM_NAME,
      teamCode: TEAM_CODE,
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), team);

  await page.goto("/expenses");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);

  await expect(page.getByTestId("expenses-table")).toBeVisible();
  // Nothing narrows but the period, so the empty line names the period.
  await expect(page.getByTestId("expenses-empty")).toHaveText("No expenses in this period.");

  // The period is the primary control — a cost list without a period is meaningless, so it opens on one rather than
  // showing every cost ever recorded. Since #460 (the-expenses-list-takes-the-list-shape) it is the order list's date
  // range picker, opening on this month: its trigger names the month's first and last day.
  const period = page.getByTestId("expenses-filter-period");
  // The business's month — Jakarta's (lib/period.ts thisMonth), whatever clock the test machine is on.
  const [year, month] = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", timeZone: "Asia/Jakarta" })
    .format(new Date())
    .slice(0, 7)
    .split("-")
    .map(Number);
  await expect(period).toHaveText(monthLabel(year, month));

  // Nothing spent, so the Total card reads zero.
  await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");
});

// #170 — record a cost, correct it, then cancel it: the whole life of a number somebody typed. The expense itself
// never changes — every correction is a row of its own (every-correction-is-a-signed-adjustment).
test("Expenses: record, adjust, and cancel — the totals follow each step, every row stays (#170)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  // Every expense names the account that paid it (an-expense-must-name-the-account-that-paid) — one active
  // account for the team, so the form has something to pick.
  //
  // ⚠ Seeded BEFORE the screen opens. The form's Paid from reads the team's active accounts when the page mounts
  // and keeps that answer as reference data (api/queryClient.ts referenceQuery, 5 min), so an account created after
  // that read is offered only after a reload. Seeded after the goto, the read could land before FinancialAccountCreate
  // (the 3-worker run of 2026-11-14: Create took 435 ms) — it answered "none", and the picker stayed disabled for the
  // rest of the test.
  const account = await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: team,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name: `E2E expense ${SUFFIX}`,
    holderName: "E2E",
    accountNumber: `E2E-EXP-${SUFFIX}`,
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  // Paid from offers every active account (any-active-account-pays).

  await page.goto("/expenses");

  // RECORD.
  await page.getByTestId("open-record-cost").click();

  // The page carries this picker TWICE — once as the list filter, once in this form — so each names
  // its own testid (the filter is "expenses-filter-kind" since #460). Without that, both the trigger and every
  // option are ambiguous and a test has to select by position.
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId("expense-type-select-electricity").click(); // Operasional › Listrik — a type is picked since #99
  await page.getByTestId("expense-amount").fill("800000");
  // The date picker is a button opening a calendar (it stopped being a native <input type="date">),
  // so today is CLICKED. `[data-today]` is the day cell the calendar marks itself — no date maths in
  // the spec, and no dependence on the machine's locale for the format.
  await page.getByTestId("expense-date").click();
  await page.locator('[data-testid="expense-date-content"] [data-today]').click();
  await page.getByTestId("expense-note").fill(NOTE);
  await page.getByTestId("expense-paid-from").click();
  await page.getByTestId(`expense-paid-from-option-${account.account.id}`).click();
  await page.getByTestId("submit-cost").click();

  await expect(page.getByTestId("expenses-table")).toContainText(NOTE);
  // The amount is grouped the way money is written here (#166's CurrencyInput fed the raw digits) — the Total card.
  await expect(expenseCardValue(page, "total")).toHaveText("Rp 800.000");

  const row = page.getByTestId("expenses-table").locator("tbody tr").first();
  const id = (await row.getAttribute("data-testid"))?.replace("expense-row-", "");
  expect(id).toBeTruthy();

  // ADJUST it — because a person typed it, and people mistype (#169). The correction is typed, not the new total: 50.000
  // more. The expense keeps its 800.000 and says what it counts for now.
  await page.getByTestId(`expense-actions-${id}`).click();
  await page.getByTestId(`expense-adjust-${id}`).click();
  await page.getByTestId("adjust-direction-add").click();
  await page.getByTestId("adjust-amount").fill("50000");
  await expect(page.getByTestId("adjust-after")).toContainText("Rp 850.000");
  await page.getByTestId("submit-adjust").click();

  await expect(expenseCardValue(page, "total")).toHaveText("Rp 850.000");
  await expect(page.getByTestId(`expense-amount-${id}`)).toHaveText("Rp 800.000");
  await expect(page.getByTestId(`expense-net-${id}`)).toContainText("Rp 850.000");

  // CANCEL it — Batalkan, an adjustment of minus the whole of what it counts for. Every row STAYS: an entry that was
  // made and taken back is exactly what somebody looking at a changed total wants to see.
  await page.getByTestId(`expense-actions-${id}`).click();
  await page.getByTestId(`expense-cancel-${id}`).click();
  await page.getByTestId("confirm-action").click();

  await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");
  await expect(page.getByTestId(`expense-row-${id}`)).toContainText(NOTE);
  await expect(page.getByTestId(`expense-net-${id}`)).toContainText("Rp 0");
  // The expense and its two corrections, on the expense's day.
  await expect(page.locator('[data-testid^="expense-adjustment-"]')).toHaveCount(2);
});

// THE ACCOUNT THAT PAID MOVES (an-expense-must-name-the-account-that-paid, a-correction-follows-the-expenses-account):
// recording an expense posts it out of the account named in Paid from, and cancelling it gives the money back to that
// same account. The post travels the real way — expense_service publishes, the Pub/Sub emulator pushes to the e2e API,
// financial_account_service's listener posts — so the balance is POLLED, never read once.
test("Expenses: the account that paid goes down on record and comes back on cancel", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto("/expenses");

  const name = `E2E paid ${SUFFIX}`;
  const note = `E2E internet ${SUFFIX}`;
  const account = await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId: team,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "E2E",
    accountNumber: `E2E-PAID-${SUFFIX}`,
    // Opens at 0, so the balance below reads only what this test's expense moved.
    openingBalance: 0,
    openingOn: new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" }),
  });
  const accountId = account.account.id;

  // The account's own page, re-read until the listener's post has landed.
  const balanceIs = async (text: string | RegExp) => {
    await expect(async () => {
      await page.goto(`/financial-accounts/${accountId}`);
      await expect(page.getByTestId("account-detail-balance")).toHaveText(text, { timeout: 3_000 });
    }).toPass({ timeout: 45_000 });
  };

  await balanceIs("Rp 0");

  // RECORD — OPERATIONAL, so no shop; paid from the new account.
  await page.goto("/expenses");
  await page.getByTestId("open-record-cost").click();
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId("expense-type-select-internet").click(); // Operasional › Internet — a type is picked since #99
  await page.getByTestId("expense-amount").fill("250000");
  await page.getByTestId("expense-note").fill(note);
  await page.getByTestId("expense-paid-from").click();
  await page.getByTestId(`expense-paid-from-option-${accountId}`).click();
  await page.getByTestId("submit-cost").click();
  await expect(page.getByTestId("expenses-table")).toContainText(note);

  const row = page.getByTestId("expenses-table").locator("tbody tr").filter({ hasText: note }).first();
  const id = (await row.getAttribute("data-testid"))?.replace("expense-row-", "");
  expect(id).toBeTruthy();

  // Out of the account: 250.000, as an `expense` row naming the expense — below zero, warned, never refused. The screen
  // writes the typographic minus before "Rp" (a-negative-amount-puts-its-minus-before-rp).
  await balanceIs(/^[-−]Rp 250\.000$/);
  const top = page.getByTestId("account-log-table").getByRole("row").nth(1);
  await expect(top).toContainText(`Expense E-${id}`);

  // CANCEL — Batalkan, an adjustment of minus the whole net: the money goes back to the same account.
  await page.goto("/expenses");
  await page.getByTestId(`expense-actions-${id}`).click();
  await page.getByTestId(`expense-cancel-${id}`).click();
  await page.getByTestId("confirm-action").click();
  await expect(page.getByTestId(`expense-net-${id}`)).toContainText("Rp 0");

  await balanceIs("Rp 0");
});

// #170 — a month with nothing in it is empty, which is what makes the period filter real rather than
// decorative. The month is opened by its link — `?month=2020-01`, which since #460 (the-expenses-list-takes-the-list-
// shape) still opens that month on the date range picker; the trigger then names it, so the link is proven to have SET
// the period rather than been ignored.
test("Expenses: another month shows none of this month's expenses (#170)", async ({ page }) => {
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);
  await page.goto("/expenses?month=2020-01");

  await expect(page.getByTestId("expenses-filter-period")).toHaveText("Jan 1, 2020 – Jan 31, 2020");
  await expect(page.getByTestId("expenses-empty")).toHaveText("No expenses in this period.");
  await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");
});
