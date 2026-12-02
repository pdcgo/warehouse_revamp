import { expect, test } from "@playwright/test";
import type { Page, Request, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to choose which accounts pay — the e2e givens of docs/acceptances/financial_account/account.md,
// section *set up*, as selling:owner only (the decision e2e-tests-one-role), in a team of the owner's own
// (operational-accounts-pay-for-operations):
//
//   28 (Account 1 not operational) — when *mark operational*: the row menu's Mark Operational on BCA Belanja, beside
//      BCA Tabungan (never marked either, so "offered" can be told from "every account").
//      then: asks first (doc 27, frontend — kept as a step) — the confirm opens and nothing is sent while it stands;
//            its Cancel leaves the account unmarked; Mark Operational on it marks the account (200, the toast, the
//            badge on the row and on the account's page)
//      then: offered as Paid from on a restock and an expense — before the mark the restock form's Paid from says
//            there is no operational account and the expense dialog's Paid from is held by its notice; after it, both
//            pickers offer BCA Belanja and not BCA Tabungan.
//
//   31 (Account 1 operational) — when *unmark operational*: the row menu's Unmark Operational on BCA Harian, beside
//      BCA Kas (operational too, so "no longer offered" can be told from "nothing offered"), in a second team of the
//      owner's (the mark's team must start with no operational account).
//      then: asks first (doc 30, frontend — kept as a step) — the confirm opens and nothing is sent while it stands;
//            its Cancel leaves the account marked; Unmark Operational on it unmarks the account (200, the toast, the
//            badge gone from the row and from the account's page, the menu offering Mark Operational again)
//      then: no longer offered as paid from on a restock and an expense — before the unmark both pickers offer BCA
//            Harian and BCA Kas; after it, both offer BCA Kas and not BCA Harian.
//
// Removed, proven cheaper: selling:admin's mark and unmark → FA TestAccountAcceptance_28_MarkOperational /
// TestAccountAcceptance_31_UnmarkOperational (every owner and admin); the warehouse owner's and admin's mark and
// unmark, doc 29 / 32 (frontend) → FL Operational.stories.tsx › "account 29 · warehouse admin's mark asks first" /
// "account 32 · warehouse admin's unmark asks first" (their server side: the same FA tests). Their `regression:` steps
// on the Paid from feed went with them — the owner tests' thens read the same feed.
// FA = backend/services/financial_account_service/financial_account_v1/account_acceptance_test.go ·
// FL = frontend/src/pages/financial-accounts/stories/.
// Kept as its own test: `regression: … (#174)` — a warehouse owner, its account operational, has a restock refused and
// records an expense paid from it (a-warehouse-records-its-expenses; no Go test pins the restock refusal).
//
// Account 1 = given 28's "BCA Belanja" · given 31's "BCA Harian" (bank BCA, opened at Rp 0).
//
// The ground (root, once): the owner's team with BCA Belanja and BCA Tabungan (Rp 0, never operational); a second team
// (the owner added to it) with BCA Harian and BCA Kas (Rp 0, both marked operational); for the regression a warehouse
// team, its owner, and BCA Belanja (Rp 0, marked operational).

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
// The unmark's team (given 31): "AYU", the role's digit, the SUFFIX (10 characters).
const teamName22 = (r: Role) => `E2E Akun Lepas Operasional ${r.key} ${SUFFIX}`;
const teamCode22 = (r: Role) => `AYU${r.n}${SUFFIX}`;
// Ten digits, like a BCA number: "35", the SUFFIX, the account's digit, the role's digit. Unique app-wide
// (a-real-account-is-recorded-once) — no other spec's numbers start "35". Digits 1–2 the mark's, 4–5 the unmark's.
const number = (tag: number, r: Role) => `35${SUFFIX}${tag}${r.n}`;

const PAYING = "BCA Belanja";
const OTHER = "BCA Tabungan";
// The unmark's: the account unmarked, the one that stays operational.
const HARIAN = "BCA Harian";
const KAS = "BCA Kas";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { paying: string; other: string };
type Accounts22 = { harian: string; kas: string };
const ground = {
  // Given 28's team and accounts.
  team: "",
  account: { paying: "", other: "" } as Accounts,
  // Given 31's.
  team22: "",
  account22: { harian: "", kas: "" } as Accounts22,
  // The #174 regression's: the warehouse team and its one operational account.
  warehouseTeam: "",
  warehouseAccount: "",
};

const OPERATIONAL_SET = "FinancialAccountService/FinancialAccountOperationalSet";

// The accounts a Paid from picker is offered — the operational-only feed (useFinancialAccountOptions with
// operationalOnly, as the restock form and the expense dialog ask it), with the signed-in user's own token.
async function paidFromFeed(page: Page, teamId: string): Promise<string[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    filter: { operationalOnly: true },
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
  const markOperational = (teamId: string, accountId: string) =>
    api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId,
      operational: true,
    });

  // Given 28 (the mark): BCA Belanja, active, not operational — beside BCA Tabungan, not operational either.
  ground.team = await makeTeam(OWNER, teamName(OWNER), teamCode(OWNER));
  const ownerId = await makePerson(OWNER, ground.team);
  const paying = await open(ground.team, PAYING, number(1, OWNER));
  const other = await open(ground.team, OTHER, number(2, OWNER));
  ground.account = { paying, other };

  // Given 31 (the unmark), in a team of its own with the same owner in it: BCA Harian, active and operational —
  // beside BCA Kas, operational too.
  ground.team22 = await makeTeam(OWNER, teamName22(OWNER), teamCode22(OWNER));
  await api(page, "user.v1.UserService/TeamUserUpdate", {
    teamId: ground.team22,
    add: { userId: ownerId, role: OWNER.role },
  });
  const harian = await open(ground.team22, HARIAN, number(4, OWNER));
  const kas = await open(ground.team22, KAS, number(5, OWNER));
  for (const accountId of [harian, kas]) await markOperational(ground.team22, accountId);
  ground.account22 = { harian, kas };

  // The #174 regression's: a warehouse team, its owner, and one account marked operational.
  ground.warehouseTeam = await makeTeam(WAREHOUSE_OWNER, teamName(WAREHOUSE_OWNER), teamCode(WAREHOUSE_OWNER));
  await makePerson(WAREHOUSE_OWNER, ground.warehouseTeam);
  ground.warehouseAccount = await open(ground.warehouseTeam, PAYING, number(1, WAREHOUSE_OWNER));
  await markOperational(ground.warehouseTeam, ground.warehouseAccount);

  await page.close();
});

// The role signs in and works in the given team (the active team is per tab, in sessionStorage — TeamContext).
async function signIn(page: Page, r: Role, teamId: string) {
  await login(page, username(r), PASSWORD);
  await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), teamId);
}

async function gotoAccounts(page: Page, r: Role, team = teamName(r)) {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(team);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
}

// The restock form, opened from the Restock page's own door; its Paid from picker.
async function openRestockForm(page: Page) {
  await page.goto("/inventories/restock");
  await page.getByTestId("open-create-restock").or(page.getByTestId("open-create-restock-empty")).first().click();
  await expect(page).toHaveURL(/\/inventories\/restock\/new$/);
  await expect(page.getByTestId("restock-finance-account")).toBeVisible();
}

// The Biaya dialog with an operational-paid type (Gaji › Gaji pokok) chosen; its Paid from picker.
async function openExpenseDialog(page: Page) {
  await page.goto("/expenses");
  await page.getByTestId("open-record-cost").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("expense-type-select").click();
  await page.getByTestId("expense-type-select-basicSalary").click();
  await expect(page.getByTestId("expense-paid-from")).toBeVisible();
}

// The mark from the list (given 28): BCA Belanja's row with no Operational badge, the WHEN (the row menu's Mark
// Operational) and the first then.
async function markFromTheRow(page: Page, r: Role, a: Accounts, teamId: string) {
  const sets: Request[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(OPERATIONAL_SET)) sets.push(req);
  });

  await gotoAccounts(page, r);
  const row = page.getByTestId(`account-row-${a.paying}`);
  await expect(row).toBeVisible();
  await expect(row).toContainText(PAYING);
  await expect(page.getByTestId(`account-operational-${a.paying}`)).toHaveCount(0);

  // The WHEN: the row menu's Mark Operational.
  await page.getByTestId(`account-actions-${a.paying}`).click();
  await page.getByTestId(`account-mark-operational-${a.paying}`).click();

  await test.step("then: asks first", async () => {
    const confirm = page.getByRole("alertdialog", { name: `Mark ${PAYING} as Operational` });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText(`${PAYING} can then be picked to pay restocks and expenses.`);
    // Nothing is sent while it asks.
    expect(sets).toHaveLength(0);

    // Its Cancel changes nothing.
    await confirm.getByTestId("confirm-dismiss").click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(sets).toHaveLength(0);
    expect(await paidFromFeed(page, teamId)).not.toContain(a.paying);
    await expect(page.getByTestId(`account-operational-${a.paying}`)).toHaveCount(0);

    // Asked again and confirmed: the account is marked.
    await page.getByTestId(`account-actions-${a.paying}`).click();
    await page.getByTestId(`account-mark-operational-${a.paying}`).click();
    await expect(confirm).toBeVisible();
    const answered = page.waitForResponse((res: Response) => res.url().endsWith(OPERATIONAL_SET));
    await confirm.getByTestId("confirm-action").click();
    expect((await answered).status()).toBe(200);
    expect(sets).toHaveLength(1);
    await expect(page.getByText(`${PAYING} pays for operations now`)).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByTestId(`account-operational-${a.paying}`)).toBeVisible();
    await expect(page.getByTestId(`account-operational-${a.other}`)).toHaveCount(0);

    // The menu now offers the way back; the account's page carries the mark.
    await page.getByTestId(`account-actions-${a.paying}`).click();
    await expect(page.getByTestId(`account-unmark-operational-${a.paying}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto(`/financial-accounts/${a.paying}`);
    await expect(page.getByTestId("account-name-heading")).toHaveText(PAYING);
    await expect(page.getByTestId("financial-account-page")).toContainText("Operational");
  });
}

// The unmark from the list (given 31): BCA Harian's row carrying the Operational badge, the WHEN (the row menu's
// Unmark Operational) and the first then.
async function unmarkFromTheRow(page: Page, r: Role, a: Accounts22, teamId: string) {
  const sets: Request[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(OPERATIONAL_SET)) sets.push(req);
  });

  await gotoAccounts(page, r, teamName22(r));
  const row = page.getByTestId(`account-row-${a.harian}`);
  await expect(row).toBeVisible();
  await expect(row).toContainText(HARIAN);
  await expect(page.getByTestId(`account-operational-${a.harian}`)).toBeVisible();

  // The WHEN: the row menu's Unmark Operational.
  await page.getByTestId(`account-actions-${a.harian}`).click();
  await page.getByTestId(`account-unmark-operational-${a.harian}`).click();

  await test.step("then: asks first", async () => {
    const confirm = page.getByRole("alertdialog", { name: `Unmark ${HARIAN} as Operational` });
    await expect(confirm).toBeVisible();
    await expect(confirm).toContainText(`${HARIAN} will no longer be offered to pay restocks and expenses.`);
    // Nothing is sent while it asks.
    expect(sets).toHaveLength(0);

    // Its Cancel changes nothing: BCA Harian stays operational.
    await confirm.getByTestId("confirm-dismiss").click();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(sets).toHaveLength(0);
    expect(await paidFromFeed(page, teamId)).toContain(a.harian);
    await expect(page.getByTestId(`account-operational-${a.harian}`)).toBeVisible();

    // Asked again and confirmed: the account is unmarked; BCA Kas keeps its mark.
    await page.getByTestId(`account-actions-${a.harian}`).click();
    await page.getByTestId(`account-unmark-operational-${a.harian}`).click();
    await expect(confirm).toBeVisible();
    const answered = page.waitForResponse((res: Response) => res.url().endsWith(OPERATIONAL_SET));
    await confirm.getByTestId("confirm-action").click();
    expect((await answered).status()).toBe(200);
    expect(sets).toHaveLength(1);
    await expect(page.getByText(`${HARIAN} no longer pays for operations`)).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.getByTestId(`account-operational-${a.harian}`)).toHaveCount(0);
    await expect(page.getByTestId(`account-operational-${a.kas}`)).toBeVisible();

    // The menu offers the mark again; the account's page no longer carries it.
    await page.getByTestId(`account-actions-${a.harian}`).click();
    await expect(page.getByTestId(`account-mark-operational-${a.harian}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await page.goto(`/financial-accounts/${a.harian}`);
    await expect(page.getByTestId("account-name-heading")).toHaveText(HARIAN);
    await expect(page.getByTestId("account-identity")).toBeVisible();
    await expect(page.getByTestId("account-name-heading").locator("xpath=..")).not.toContainText("Operational");
  });
}

// Given 28: the ask, then BCA Belanja (Account 1) offered as Paid from.
test.describe("selling:owner wants to choose which accounts pay (Account 1 not operational)", () => {
  test("selling:owner mark operational (Account 1 not operational)", async ({ page }) => {
    const a = ground.account;
    const teamId = ground.team;
    await signIn(page, OWNER, teamId);

    // The given: BCA Belanja is active and not operational — the Paid from feed lacks it, its row has no badge…
    expect(await paidFromFeed(page, teamId)).not.toContain(a.paying);
    // …and the two Paid from pickers have nothing to offer yet. The restock form's box says so short, and under it
    // what is missing — for the owner and admin, accounts but none marked, with the link to Financial Accounts
    // (#144, the-account-box-points-to-the-accounts-page).
    await openRestockForm(page);
    await expect(page.getByTestId("restock-finance-account")).toContainText("No operational account");
    await expect(page.getByTestId("restock-finance-account-missing")).toHaveAttribute("data-case", "unmarked");
    await expect(page.getByTestId("restock-finance-account-missing-text")).toHaveText(
      "No account marked operational — mark one.",
    );
    await expect(page.getByTestId("restock-finance-account-open")).toHaveAttribute("href", "/financial-accounts");
    await openExpenseDialog(page);
    await expect(page.getByTestId("expense-no-operational")).toBeVisible();
    await expect(page.getByTestId("expense-paid-from")).toBeDisabled();
    await markFromTheRow(page, OWNER, a, teamId);

    await test.step("then: offered as Paid from on a restock and an expense", async () => {
      // The restock form's Paid from — the one operational account, pre-picked and offered; BCA Tabungan not.
      await openRestockForm(page);
      await expect(page.getByTestId("restock-finance-account")).toContainText(PAYING);
      await page.getByTestId("restock-finance-account").click();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.other}`)).toHaveCount(0);

      // The expense dialog's Paid from — its notice gone, the same one account offered.
      await openExpenseDialog(page);
      await expect(page.getByTestId("expense-no-operational")).toHaveCount(0);
      await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
      await expect(page.getByTestId("expense-paid-from")).toContainText(PAYING);
      await page.getByTestId("expense-paid-from").click();
      await expect(page.getByTestId(`expense-paid-from-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`expense-paid-from-option-${a.other}`)).toHaveCount(0);
    });
  });
});

// Given 31: the ask, then BCA Harian (Account 1) no longer offered as Paid from.
test.describe("selling:owner wants to choose which accounts pay (Account 1 operational)", () => {
  test("selling:owner unmark operational (Account 1 operational)", async ({ page }) => {
    const a = ground.account22;
    const teamId = ground.team22;
    await signIn(page, OWNER, teamId);

    // The given: BCA Harian is active and operational — the Paid from feed holds it, beside BCA Kas…
    const before = await paidFromFeed(page, teamId);
    expect(before).toContain(a.harian);
    expect(before).toContain(a.kas);
    // …and both Paid from pickers offer it, beside BCA Kas.
    await openRestockForm(page);
    await page.getByTestId("restock-finance-account").click();
    await expect(page.getByTestId(`restock-finance-account-option-${a.harian}`)).toBeVisible();
    await expect(page.getByTestId(`restock-finance-account-option-${a.kas}`)).toBeVisible();
    await openExpenseDialog(page);
    await expect(page.getByTestId("expense-no-operational")).toHaveCount(0);
    await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
    await page.getByTestId("expense-paid-from").click();
    await expect(page.getByTestId(`expense-paid-from-option-${a.harian}`)).toBeVisible();
    await expect(page.getByTestId(`expense-paid-from-option-${a.kas}`)).toBeVisible();
    // …and its row carries the Operational badge.
    await unmarkFromTheRow(page, OWNER, a, teamId);

    await test.step("then: no longer offered as paid from on a restock and an expense", async () => {
      // The restock form's Paid from — BCA Kas, the one operational account left, pre-picked and offered;
      // BCA Harian not.
      await openRestockForm(page);
      await expect(page.getByTestId("restock-finance-account")).toContainText(KAS);
      await page.getByTestId("restock-finance-account").click();
      await expect(page.getByTestId(`restock-finance-account-option-${a.kas}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.harian}`)).toHaveCount(0);

      // The expense dialog's Paid from — the same: BCA Kas offered, BCA Harian not.
      await openExpenseDialog(page);
      await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
      await expect(page.getByTestId("expense-paid-from")).toContainText(KAS);
      await page.getByTestId("expense-paid-from").click();
      await expect(page.getByTestId(`expense-paid-from-option-${a.kas}`)).toBeVisible();
      await expect(page.getByTestId(`expense-paid-from-option-${a.harian}`)).toHaveCount(0);
    });
  });
});

// The #174 regression, kept as its own test (no Go test pins a warehouse's restock refusal): the warehouse owner, its
// one account marked operational in the ground.
test.describe("regression: a warehouse's operational account pays its expenses (#174)", () => {
  test("regression: a warehouse raises no restock, and records an expense paid from its operational account (#174)", async ({
    page,
  }) => {
    const teamId = ground.warehouseTeam;
    const account = ground.warehouseAccount;
    await signIn(page, WAREHOUSE_OWNER, teamId);
    // The ground: the account is operational — the Paid from feed holds it.
    expect(await paidFromFeed(page, teamId)).toContain(account);

    const restock = await send(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
      teamId,
      warehouseId: teamId,
      items: [{ productId: "1", productCode: "E2E-OPER", name: "E2E operational", count: 1, total: 1000 }],
      financeAccountId: account,
    });
    expect.soft(restock.status).not.toBe(200);
    expect.soft(restock.json.code).toBe("permission_denied");

    // Since #174 (a-warehouse-records-its-expenses) a warehouse's owner and admin record Gaji / Operasional /
    // Lainnya, paid from an operational account — the one marked in the ground is one.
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
