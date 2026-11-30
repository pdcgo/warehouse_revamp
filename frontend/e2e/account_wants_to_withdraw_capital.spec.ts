import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { asRoot, call, root, login as tokenOf, signInAs, today } from "./metric_ground";

// selling owner · admin · warehouse owner want to record the owner's capital — the checks behind
// docs/acceptances/financial_account/capital.md, when *withdraw capital* (givens 9–11). An acceptance has no test file of
// its own (docs/acceptances/guide.md): one test.describe per given (its case in parentheses VERBATIM), per role a test,
// one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text — a then's `<i>…</i>,`
// reads "… , …" there, so given 9's expense then carries that space). A step that is no then is named `regression: …`.
// account_wants_to_add_capital.spec.ts is the other direction of the same dialog (givens 1–8).
//
// Business rules (docs/business/financial_account/context_decision.md):
// - capital-joins-the-types — Add / Withdraw Capital is the owner's own money: one `capital` row on the account, signed
//   by the direction picked (the amount is typed positive; Withdraw posts it minus), never revenue, an expense or an
//   adjustment.
// - prive-and-deposit-on-pengeluaran-are-the-accounts-capital — on a SELLING team's account a withdrawal is Expenses'
//   Prive: one record shown on both pages (through FinancialAccountCapitalRecorded, polled), marked *Recorded on the
//   account page*, the month total rising and Spending untouched. A WAREHOUSE team has no expense page: its capital stays
//   on the account.
// - below-zero-is-warned-never-refused — a row that takes an account below zero posts, and the account shows a warning
//   while it stays there (its page and the Akun list). The capital dialog is to warn BEFORE saving (given 11, as the
//   transfer dialog's `transfer-below-zero` does) — ⚠ not built: that check is its own `test.fail` per role.
// - Analytic: Account changes (metrics/financial_accounts) carries a signed `capital` column per account; Expenses
//   (metrics/expenses) its `prive` field and `total` (spending − money in + capital out − capital in: Prive raises it).
//
// THE WHEN, as the person does it: on the account's page (/financial-accounts/<id>), ⋯ (account-actions-<id>) → Add /
// Withdraw Capital (account-capital-<id>) → the dialog (`capital`): Withdraw capital (`capital-out`), the amount
// (`capital-amount`), the day the money moved (`capital-on`, today by default), the note (`capital-note`), Save
// (`capital-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team and one warehouse team with a
// person of every moving role; given 9 gives each selling role a team of ITS OWN (the month's Expenses totals and the
// Expenses metric are the team's, so they read exactly this test's prive). Per role and given a BCA of its own (names
// carry the given and the role): Rp 5.000.000 for givens 9–10, Rp 1.000.000 for given 11 — one for the save, one for
// the not-built warning (which never saves).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-withdraw-capital-pass-1";

type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side; code: string };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling", code: "O" };
const SADM: Role = { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sadm", side: "selling", code: "A" };
const WOWN: Role = { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wown", side: "warehouse", code: "W" };

const MOVERS: Role[] = [SOWN, SADM, WOWN];
const SIDES: Side[] = ["selling", "warehouse"];

// The givens' cases, verbatim from capital.md — the marking script finds the tests by them.
const C9 = `active bank BCA Rp 5.000.000 · withdraw Rp 2.000.000 · today · note "prive November"`; // givens 9 and 10
const C11 = "active bank BCA Rp 1.000.000 · withdraw Rp 1.500.000";

const NOTE = "prive November";
const WITHDRAW = 2_000_000;
const BCA_5M = 5_000_000;
const BCA_1M = 1_000_000;
const WITHDRAW_11 = 1_500_000;

const CAPITAL_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountCapital";
const CHANGES = "metrics/financial_accounts";
const EXPENSES = "metrics/expenses";
const OTHER = 4; // ExpenseKind.OTHER — Lainnya

// A username is lowercase letters and digits only.
const username = (key: string) => `e2ewdc${key}${SUFFIX}`;
const teamName = (s: Side) => `E2E Withdraw Capital ${s} ${SUFFIX}`;
const g9TeamName = (r: Role) => `E2E Withdraw Capital 9 ${r.key} ${SUFFIX}`;
const bcaName = (g: string, key: string) => `E2E WDC BCA ${g} ${key} ${SUFFIX}`;

// Rupiah as the app prints it: "Rp 3.000.000", "−Rp 500.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;
// A figure as Expenses and Analytic write it: a negative carries a minus before Rp (typographic or plain).
const money = (n: number) => new RegExp(`^${n < 0 ? "[-−]" : ""}Rp ${Math.abs(n).toLocaleString("id-ID").replace(/\./g, "\\.")}$`);
// proto3 JSON leaves a zero out — read it as 0.
const z = (v: number | undefined) => v ?? 0;

const ground = {
  team: {} as Record<Side, string>,
  // given 9: each selling role's own team
  g9Team: {} as Record<string, string>,
  // `${given}-${key}` → that role's BCA for the given ("11w" = given 11's warning check)
  bca: {} as Record<string, string>,
};
const slot = (g: string, r: Role) => `${g}-${r.key}`;
// Given 9's selling roles sign in as a person of their own team; everybody else as the side team's person.
const g9User = (r: Role) => username(`g9${r.key}`);

// The browser keeps Jakarta's clock, as every person using the warehouse does: the dialog pre-fills the BROWSER's day
// while the checks ask for Jakarta's today, and the e2e PC's runner is UTC (the two differ from 00:00 to 07:00 WIB).
test.use({ timezoneId: "Asia/Jakarta" });
test.describe.configure({ timeout: 150_000 });

// ── the API ──────────────────────────────────────────────────────────────────────────────────────────────────────────

type LogRow = { id: string; changeType?: string; change?: number; balanceAfter?: number; description?: string; occurredAt?: string };

/** Every row of an account's statement, newest entry first, asked as `token`. */
async function rowsOf(token: string, teamId: string, accountId: string): Promise<LogRow[]> {
  const res = await call<{ items?: { log?: { mapData?: Record<string, LogRow> } }[] }>(
    token,
    "financial_account.v1.FinancialAccountService/FinancialAccountLogList",
    { teamId, filter: { accountId }, dataRequest: ["FINANCIAL_ACCOUNT_LOG_LIST_DATA_TYPE_LOG"], page: { page: 1, limit: 50 } },
  );
  const rows: LogRow[] = [];
  for (const item of res.items ?? []) rows.push(...Object.values(item.log?.mapData ?? {}));

  return rows.sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));
}

const capitalsOf = async (token: string, teamId: string, accountId: string) =>
  (await rowsOf(token, teamId, accountId)).filter((r) => r.changeType === "FINANCIAL_ACCOUNT_CHANGE_TYPE_CAPITAL");

/** A BCA of the team's, opened today at `opening`. */
async function bca(teamId: string, name: string, number: string, opening: number) {
  const res = await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
    teamId,
    type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
    provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
    name,
    holderName: "E2E",
    accountNumber: number,
    openingBalance: opening,
    openingOn: today(),
  });

  return String(res.account.id);
}

// ── the ground ───────────────────────────────────────────────────────────────────────────────────────────────────────

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const s of SIDES) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: teamName(s),
      teamCode: s === "selling" ? `WDSL${SUFFIX}` : `WDWH${SUFFIX}`, // at most 10 characters
      type: s === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.team[s] = teamId;

    for (const r of MOVERS.filter((x) => x.side === s)) {
      await asRoot("user.v1.UserService/CreateUser", {
        teamId,
        username: username(r.key),
        password: PASSWORD,
        name: `Withdraw ${r.given} ${SUFFIX}`,
        role: r.role,
      });
    }
  }

  // Given 9: each selling role's own team, its person, its BCA of Rp 5.000.000.
  for (const r of [SOWN, SADM]) {
    const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      name: g9TeamName(r),
      teamCode: `WD9${r.code}${SUFFIX}`,
      type: "TEAM_TYPE_SELLING",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.g9Team[r.key] = teamId;
    await asRoot("user.v1.UserService/CreateUser", {
      teamId,
      username: g9User(r),
      password: PASSWORD,
      name: `Withdraw 9 ${r.given} ${SUFFIX}`,
      role: r.role,
    });
    ground.bca[slot("9", r)] = await bca(teamId, bcaName("9", r.key), `E2E-WDC-9-${r.key}-${SUFFIX}`, BCA_5M);
  }

  // Given 10: the warehouse owner's BCA of Rp 5.000.000. Given 11: two BCAs of Rp 1.000.000 per moving role.
  ground.bca[slot("10", WOWN)] = await bca(ground.team.warehouse, bcaName("10", WOWN.key), `E2E-WDC-10-${WOWN.key}-${SUFFIX}`, BCA_5M);
  for (const r of MOVERS) {
    for (const g of ["11", "11w"]) {
      ground.bca[slot(g, r)] = await bca(ground.team[r.side], bcaName(g, r.key), `E2E-WDC-${g}-${r.key}-${SUFFIX}`, BCA_1M);
    }
  }
});

// ── the screen ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Signed in as `who`, in `teamId` (named `team`), on the account's page. */
async function openAccount(page: Page, who: string, teamId: string, team: string, accountId: string) {
  await signInAs(page, who, PASSWORD, teamId);
  await page.goto(`/financial-accounts/${accountId}`);
  await expect(page.getByTestId("team-switcher")).toContainText(team);
  await expect(page.getByTestId("financial-account-page")).toBeVisible();
}

/** The account's page again, re-read until its balance reads `n`. */
async function balanceIs(page: Page, accountId: string, n: number) {
  await expect(async () => {
    await page.goto(`/financial-accounts/${accountId}`);
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(n), { timeout: 3_000 });
  }).toPass({ timeout: 45_000 });
}

/** THE WHEN's door: ⋯ → Add / Withdraw Capital on the account's page, the dialog open, Withdraw capital picked. */
async function openWithdraw(page: Page, accountId: string, amount: number): Promise<Locator> {
  await page.getByTestId(`account-actions-${accountId}`).click();
  await page.getByTestId(`account-capital-${accountId}`).click();
  const dialog = page.getByTestId("capital");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByTestId("capital-amount")).toBeVisible();
  await dialog.getByTestId("capital-out").click();
  await dialog.getByTestId("capital-amount").fill(String(amount));

  return dialog;
}

/** Save pressed — the answer awaited (200) and the dialog closed. */
async function save(page: Page) {
  const answered = page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CAPITAL_RPC}`));
  await page.getByTestId("capital-save").click();
  expect((await answered).status()).toBe(200);
  await expect(page.getByTestId("capital")).toBeHidden();
}

/** A statement row's cells: Date · Type · Description · Change · Balance. */
const cellsOf = (page: Page, logId: string) => page.getByTestId(`account-log-row-${logId}`).locator("td");

/** Expenses (/expenses), re-read until the row noted `note` has come through the event: its id. */
async function expenseRowOf(page: Page, note: string): Promise<string> {
  const rows = () => page.getByTestId("expenses-table").locator('[data-testid^="expense-row-"]').filter({ hasText: note });
  await expect(async () => {
    await page.goto("/expenses");
    await expect(rows()).toHaveCount(1, { timeout: 3_000 });
  }).toPass({ timeout: 60_000 });

  return ((await rows().getAttribute("data-testid")) ?? "").replace("expense-row-", "");
}

/** The capital row of the account, its statement row on the page: Capital, the note, minus the amount. */
async function capitalRowOut(page: Page, token: string, teamId: string, account: string, amount: number, after: number) {
  const capitals = await capitalsOf(token, teamId, account);
  expect(capitals).toHaveLength(1);
  expect(capitals[0]!.change).toBe(-amount);
  expect(capitals[0]!.description ?? "").toContain(NOTE);
  expect(capitals[0]!.balanceAfter).toBe(after);
  const cells = cellsOf(page, capitals[0]!.id);
  await expect(cells.nth(1)).toHaveText("Capital");
  await expect(cells.nth(2)).toContainText(NOTE);
  await expect(cells.nth(3)).toHaveText(rp(-amount));
}

/** Analytic › Account changes by account over the last 7 days, narrowed to the account: its Capital column. */
async function financeCapitalIs(page: Page, account: string, name: string, n: number) {
  await expect(async () => {
    await page.goto(`/analytic?g=account&m=${CHANGES}&r=7d&acc=${account}`);
    await expect(page.getByTestId(`analytic-cell-${account}-capital`)).toHaveText(money(n), { timeout: 3_000 });
  }).toPass({ timeout: 40_000 });
  await expect(page.getByTestId(`analytic-row-${account}`)).toContainText(name);
}

// ── 9 · a selling team: Rp 2.000.000 out of BCA (Rp 5.000.000), today, note "prive November" ────────────────────────

test.describe(`selling owner · admin wants to record the owner's capital (${C9})`, () => {
  for (const r of [SOWN, SADM]) {
    test(`${r.given} withdraw capital (${C9})`, async ({ page }) => {
      const account = ground.bca[slot("9", r)]!;
      const teamId = ground.g9Team[r.key]!;
      const token = await tokenOf(g9User(r), PASSWORD);

      // GIVEN — BCA at Rp 5.000.000, the team's month on Expenses still empty (the team is this test's own).
      await openAccount(page, g9User(r), teamId, g9TeamName(r), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("9", r.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_5M));
      await test.step("regression: before the WHEN Expenses' month reads Rp 0, its Spending Rp 0", async () => {
        await page.goto("/expenses");
        await expect(page.getByTestId("expenses-empty")).toBeVisible();
        await expect(page.getByTestId("expenses-total")).toHaveText(money(0));
        await expect(page.getByTestId("expenses-total-spending")).toHaveText(money(0));
        await expect(page.getByTestId("expenses-total-type-prive")).toHaveCount(0);
        await page.goto(`/financial-accounts/${account}`);
        await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_5M));
      });

      // THE WHEN — Withdraw capital, Rp 2.000.000, today (the dialog's default), the note.
      const dialog = await openWithdraw(page, account, WITHDRAW);
      await test.step("regression: the dialog says the act shows on Expenses too", async () => {
        await expect.soft(dialog.getByTestId("capital-on-expenses-hint")).toBeVisible();
      });
      await dialog.getByTestId("capital-note").fill(NOTE);
      await save(page);

      await test.step("then: BCA Rp 3.000.000", async () => {
        await balanceIs(page, account, BCA_5M - WITHDRAW);
      });

      await test.step("then: a capital row out of BCA, with the note", async () => {
        await capitalRowOut(page, token, teamId, account, WITHDRAW, BCA_5M - WITHDRAW);
      });

      let expenseId = "";
      await test.step("then: recorded on expense as prive · owner takes capital , marked recorded on the account page", async () => {
        expenseId = await expenseRowOf(page, NOTE);
        await expect(page.getByTestId(`expense-type-${expenseId}`)).toHaveText("Other › Prive · owner takes capital");
        await expect(page.getByTestId(`expense-origin-${expenseId}`)).toHaveText("Recorded on the account page");
        await expect.soft(page.getByTestId(`expense-mark-${expenseId}-capital`)).toBeVisible();
        // Prive is money OUT: no money-in mark.
        await expect.soft(page.getByTestId(`expense-mark-${expenseId}-in`)).toHaveCount(0);
        await expect.soft(page.getByTestId(`expense-amount-${expenseId}`)).toHaveText(rp(WITHDRAW));
        await expect.soft(page.getByTestId(`expense-account-${expenseId}`)).toHaveAttribute("data-account-id", account);
      });

      await test.step("then: prive and month total on expense increase", async () => {
        // From Rp 0 (the GIVEN above) up by the amount: the Prive line under Other and the month total.
        const line = page.getByTestId("expenses-total-type-prive");
        await expect(line).toContainText("Prive · owner takes capital");
        await expect(line.locator(":scope > p")).toHaveText(money(WITHDRAW));
        await expect(page.getByTestId("expenses-total")).toHaveText(money(WITHDRAW));
        await expect.soft(page.getByTestId(`expenses-total-kind-${OTHER}`)).toHaveText(money(WITHDRAW));
      });

      await test.step("then: spending on expense unchanged", async () => {
        await expect(page.getByTestId("expenses-total-spending")).toHaveText(money(0));
      });

      await test.step("regression: the account still holds ONE capital row — Expenses posted nothing back", async () => {
        expect((await capitalsOf(token, teamId, account)).map((c) => c.change)).toEqual([-WITHDRAW]);
      });

      await test.step("then: recorded in finance analytic metric", async () => {
        await financeCapitalIs(page, account, bcaName("9", r.key), -WITHDRAW);
      });

      await test.step("then: recorded in expense analytic metric", async () => {
        // ExpensesMetric: the Prive field and the month's total read the amount, plus (Prive raises the total); `other`
        // stays the group's spending (0); capitalOut keeps its positive figure, capitalIn stays 0.
        await expect(async () => {
          const answer = await call<{ metricDatas: { expensesSummary?: Record<string, number | undefined> }[] }>(
            token,
            "expense.v1.ExpenseAnalyticService/MetricData",
            {
              teamId,
              groupBy: "GROUP_TYPE_SUMMARY",
              filters: [{ dateRangeFilter: { dateMin: today(), dateMax: today() } }],
              metricIds: [EXPENSES],
            },
          );
          const head = answer.metricDatas[0]!.expensesSummary ?? {};
          expect({
            prive: z(head.prive),
            total: z(head.total),
            other: z(head.other),
            capitalOut: z(head.capitalOut),
            capitalIn: z(head.capitalIn),
          }).toEqual({ prive: WITHDRAW, total: WITHDRAW, other: 0, capitalOut: WITHDRAW, capitalIn: 0 });
        }).toPass({ timeout: 30_000 });

        // …and on the Analytic screen: Expenses by day, today's row — the Prive column and the total.
        await expect(async () => {
          await page.goto(`/analytic?g=daily&m=${EXPENSES}&r=7d`);
          await expect(page.getByTestId(`analytic-cell-${today()}-prive`)).toHaveText(money(WITHDRAW), { timeout: 5_000 });
          await expect(page.getByTestId(`analytic-cell-${today()}-total`)).toHaveText(money(WITHDRAW), { timeout: 5_000 });
        }).toPass({ timeout: 30_000 });
      });
    });
  }
});

// ── 10 · a warehouse team: the same act stays on the account ─────────────────────────────────────────────────────────

test.describe(`warehouse owner wants to record the owner's capital (${C9})`, () => {
  test(`${WOWN.given} withdraw capital (${C9})`, async ({ page }) => {
    const account = ground.bca[slot("10", WOWN)]!;
    const teamId = ground.team.warehouse;
    const token = await tokenOf(username(WOWN.key), PASSWORD);

    await openAccount(page, username(WOWN.key), teamId, teamName("warehouse"), account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("10", WOWN.key));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_5M));

    // THE WHEN — Withdraw capital, Rp 2.000.000, today, the note.
    const dialog = await openWithdraw(page, account, WITHDRAW);
    await test.step("regression: a warehouse's dialog has no Expenses line — it has no expense page", async () => {
      await expect.soft(dialog.getByTestId("capital-on-expenses-hint")).toHaveCount(0);
    });
    await dialog.getByTestId("capital-note").fill(NOTE);
    await save(page);

    await test.step("then: BCA Rp 3.000.000", async () => {
      await balanceIs(page, account, BCA_5M - WITHDRAW);
    });

    await test.step("then: a capital row out of BCA, with the note", async () => {
      await capitalRowOut(page, token, teamId, account, WITHDRAW, BCA_5M - WITHDRAW);
    });

    await test.step("then: recorded in finance analytic metric", async () => {
      await financeCapitalIs(page, account, bcaName("10", WOWN.key), -WITHDRAW);
    });
  });
});

// ── 11 · Rp 1.500.000 out of BCA (Rp 1.000.000) — below zero ─────────────────────────────────────────────────────────

test.describe(`selling owner · admin · warehouse owner wants to record the owner's capital (${C11})`, () => {
  for (const r of MOVERS) {
    test(`${r.given} withdraw capital (${C11})`, async ({ page }) => {
      const account = ground.bca[slot("11", r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("11", r.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

      // THE WHEN — Withdraw capital, Rp 1.500.000 (more than BCA holds), today.
      await openWithdraw(page, account, WITHDRAW_11);
      await test.step("regression: going below zero is never refused — Save stays enabled, nothing posted before it", async () => {
        await expect(page.getByTestId("capital-save")).toBeEnabled();
        expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
      });
      await save(page);

      await test.step("then: saved, BCA −Rp 500.000 marked below zero", async () => {
        const after = BCA_1M - WITHDRAW_11;
        // On the account's page: −Rp 500.000, red with its ⚠, and the line under the strip.
        await balanceIs(page, account, after);
        const balance = page.getByTestId("account-detail-balance");
        await expect(balance).toHaveAttribute("data-below-zero", "true");
        await expect(page.getByTestId("account-detail-balance-below-zero")).toBeVisible();
        await expect(page.getByTestId("account-detail-below-zero")).toBeVisible();
        const [row] = await capitalsOf(token, teamId, account);
        expect(row?.change).toBe(-WITHDRAW_11);
        expect(row?.balanceAfter).toBe(after);
        // …and on the Akun list, narrowed to this BCA: its row marked below zero too.
        await page.goto(`/financial-accounts?q=${encodeURIComponent(bcaName("11", r.key))}`);
        const listed = page.getByTestId(`account-balance-${account}`);
        await expect(listed).toContainText(rp(after));
        await expect(listed).toHaveAttribute("data-below-zero");
        await expect(page.getByTestId(`account-balance-${account}-below-zero`)).toBeVisible();
      });
    });

    test(`${r.given} withdraw capital (${C11}) — the warning before saving`, async ({ page }) => {
      test.fail(
        true,
        "🚧 not built — the capital dialog draws no below-zero warning before Save (the transfer dialog's `transfer-below-zero` has no capital twin); the then stays ⬜ untested",
      );
      const account = ground.bca[slot("11w", r)]!;
      const teamId = ground.team[r.side];
      const token = await tokenOf(username(r.key), PASSWORD);

      await openAccount(page, username(r.key), teamId, teamName(r.side), account);
      await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("11w", r.key));
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

      // THE WHEN, up to Save — Withdraw capital, Rp 1.500.000; Save is not pressed.
      const dialog = await openWithdraw(page, account, WITHDRAW_11);
      await expect(page.getByTestId("capital-save")).toBeEnabled();

      await test.step("then: warned before saving that BCA will be below zero", async () => {
        // Whatever the warning is named (the transfer's twin, or any line saying so), it is in the dialog before Save.
        const warning = dialog.getByTestId("capital-below-zero").or(dialog.getByText(/below zero/i)).first();
        await expect(warning).toBeVisible({ timeout: 5_000 });
        await expect(warning).toContainText(bcaName("11w", r.key));
        // Warned, never refused: Save still enabled — and nothing posted before it is pressed.
        await expect(page.getByTestId("capital-save")).toBeEnabled();
        expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
      });
    });
  }
});
