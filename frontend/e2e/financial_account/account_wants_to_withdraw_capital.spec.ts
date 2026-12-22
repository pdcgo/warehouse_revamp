import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login as tokenOf, signInAs, today } from "../shared/metric_ground";

// selling:owner wants to record the owner's capital — the e2e given of docs/acceptances/financial_account/capital.md,
// when *withdraw capital*, run as ONE role, selling:owner (decision e2e-tests-one-role: who may do what is proven by the
// Go tests): given 15 (Account 1 Rp 1.000.000 · withdraw Rp 1.500.000 — below zero, warned, never refused). One
// test.describe for the given (its case in parentheses VERBATIM), one test.step("then: …") per then (acceptance_mark.py
// matches the literal text); its then "warned before saving …" is its own test (built in #477 — the dialog's
// `capital-below-zero` line, the transfer dialog's twin), so its Account 1 never saves. A step that is no then is named
// `regression: …`. account_wants_to_add_capital.spec.ts is the other direction of the dialog.
// Seed words → data: Account 1 = this test's "E2E WDC BCA 15 sown <SUFFIX>" (bank BCA; "E2E WDC BCA 15w sown <SUFFIX>" in the warning's test).
//
// Removed, each proven by a cheaper test: the selling:admin and warehouse:owner tests of 15; given 12 (unittest) → FA
// TestCapitalAcceptance_12_WithdrawIsACapitalRowOut and 13 (integration) → AD
// TestCapitalAcceptance_13_WithdrawIsAPriveOnExpense (Account 1 Rp 5.000.000 · withdraw Rp 2.000.000 · note "prive
// November"); 14 (warehouse:owner) → FA TestCapitalAcceptance_14_WarehouseOwnerWithdraws. Their `regression:` steps went
// with them: the Expenses reading before the WHEN (a precondition); "the dialog says the act shows on Expenses too" —
// pinned by add_capital's given-1 test (the same Setor/Tarik dialog); "the account still holds ONE capital row — Expenses
// posted nothing back" — pinned by account_wants_to_see_capital_on_expenses.spec.ts › "a selling team's Setor and Tarik
// Modal: one Biaya row each, one capital row each" + expense_v1
// TestCapitalFromAccount_ASellingTeamsSetorAndTarikAreOneRecordOnBiaya; the warehouse's "no Expenses line" — pinned by
// account_wants_to_see_capital_on_expenses.spec.ts › "a warehouse team's Setor Modal stays on the account page — no line,
// nothing on Biaya" + expense_v1 TestCapitalFromAccount_AWarehouseTeamsStaysOffBiaya.
// FA = backend/services/financial_account_service/financial_account_v1/capital_acceptance_test.go · AD =
// backend/cmd/app_development/financial_account_acceptance_test.go.
//
// Business rules (docs/business/financial_account/context_decision.md): capital-joins-the-types (Withdraw posts one
// `capital` row, minus the amount typed); below-zero-is-warned-never-refused — a row that takes an account below zero
// posts, and the account shows a warning while it stays there (its page and the Akun list). The capital dialog is to
// warn BEFORE saving (as the transfer dialog's `transfer-below-zero` does) — built in #477: under the amount
// `capital-after` reads the account after the act, and on Tarik Modal past zero `capital-below-zero` says so; Save stays
// enabled (warned, never refused).
//
// THE WHEN, as the person does it: on the account's page (/financial-accounts/<id>), ⋯ (account-actions-<id>) → Add /
// Withdraw Capital (account-capital-<id>) → the dialog (`capital`): Withdraw capital (`capital-out`), the amount
// (`capital-amount`), the day the money moved (`capital-on`, today by default), Save (`capital-save`).
//
// GROUND (beforeAll, as root, through the API from the test runner): one selling team with the owner, and Account 1 at
// Rp 1.000.000 twice — one for the save, one for the warning (which never saves).

const SUFFIX = Date.now().toString().slice(-6);
const PASSWORD = "e2e-withdraw-capital-pass-1";

type Role = { given: string; role: string; key: string };

const SOWN: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" };

// The given's case, verbatim from capital.md — the marking script finds the tests by it.
const C15 = "Account 1 Rp 1.000.000 · withdraw Rp 1.500.000";

const BCA_1M = 1_000_000;
const WITHDRAW = 1_500_000;

const CAPITAL_RPC = "financial_account.v1.FinancialAccountService/FinancialAccountCapital";

// A username is lowercase letters and digits only.
const username = (key: string) => `e2ewdc${key}${SUFFIX}`;
const TEAM = `E2E Withdraw Capital selling ${SUFFIX}`;
const bcaName = (g: string) => `E2E WDC BCA ${g} ${SOWN.key} ${SUFFIX}`;

// Rupiah as the app prints it: "Rp 3.000.000", "−Rp 500.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

const ground = {
  team: "",
  // Account 1 for the save, and its twin for the warning
  bca: "",
  bcaWarn: "",
};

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

  const team = await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
    name: TEAM,
    teamCode: `WDSL${SUFFIX}`, // at most 10 characters
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  ground.team = String(team.team.id);
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: username(SOWN.key),
    password: PASSWORD,
    name: `Withdraw ${SOWN.given} ${SUFFIX}`,
    role: SOWN.role,
  });

  // Given 15: Account 1 at Rp 1.000.000, twice — one for the save, one for the warning.
  ground.bca = await bca(ground.team, bcaName("15"), `E2E-WDC-15-${SOWN.key}-${SUFFIX}`, BCA_1M);
  ground.bcaWarn = await bca(ground.team, bcaName("15w"), `E2E-WDC-15w-${SOWN.key}-${SUFFIX}`, BCA_1M);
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

// ── 15 · Rp 1.500.000 out of Account 1 (Rp 1.000.000) — below zero ─────────────────────────────────────────────────────

test.describe(`selling:owner wants to record the owner's capital (${C15})`, () => {
  test(`selling:owner withdraw capital (${C15})`, async ({ page }) => {
    const account = ground.bca;
    const teamId = ground.team;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    await openAccount(page, username(SOWN.key), teamId, TEAM, account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("15"));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

    // THE WHEN — Withdraw capital, Rp 1.500.000 (more than Account 1 holds), today.
    await openWithdraw(page, account, WITHDRAW);
    await test.step("regression: going below zero is never refused — Save stays enabled, nothing posted before it", async () => {
      await expect(page.getByTestId("capital-save")).toBeEnabled();
      expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
    });
    await save(page);

    await test.step("then: saved, Account 1 −Rp 500.000 marked below zero", async () => {
      const after = BCA_1M - WITHDRAW;
      // On the account's page: −Rp 500.000, red with its ⚠, and the line under the strip.
      await balanceIs(page, account, after);
      const balance = page.getByTestId("account-detail-balance");
      await expect(balance).toHaveAttribute("data-below-zero", "true");
      await expect(page.getByTestId("account-detail-balance-below-zero")).toBeVisible();
      await expect(page.getByTestId("account-detail-below-zero")).toBeVisible();
      const [row] = await capitalsOf(token, teamId, account);
      expect(row?.change).toBe(-WITHDRAW);
      expect(row?.balanceAfter).toBe(after);
      // …and on the Akun list, narrowed to this BCA: its row marked below zero too.
      await page.goto(`/financial-accounts?q=${encodeURIComponent(bcaName("15"))}`);
      const listed = page.getByTestId(`account-balance-${account}`);
      await expect(listed).toContainText(rp(after));
      await expect(listed).toHaveAttribute("data-below-zero");
      await expect(page.getByTestId(`account-balance-${account}-below-zero`)).toBeVisible();
    });
  });

  test(`selling:owner withdraw capital (${C15}) — the warning before saving`, async ({ page }) => {
    const account = ground.bcaWarn;
    const teamId = ground.team;
    const token = await tokenOf(username(SOWN.key), PASSWORD);

    await openAccount(page, username(SOWN.key), teamId, TEAM, account);
    await expect(page.getByTestId("account-name-heading")).toHaveText(bcaName("15w"));
    await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(BCA_1M));

    // THE WHEN, up to Save — Withdraw capital, Rp 1.500.000; Save is not pressed.
    const dialog = await openWithdraw(page, account, WITHDRAW);
    await expect(page.getByTestId("capital-save")).toBeEnabled();

    await test.step("then: warned before saving that Account 1 will be below zero", async () => {
      // The dialog's own line (the transfer's twin), under the amount, naming Account 1 — before Save.
      const warning = dialog.getByTestId("capital-below-zero");
      await expect(warning).toBeVisible();
      await expect(warning).toContainText(bcaName("15w"));
      // Warned, never refused: Save still enabled — and nothing posted before it is pressed.
      await expect(page.getByTestId("capital-save")).toBeEnabled();
      expect(await capitalsOf(token, teamId, account)).toHaveLength(0);
    });
    await test.step("regression: the dialog says what Account 1 holds after the act — −Rp 500.000", async () => {
      const after = dialog.getByTestId("capital-after");
      await expect(after).toContainText(bcaName("15w"));
      await expect(after).toContainText(rp(BCA_1M - WITHDRAW));
    });
  });
});
