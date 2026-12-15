import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { signIn } from "../session";
import { API_URL } from "../env";
import { expenseCardValue } from "../shared/expense_strip";

// ── adjust expense — docs/acceptances/financial_account/expense.md (§ adjust and cancel), its e2e given as selling:owner
//
// Decision e2e-tests-one-role: an e2e given runs as its ONE role cell — selling:owner. This spec checks given 46 (e2e)
// — expense Rp 500.000 · reduce Rp 100.000 → adjust expense → `expense shows now Rp 400.000`. The same test reads the
// lower thens of that case: given 47's `adjustment row added on the expense's day` and `correction counted in expense
// analytic metric on the day it was made` (unittest), given 48's `paying account gets Rp 100.000 back` (integration).
// Removed — each proven by a cheaper test (EU = backend/services/expense_service/expense_v1/expense_acceptance_test.go,
// AD = backend/cmd/app_development/expense_acceptance_test.go, EX = frontend/src/pages/expenses/stories/Rows.stories.tsx):
// - selling:admin's given-46 test — its role is proven by EU
//   TestExpenseAcceptance_47_AdjustRowOnTheExpensesDayMetricOnTheDayMade and AD TestExpenseAcceptance_48_AReductionComesBack.
// - (expense Rp 500.000 · add Rp 50.000), both roles — doc 49 → AD TestExpenseAcceptance_49_AnAdditionLeavesTheAccount;
//   its step `regression: the expense counts for Rp 550.000, the correction is its own row` went with it — pinned by EU
//   TestExpenseAcceptance_47_AdjustRowOnTheExpensesDayMetricOnTheDayMade and EX ACorrectedExpenseReadsBoth.
// - (expense Rp 400.000 · reduce Rp 450.000), both roles — doc 50 → EU TestExpenseAcceptance_50_CannotReduceBelowZero.
//
// Seed words → this spec's data: the expense = Operasional › Listrik Rp 500.000, paid from Account 1 = the seat's
// "E2E Adj BCA 46O <suffix>" (bank BCA, opened at Rp 10.000.000, operational) · User 1 = the seat's selling:owner user.
//
// Business rules:
// - every-correction-is-a-signed-adjustment (docs/business/analytic/context_decision.md): an expense is never edited —
//   a correction is a row of its own, signed, naming the expense it fixes; the expense keeps the amount typed and says
//   what it counts for now.
// - an-adjustment-counts-on-the-day-it-fixes (same file): on the Expenses page the correction sits on the EXPENSE's day,
//   so the month that holds the mistake becomes correct.
// - an-expense-correction-counts-on-the-day-it-is-made (docs/business/analytic/rpc_provide_decision.md): in Analytic the
//   correction counts on the day it is MADE — the expense's day keeps its figure, past days never change.
// - a-correction-follows-the-expenses-account (docs/business/financial_account/context_decision.md): the correction posts
//   to the account the original named in Paid from, by the signed difference; the dialog shows it read-only.
//
// The WHEN, as the person does it: Biaya (/expenses, on the expense's month) → the row's ⋯ (`expense-actions-<id>`) →
// Adjust (`expense-adjust-<id>`) → Reduce (`adjust-direction-reduce`) → the correction's amount (`adjust-amount`, the
// correction, never the new total) → Save (`submit-adjust`). Done THROUGH THE DIALOG by the owner.
//
// GROUND (beforeAll, as root, through the API) — one SELLING TEAM, root its owner, the selling:owner user its member,
// Account 1 opened at Rp 10.000.000 five days ago (active — any-active-account-pays), and the given's expense, paid from it
// (Operasional › Listrik Rp 500.000), typed by root THREE DAYS AGO (Jakarta) — so "the expense's day" and "the day it
// was made" (today) are two different days. Before the WHEN the account's post of the expense is seen landed (its
// balance is polled — the post is event-driven: expense_service publishes, the Pub/Sub emulator pushes,
// financial_account's listener posts).
//
// How the thens are read:
// - `adjustment row added on the expense's day` — the ExpenseAdjust answer's correction is dated the expense's day
//   (three days ago, not today) and signed −100.000; the list gains exactly that row: the Adjustment badge
//   (`expense-adjustment-<id>`), −Rp 100.000, and the SAME date cell as the expense's own row.
// - `expense shows now Rp 400.000` — the expense row keeps Rp 500.000 (`expense-amount-<id>`) and reads
//   "now Rp 400.000" (`expense-net-<id>`); the Total card of the expense's month (`expenses-card-total-value`, the month
//   card's Total until #460 — the-expenses-list-takes-the-list-shape) reads Rp 400.000.
// - `paying account gets Rp 100.000 back` — the account's own page, polled: Rp 9.500.000 before the WHEN → Rp 9.600.000.
// - `correction counted in expense analytic metric on the day it was made` — Analytic › Expenses by day (7 days), read
//   as the owner: before the WHEN the expense's day reads Rp 500.000 and today has nothing; after it today reads
//   −Rp 100.000 (Total and Operational) and the expense's day still reads Rp 500.000.

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-adjust-pass-1";
const OPENING = 10_000_000;
const EXPENSES_METRIC = "metrics/expenses";
const ADJUST = "expense.v1.ExpenseService/ExpenseAdjust";

const rp = (n: number) => `Rp ${new Intl.NumberFormat("id-ID").format(n)}`;
/** A signed figure as the screens write it — the typographic minus before "Rp" (or a plain hyphen). */
const minusRp = (n: number) => new RegExp(`^[-−]${rp(n).replace(/\./g, "\\.")}$`);

/** A Jakarta day `ago` days before today — the business's day. */
const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
const TODAY = day(0);
// The expense's day: three days back, so the correction's two days (the expense's, the one it is made on) differ.
const EARLIER = day(3);
const OPENING_ON = day(5);

// The given's one role cell — selling:owner.
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "O", word: "Owner" } as const;

// The given's expense — Rp 500.000, three days ago.
const EXPENSE = { amount: 500_000, on: EARLIER } as const;

// The owner's ground.
interface Seat {
  tag: string;
  team: string;
  account: string;
  accountName: string;
  expense: string;
  username: string;
}
let seat: Seat | undefined;
const theSeat = (): Seat => {
  if (!seat) throw new Error(`no ground for given 46 · ${OWNER.given}`);

  return seat;
};

test.describe.configure({ timeout: 150_000 });

// An RPC as the signed-in person — the status and the JSON, so a refusal is asserted as well as a success.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: Record<string, any> }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ?? window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, json: (await res.json()) as Record<string, any> };
    },
    [method, body, API_URL] as const,
  );
}

// The same, failing by name when refused.
async function rpc<T = Record<string, any>>(page: Page, method: string, body: unknown): Promise<T> {
  const res = await send(page, method, body);
  if (res.status !== 200) throw new Error(`${method}: ${res.status} ${JSON.stringify(res.json)}`);

  return res.json as T;
}

// GROUND for the owner: its selling team, its selling:owner user, its operational account, the given's expense.
async function makeSeat(page: Page): Promise<Seat> {
  const tag = `46${OWNER.key}`;
  const team = (
    await rpc<{ team: { id: string } }>(page, "team.v1.TeamService/TeamCreate", {
      type: "TEAM_TYPE_SELLING",
      name: `E2E Adj ${tag} ${SUFFIX}`,
      // A team code is at most 10 characters: J + the tag (3) + the suffix (6).
      teamCode: `J${tag}${SUFFIX}`,
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;

  // A username is lowercase letters and digits only.
  const username = `e2eadj${tag}${SUFFIX}`.toLowerCase();
  await rpc(page, "user.v1.UserService/CreateUser", {
    teamId: team,
    username,
    password: PASSWORD,
    name: `Adj ${tag} ${OWNER.word} ${SUFFIX}`,
    role: OWNER.role,
  });

  const accountName = `E2E Adj BCA ${tag} ${SUFFIX}`;
  const account = (
    await rpc<{ account: { id: string } }>(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: accountName,
      holderName: "E2E",
      accountNumber: `E2E-ADJ-${tag}-${SUFFIX}`,
      openingBalance: OPENING,
      openingOn: OPENING_ON,
    })
  ).account.id;

  const g = EXPENSE;
  const expense = (
    await rpc<{ expense: { id: string } }>(page, "expense.v1.ExpenseService/ExpenseCreate", {
      teamId: team,
      kind: "EXPENSE_KIND_OPERATIONAL",
      type: "EXPENSE_TYPE_ELECTRICITY",
      amount: g.amount,
      occurredAt: g.on,
      note: `e2e adjust electricity ${tag} ${SUFFIX}`,
      financeAccountId: account,
    })
  ).expense.id;

  return { tag, team, account, accountName, expense, username };
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await signIn(page, ROOT_USERNAME, ROOT_PASSWORD);

  seat = await makeSeat(page);

  await page.close();
});

// The role user, signed in, working in its seat's team (the active team is per tab, in sessionStorage — TeamContext).
async function signInAs(page: Page, s: Seat) {
  await signIn(page, s.username, PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), s.team);
}

// Biaya on the month that holds `on` — it opens on this month; the expense may sit in the last one, opened by its month
// link `?month=YYYY-MM` (since #460 the period is a date range picker, and an old month link still opens that month —
// the-expenses-list-takes-the-list-shape).
async function openExpenses(page: Page, on: string) {
  const month = on.slice(0, 7);
  await page.goto(month === TODAY.slice(0, 7) ? "/expenses" : `/expenses?month=${month}`);
  await expect(page.getByTestId("expenses-table")).toBeVisible();
}

// The account's own page, re-read until the listener's post has landed.
async function balanceIs(page: Page, account: string, text: string) {
  await expect(async () => {
    await page.goto(`/financial-accounts/${account}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(text, { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

// The Adjust dialog of the seat's expense, opened from its row, the direction and the correction typed.
async function openAdjust(page: Page, s: Seat, direction: "reduce" | "add", amount: number) {
  await expect(page.getByTestId(`expense-row-${s.expense}`)).toBeVisible();
  await page.getByTestId(`expense-actions-${s.expense}`).click();
  await page.getByTestId(`expense-adjust-${s.expense}`).click();
  const dialog = page.getByTestId("adjust-expense-dialog");
  await expect(dialog).toBeVisible();
  // The original's account, read-only (a-correction-follows-the-expenses-account).
  await expect.soft(page.getByTestId("adjust-paid-from")).toContainText(s.accountName);
  await page.getByTestId(`adjust-direction-${direction}`).click();
  await page.getByTestId("adjust-amount").fill(String(amount));

  return dialog;
}

// WHEN — adjust expense: the dialog saved; the correction ExpenseAdjust answered with.
async function adjust(
  page: Page,
  s: Seat,
  direction: "reduce" | "add",
  amount: number,
  after: number,
): Promise<{ id: string; occurredAt: string; amount: number }> {
  const dialog = await openAdjust(page, s, direction, amount);
  await expect(page.getByTestId("adjust-after")).toContainText(rp(after));
  await expect(page.getByTestId("submit-adjust")).toBeEnabled();

  const [answer] = await Promise.all([
    page.waitForResponse((res) => res.url().endsWith(`/warehouse.${ADJUST}`)),
    page.getByTestId("submit-adjust").click(),
  ]);
  expect(answer.status(), "ExpenseAdjust").toBe(200);
  const body = (await answer.json()) as { adjustment: { id: string; occurredAt: string; amount: number } };
  await expect(dialog).toBeHidden();

  return body.adjustment;
}

// Analytic › Expenses by day, over 7 days, as the signed-in person; re-read until `check` holds (the fold is an event).
async function expensesByDay(page: Page, check: () => Promise<void>) {
  await expect(async () => {
    await page.goto(`/analytic?g=daily&m=${EXPENSES_METRIC}&r=7d`);
    await expect(page.getByTestId("analytic-table")).toBeVisible({ timeout: 5_000 });
    await check();
  }).toPass({ timeout: 45_000 });
}

/** Nothing on `d`: a zero-net key is dropped (no row), or its cell reads 0 / "—". */
async function nothingOn(page: Page, d: string, field: string) {
  const cell = page.getByTestId(`analytic-cell-${d}-${field}`);
  if ((await cell.count()) > 0) {
    await expect(cell).toHaveText(/^(Rp 0|—|0)$/, { timeout: 3_000 });
  }
}

// Given 46 (e2e) — the owner reduces a Rp 500.000 expense by Rp 100.000.
test.describe("selling:owner wants to correct a cost (expense Rp 500.000 · reduce Rp 100.000)", () => {
  test("selling:owner adjust expense (expense Rp 500.000 · reduce Rp 100.000)", async ({ page }) => {
    const s = theSeat();
    const g = EXPENSE;
    await signInAs(page, s);

    // The given: the expense's post has landed on the account, and Analytic reads it on its own day, nothing today.
    await balanceIs(page, s.account, rp(OPENING - g.amount));
    await expensesByDay(page, async () => {
      await expect(page.getByTestId(`analytic-cell-${EARLIER}-total`)).toHaveText(rp(g.amount), { timeout: 3_000 });
      await nothingOn(page, TODAY, "total");
    });

    // WHEN — adjust expense: reduce by Rp 100.000.
    await openExpenses(page, g.on);
    const adjustment = await adjust(page, s, "reduce", 100_000, 400_000);

    await test.step("then: adjustment row added on the expense's day", async () => {
      // The correction itself: signed, dated the expense's day (three days ago), not the day it was made.
      expect.soft(adjustment.occurredAt).toBe(EARLIER);
      expect.soft(adjustment.occurredAt).not.toBe(TODAY);
      expect.soft(Number(adjustment.amount)).toBe(-100_000);
      // On the list: exactly the expense and this one row, badged, signed, on the same date cell as the expense.
      await expect.soft(page.locator('[data-testid^="expense-row-"]')).toHaveCount(2);
      const row = page.getByTestId(`expense-row-${adjustment.id}`);
      await expect.soft(row.getByTestId(`expense-adjustment-${adjustment.id}`)).toHaveText("Adjustment");
      await expect.soft(row.getByTestId(`expense-amount-${adjustment.id}`)).toHaveText(minusRp(100_000));
      const expenseDay = (await page.getByTestId(`expense-date-${s.expense}`).textContent())?.trim() ?? "";
      expect.soft(expenseDay).not.toBe("");
      await expect.soft(row.getByTestId(`expense-date-${adjustment.id}`)).toHaveText(expenseDay);
    });

    await test.step("then: expense shows now Rp 400.000", async () => {
      const row = page.getByTestId(`expense-row-${s.expense}`);
      await expect.soft(row.getByTestId(`expense-amount-${s.expense}`)).toHaveText(rp(500_000));
      await expect.soft(row.getByTestId(`expense-net-${s.expense}`)).toHaveText(`now ${rp(400_000)}`);
      await expect.soft(expenseCardValue(page, "total")).toHaveText(rp(400_000));
    });

    await test.step("then: paying account gets Rp 100.000 back", async () => {
      await balanceIs(page, s.account, rp(OPENING - g.amount + 100_000));
    });

    await test.step("then: correction counted in expense analytic metric on the day it was made", async () => {
      await expensesByDay(page, async () => {
        await expect(page.getByTestId(`analytic-cell-${TODAY}-total`)).toHaveText(minusRp(100_000), { timeout: 3_000 });
        await expect(page.getByTestId(`analytic-cell-${TODAY}-operational`)).toHaveText(minusRp(100_000), { timeout: 3_000 });
        // The expense's day never changes.
        await expect(page.getByTestId(`analytic-cell-${EARLIER}-total`)).toHaveText(rp(g.amount), { timeout: 3_000 });
      });
    });
  });
});
