import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to choose which accounts pay — the e2e given of docs/acceptances/financial_account/account.md,
// section *account actions*, as selling:owner only (the decision e2e-tests-one-role), in a team of the owner's own:
//
//   31 (Account 1 active · Account 2 active) — when *open menu Accounts ▸ Accounts*: the sidebar's Accounts ▸ Accounts,
//      with BCA Belanja and BCA Tabungan, neither ever marked (nothing can mark an account since #247/#248).
//      then: no Mark Operational or Unmark Operational action — neither row's ⋯ holds one (Capital · Edit ─ Archive),
//            and no Operational badge is drawn on the rows
//      then: Account 1 and Account 2 offered as Paid from on a restock and an expense — the restock form's and the
//            Biaya dialog's Paid from both offer the two, with nothing said missing
//
// Business rule: docs/business/financial_account/context_decision.md#any-active-account-pays (owner, 2026-12-04,
// reverses superseded-operational-accounts-pay-for-operations): the operational mark is dropped — every form naming the
// account that paid offers every ACTIVE account of the team (never archived, never `unknown`).
// Given 31 is the rewrite (#476, owner A, 2026-12-18) of the old givens 32 (*Account 1 not operational*, Mark
// Operational) and 34 (*Account 1 operational*, Unmark Operational) — those were four `test.fail` CONFLICT tests here,
// dropped with their givens; their old `regression: … (#247)` tests are given 31's two thens now. The old 33 / 35
// (the RPC, unittest) went with FinancialAccountOperationalSet (#248); the screens' absence of the items → FL
// Operational.stories.tsx. FL = frontend/src/pages/financial-accounts/stories/.
// Kept as its own test: `regression: … (#174)` — a warehouse owner has a restock refused and records an expense paid
// from its account, one nobody marked (a-warehouse-records-its-expenses, any-active-account-pays; no Go test pins the
// restock refusal).
//
// Account 1 = "BCA Belanja" · Account 2 = "BCA Tabungan" (bank BCA, opened at Rp 0, never marked).
//
// The ground (root, once): the owner's team with BCA Belanja and BCA Tabungan; for the #174 regression a warehouse
// team, its owner, and BCA Belanja (Rp 0, never marked).

const PASSWORD = "e2e-acct-oper-pass-1";
type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side; n: number };
// n: the role's digit in its team code and account numbers.
// The givens' one role (e2e-tests-one-role).
const OWNER: Role = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling", n: 1 };
// The #174 regression's: a warehouse team raises no restock and records its expenses.
const WAREHOUSE_OWNER: Role = {
  given: "warehouse:owner",
  role: "ROLE_WAREHOUSE_OWNER",
  key: "wown",
  side: "warehouse",
  n: 3,
};

// A username is lowercase letters and digits only.
const username = (r: Role) => `e2eacoper${r.key}${SUFFIX}`;
const teamName = (r: Role) => `E2E Akun Operasional ${r.key} ${SUFFIX}`;
// At most 10 characters: "AY", the role's digit, the 6-digit SUFFIX.
const teamCode = (r: Role) => `AY${r.n}${SUFFIX}`;
// Ten digits, like a BCA number: "35", the SUFFIX, the account's digit, the role's digit. Unique app-wide
// (a-real-account-is-recorded-once) — no other spec's numbers start "35". Digits 1–2 given 31's.
const number = (tag: number, r: Role) => `35${SUFFIX}${tag}${r.n}`;

const PAYING = "BCA Belanja";
const OTHER = "BCA Tabungan";

// Given 31's case, verbatim from account.md with the tags removed — the marking script finds the test by it.
const C31 = "Account 1 active · Account 2 active";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { paying: string; other: string };
const ground = {
  // Given 31's team and accounts.
  team: "",
  account: { paying: "", other: "" } as Accounts,
  // The #174 regression's: the warehouse team and its one account, never marked.
  warehouseTeam: "",
  warehouseAccount: "",
};

// The team's accounts as FinancialAccountList answers the signed-in user's own token — the active accounts every
// Paid from picker reads since #247 (useFinancialAccountOptions sends no filter).
async function feed(page: Page, teamId: string): Promise<string[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
    page: { page: 1, limit: 200 },
  })) as { ids?: string[] };

  return (res.ids ?? []).map(String);
}

// The real contract with the signed-in user's token, answering instead of throwing — for a refusal.
async function send(page: Page, method: string, body: unknown): Promise<{ status: number; json: { code?: string } }> {
  return page.evaluate(
    async ([m, b, apiUrl]) => {
      const token =
        window.sessionStorage.getItem("warehouse_revamp.token") ??
        window.localStorage.getItem("warehouse_revamp.token");
      const res = await fetch(`${apiUrl}/warehouse.${m as string}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(b),
      });

      return { status: res.status, json: await res.json().catch(() => ({})) };
    },
    [method, body, API_URL] as const,
  );
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(240_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const open = async (teamId: string, name: string, accountNumber: string) =>
    String(
      (
        await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
          teamId,
          type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
          provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
          name,
          accountNumber,
          holderName: "PT Melati",
          openingBalance: 0,
          openingOn: today(),
        })
      ).account.id,
    );

  const makeTeam = async (r: Role, name: string, code: string) =>
    String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name,
          teamCode: code,
          type: r.side === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
  const makePerson = async (r: Role, teamId: string) =>
    String(
      (
        await api(page, "user.v1.UserService/CreateUser", {
          teamId,
          username: username(r),
          password: PASSWORD,
          name: `Akun Operasional ${r.given} ${SUFFIX}`,
          role: r.role,
        })
      ).user.id,
    );

  // Given 31: BCA Belanja and BCA Tabungan, both active, neither ever marked (nothing marks an account since #247).
  ground.team = await makeTeam(OWNER, teamName(OWNER), teamCode(OWNER));
  await makePerson(OWNER, ground.team);
  const paying = await open(ground.team, PAYING, number(1, OWNER));
  const other = await open(ground.team, OTHER, number(2, OWNER));
  ground.account = { paying, other };

  // The #174 regression's: a warehouse team, its owner, and one account nobody marks (any-active-account-pays).
  ground.warehouseTeam = await makeTeam(WAREHOUSE_OWNER, teamName(WAREHOUSE_OWNER), teamCode(WAREHOUSE_OWNER));
  await makePerson(WAREHOUSE_OWNER, ground.warehouseTeam);
  ground.warehouseAccount = await open(ground.warehouseTeam, PAYING, number(1, WAREHOUSE_OWNER));

  await page.close();
});

// The role signs in and works in the given team (the active team is per tab, in sessionStorage — TeamContext).
async function signIn(page: Page, r: Role, teamId: string) {
  await login(page, username(r), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

// The WHEN's first half, as a person does it — open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its
// Accounts item (the group's children stay mounted while it is shut, hidden — open it first).
async function openMenuAccounts(page: Page, team: string) {
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(team);
  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  await expect(group).toContainText("Accounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await expect(item).toHaveText("Accounts");
  await item.click();
  await expect(page).toHaveURL(/\/financial-accounts$/);
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The account's row on the list, its ⋯ opened and drawn (Edit is in every active account's ⋯).
async function openRowMenu(page: Page, account: string, name: string) {
  const row = page.getByTestId(`account-row-${account}`);
  await expect(row).toContainText(name);
  await page.getByTestId(`account-actions-${account}`).click();
  await expect(page.getByTestId(`account-row-menu-${account}`)).toBeVisible();
  await expect(page.getByTestId(`account-edit-${account}`)).toBeVisible();
}

// The restock form, opened from the Restock page's own door; its Paid from picker.
async function openRestockForm(page: Page) {
  await page.goto("/inventories/restock");
  await page.getByTestId("open-create-restock").or(page.getByTestId("open-create-restock-empty")).first().click();
  await expect(page).toHaveURL(/\/inventories\/restock\/new$/);
  await expect(page.getByTestId("restock-finance-account")).toBeVisible();
}

// The Biaya dialog with a Gaji type (Gaji › Gaji pokok) chosen; its Paid from picker.
async function openExpenseDialog(page: Page) {
  await page.goto("/expenses");
  await page.getByTestId("open-record-cost").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId("expense-type-select-basicSalary").click();
  await expect(page.getByTestId("expense-paid-from")).toBeVisible();
}

// ── given 31 · open menu Accounts ▸ Accounts — no operational mark, any active account pays ────────────────────────
//
// any-active-account-pays (owner, 2026-12-04): each row's ⋯ holds Capital · Edit ─ Archive and nothing about
// Operational; no Operational badge on a row (the Linked to cell) or on the account's page; and BCA Belanja and BCA
// Tabungan, which nobody ever marked, are both offered as Paid from on the restock form and in the Biaya dialog.
test.describe(`selling:owner wants to choose which accounts pay (${C31})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C31})`, async ({ page }) => {
    const a = ground.account;
    await signIn(page, OWNER, ground.team);
    // The given: Account 1 and Account 2 active — the Paid from feed holds both (nothing marks an account since #247).
    expect(await feed(page, ground.team)).toEqual(expect.arrayContaining([a.paying, a.other]));

    // THE WHEN — the sidebar's Accounts ▸ Accounts.
    await openMenuAccounts(page, teamName(OWNER));

    await test.step("then: no Mark Operational or Unmark Operational action", async () => {
      for (const [id, name] of [
        [a.paying, PAYING],
        [a.other, OTHER],
      ] as const) {
        await openRowMenu(page, id, name);
        const menu = page.getByTestId(`account-row-menu-${id}`);
        await expect(menu.getByRole("menuitem")).toHaveText([/^Add \/ Withdraw Capital$/, /^Edit$/, /^Archive/]);
        await expect(menu.getByRole("menuitem", { name: /Operational/ })).toHaveCount(0);
        await expect(page.getByTestId(`account-mark-operational-${id}`)).toHaveCount(0);
        await expect(page.getByTestId(`account-unmark-operational-${id}`)).toHaveCount(0);
        await page.keyboard.press("Escape");
        await expect(menu).toHaveCount(0);
        // …and no Operational badge on the row.
        await expect(page.getByTestId(`account-operational-${id}`)).toHaveCount(0);
        await expect(page.getByTestId(`account-row-${id}`)).not.toContainText("Operational");
      }
    });

    await test.step("regression: the account's page draws no Operational badge (#247)", async () => {
      await page.goto(`/financial-accounts/${a.paying}`);
      await expect(page.getByTestId("account-name-heading")).toHaveText(PAYING);
      await expect(page.getByTestId("account-identity")).toBeVisible();
      await expect(page.getByTestId("account-name-heading").locator("xpath=..")).not.toContainText("Operational");
      await expect(page.getByTestId("financial-account-page").getByText("Operational", { exact: true })).toHaveCount(0);
    });

    await test.step("then: Account 1 and Account 2 offered as Paid from on a restock and an expense", async () => {
      // The restock form's Paid from: both offered, nothing said missing.
      await openRestockForm(page);
      await expect(page.getByTestId("restock-finance-account-missing")).toHaveCount(0);
      await page.getByTestId("restock-finance-account").click();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.other}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toContainText(PAYING);
      await expect(page.getByTestId(`restock-finance-account-option-${a.other}`)).toContainText(OTHER);

      // The Biaya dialog's Paid from: both offered, no notice holding it.
      await openExpenseDialog(page);
      await expect(page.getByTestId("expense-no-account")).toHaveCount(0);
      await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
      await page.getByTestId("expense-paid-from").click();
      await expect(page.getByTestId(`expense-paid-from-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`expense-paid-from-option-${a.other}`)).toBeVisible();
    });
  });
});

// The #174 regression, kept as its own test (no Go test pins a warehouse's restock refusal): the warehouse owner, its
// one account never marked (any-active-account-pays).
test.describe("regression: a warehouse's account pays its expenses (#174)", () => {
  test("regression: a warehouse raises no restock, and records an expense paid from its account (#174)", async ({ page }) => {
    const teamId = ground.warehouseTeam;
    const account = ground.warehouseAccount;
    await signIn(page, WAREHOUSE_OWNER, teamId);
    // The ground: the account is active — the Paid from feed holds it.
    expect(await feed(page, teamId)).toContain(account);

    const restock = await send(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: teamId,
      items: [{ productId: "1", productCode: "E2E-OPER", name: "E2E operational", count: 1, total: 1000 }],
      financeAccountId: account,
    });
    expect.soft(restock.status).not.toBe(200);
    expect.soft(restock.json.code).toBe("permission_denied");

    // Since #174 (a-warehouse-records-its-expenses) a warehouse's owner and admin record Gaji / Operasional /
    // Lainnya, paid from any of its active accounts (any-active-account-pays) — nobody marked this one.
    const expense = await send(page, "expense.v1.ExpenseService/ExpenseCreate", {
      teamId,
      kind: "EXPENSE_KIND_PAYROLL",
      type: "EXPENSE_TYPE_BASIC_SALARY",
      amount: 1000,
      occurredAt: today(),
      note: `E2E operational ${WAREHOUSE_OWNER.key} ${SUFFIX}`,
      financeAccountId: account,
    });
    expect.soft(expense.status).toBe(200);
  });
});
