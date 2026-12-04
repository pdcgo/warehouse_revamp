import { expect, test } from "@playwright/test";
import type { Locator, Page, Request, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to choose which accounts pay — the e2e givens of docs/acceptances/financial_account/account.md,
// section *set up*, as selling:owner only (the decision e2e-tests-one-role), in a team of the owner's own:
//
//   32 (Account 1 not operational) — when *open menu Accounts ▸ Accounts*, action *Mark Operational*: the row ⋯'s
//      Mark Operational on BCA Belanja, beside BCA Tabungan (never marked either, so "offered" can be told from
//      "every account").
//      then: asks first — the confirm opens and nothing is sent while it stands; its Cancel leaves the account unmarked
//      then: offered as Paid from on a restock and an expense — after the mark both pickers offer BCA Belanja (the
//            restock form pre-picks it, the one operational account) and not BCA Tabungan
//
//   34 (Account 1 operational) — when *open menu Accounts ▸ Accounts*, action *Unmark Operational*: the row ⋯'s Unmark
//      Operational on BCA Harian, beside BCA Kas (marked too, so "no longer offered" can be told from "nothing
//      offered"), in a second team of the owner's.
//      then: asks first — the confirm opens and nothing is sent while it stands; its Cancel leaves the account marked
//      then: no longer offered as paid from on a restock and an expense — after the unmark both pickers offer BCA Kas
//            (the restock form pre-picks it) and not BCA Harian
//
// ⚠ ALL FOUR THENS ARE CONFLICTS (#247). docs/business/financial_account/context_decision.md#any-active-account-pays
// (owner, 2026-12-04, reverses superseded-operational-accounts-pay-for-operations): the operational mark is dropped —
// every form naming the account that paid offers every ACTIVE account of the team (never archived, never `unknown`).
// The row ⋯ lost Mark / Unmark Operational and their confirm; the row and the account page lost the Operational badge.
// So each then is its own selling:owner test, `test.fail(true, "conflict: any-active-account-pays — …")`: it proves the
// ground, opens the list from the menu and the row's ⋯ (the when, as far as it still exists), THEN calls test.fail,
// looks for the menu item with a SOFT expect (clicked only if found), and asserts the row's then word for word in its
// `then:` step — where it dies. The rows are the owner's / hfrada's to reword.
//
// What IS built is the `regression: … (#247)` describe at the end (no given case in its titles): the row ⋯ holds no
// Mark / Unmark Operational, no Operational badge on the row or the account page — even for an account the API still
// marks —, and an account nobody marked is offered as Paid from on the restock form and in the Biaya dialog.
//
// Removed, proven cheaper: selling:admin's and the warehouse roles' mark and unmark through the RPC (doc 33 / 35,
// unittest) → FA TestAccountAcceptance_28_MarkOperational / TestAccountAcceptance_31_UnmarkOperational — the RPC stays
// until #248; the screens' absence of the items → FL Operational.stories.tsx.
// FA = backend/services/financial_account_service/financial_account_v1/account_acceptance_test.go ·
// FL = frontend/src/pages/financial-accounts/stories/.
// Kept as its own test: `regression: … (#174)` — a warehouse owner has a restock refused and records an expense paid
// from its account, one nobody marked (a-warehouse-records-its-expenses, any-active-account-pays; no Go test pins the
// restock refusal).
//
// Account 1 = given 32's "BCA Belanja" · given 34's "BCA Harian" (bank BCA, opened at Rp 0).
//
// The ground (root, once): the owner's team with BCA Belanja and BCA Tabungan (Rp 0, never marked); a second team (the
// owner added to it) with BCA Harian and BCA Kas (Rp 0, both marked through FinancialAccountOperationalSet — given 34's
// "operational", kept by the API until #248); for the #174 regression a warehouse team, its owner, and BCA Belanja
// (Rp 0, never marked).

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
// The unmark's team (given 34): "AYU", the role's digit, the SUFFIX (10 characters).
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

// Given 32's and 34's case, verbatim from account.md with the tags removed — the marking script finds the tests by them.
const C32 = "Account 1 not operational";
const C34 = "Account 1 operational";

const CONFLICT =
  "conflict: any-active-account-pays (owner, 2026-12-04, #247) — the operational mark is dropped: the row ⋯ has no Mark / Unmark Operational and no confirm, and every active account is offered as Paid from; account.md givens 32 / 34 are the owner's / hfrada's to reword";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { paying: string; other: string };
type Accounts22 = { harian: string; kas: string };
const ground = {
  // Given 32's team and accounts.
  team: "",
  account: { paying: "", other: "" } as Accounts,
  // Given 34's.
  team22: "",
  account22: { harian: "", kas: "" } as Accounts22,
  // The #174 regression's: the warehouse team and its one account, never marked.
  warehouseTeam: "",
  warehouseAccount: "",
};

const OPERATIONAL_SET = "FinancialAccountService/FinancialAccountOperationalSet";

// The team's accounts as FinancialAccountList answers the signed-in user's own token — `operationalOnly` the mark the
// API keeps until #248 (the givens' "operational", read as their ground); without it, the active accounts every
// Paid from picker reads since #247 (useFinancialAccountOptions sends no filter).
async function feed(page: Page, teamId: string, operationalOnly = false): Promise<string[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountList", {
    teamId,
    ...(operationalOnly ? { filter: { operationalOnly: true } } : {}),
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

  // Given 32 (the mark): BCA Belanja, active, not operational — beside BCA Tabungan, not operational either.
  ground.team = await makeTeam(OWNER, teamName(OWNER), teamCode(OWNER));
  const ownerId = await makePerson(OWNER, ground.team);
  const paying = await open(ground.team, PAYING, number(1, OWNER));
  const other = await open(ground.team, OTHER, number(2, OWNER));
  ground.account = { paying, other };

  // Given 34 (the unmark), in a team of its own with the same owner in it: BCA Harian, active and operational —
  // beside BCA Kas, operational too. The mark is the API's until #248 (the given's ground, nothing more).
  ground.team22 = await makeTeam(OWNER, teamName22(OWNER), teamCode22(OWNER));
  await api(page, "user.v1.UserService/TeamUserUpdate", {
    teamId: ground.team22,
    add: { userId: ownerId, role: OWNER.role },
  });
  const harian = await open(ground.team22, HARIAN, number(4, OWNER));
  const kas = await open(ground.team22, KAS, number(5, OWNER));
  for (const accountId of [harian, kas]) {
    await api(page, `financial_account.v1.${OPERATIONAL_SET}`, { teamId: ground.team22, accountId, operational: true });
  }
  ground.account22 = { harian, kas };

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

async function gotoAccounts(page: Page, team: string) {
  await page.goto("/financial-accounts");
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
  await expect(page.getByTestId("team-switcher")).toContainText(team);
  await expect(page.getByTestId("financial-accounts-table")).toBeVisible();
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

// The WHEN's action, gone since #247: looked for with a SOFT expect, clicked only if it is there.
async function clickIfOffered(item: Locator, label: string): Promise<boolean> {
  await expect.soft(item, `the row ⋯'s ${label} (removed by #247)`).toHaveCount(1, { timeout: 2_000 });
  if ((await item.count()) === 0) return false;
  await item.click();

  return true;
}

// Every OperationalSet the page sends from now on.
function watchSets(page: Page): Request[] {
  const sets: Request[] = [];
  page.on("request", (req) => {
    if (req.url().endsWith(OPERATIONAL_SET)) sets.push(req);
  });

  return sets;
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

// ── given 32 · Mark Operational — CONFLICT (any-active-account-pays) ────────────────────────────────────────────────

test.describe(`selling:owner wants to choose which accounts pay (${C32})`, () => {
  // Signed in, the given proven (BCA Belanja and BCA Tabungan active, neither operational), the list opened from the
  // menu and BCA Belanja's ⋯ open.
  async function upToTheMenu(page: Page) {
    const a = ground.account;
    await signIn(page, OWNER, ground.team);
    expect(await feed(page, ground.team)).toEqual(expect.arrayContaining([a.paying, a.other]));
    const operational = await feed(page, ground.team, true);
    expect(operational).not.toContain(a.paying);
    expect(operational).not.toContain(a.other);
    const sets = watchSets(page);
    await openMenuAccounts(page, teamName(OWNER));
    await openRowMenu(page, a.paying, PAYING);

    return sets;
  }

  test(`selling:owner open menu Accounts ▸ Accounts, Mark Operational (${C32}) — asks first`, async ({ page }) => {
    const a = ground.account;
    const sets = await upToTheMenu(page);
    test.fail(true, CONFLICT);
    await clickIfOffered(page.getByTestId(`account-mark-operational-${a.paying}`), "Mark Operational");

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
      expect(await feed(page, ground.team, true)).not.toContain(a.paying);
    });
  });

  test(`selling:owner open menu Accounts ▸ Accounts, Mark Operational (${C32}) — offered as Paid from`, async ({ page }) => {
    const a = ground.account;
    await upToTheMenu(page);
    test.fail(true, CONFLICT);
    if (await clickIfOffered(page.getByTestId(`account-mark-operational-${a.paying}`), "Mark Operational")) {
      const confirm = page.getByRole("alertdialog", { name: `Mark ${PAYING} as Operational` });
      const answered = page.waitForResponse((res: Response) => res.url().endsWith(OPERATIONAL_SET));
      await confirm.getByTestId("confirm-action").click();
      expect((await answered).status()).toBe(200);
    }

    await test.step("then: offered as Paid from on a restock and an expense", async () => {
      // The restock form's Paid from — the one operational account, pre-picked and offered; BCA Tabungan not.
      await openRestockForm(page);
      await expect(page.getByTestId("restock-finance-account")).toContainText(PAYING);
      await page.getByTestId("restock-finance-account").click();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.other}`)).toHaveCount(0);

      // The expense dialog's Paid from — the same one account offered.
      await openExpenseDialog(page);
      await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
      await expect(page.getByTestId("expense-paid-from")).toContainText(PAYING);
      await page.getByTestId("expense-paid-from").click();
      await expect(page.getByTestId(`expense-paid-from-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`expense-paid-from-option-${a.other}`)).toHaveCount(0);
    });
  });
});

// ── given 34 · Unmark Operational — CONFLICT (any-active-account-pays) ──────────────────────────────────────────────

test.describe(`selling:owner wants to choose which accounts pay (${C34})`, () => {
  // Signed in, the given proven (BCA Harian and BCA Kas operational, both offered by the two pickers), the list opened
  // from the menu and BCA Harian's ⋯ open.
  async function upToTheMenu(page: Page) {
    const a = ground.account22;
    await signIn(page, OWNER, ground.team22);
    expect(await feed(page, ground.team22, true)).toEqual(expect.arrayContaining([a.harian, a.kas]));
    await openRestockForm(page);
    await page.getByTestId("restock-finance-account").click();
    await expect(page.getByTestId(`restock-finance-account-option-${a.harian}`)).toBeVisible();
    await expect(page.getByTestId(`restock-finance-account-option-${a.kas}`)).toBeVisible();
    await openExpenseDialog(page);
    await expect(page.getByTestId("expense-paid-from")).toBeEnabled();
    await page.getByTestId("expense-paid-from").click();
    await expect(page.getByTestId(`expense-paid-from-option-${a.harian}`)).toBeVisible();
    await expect(page.getByTestId(`expense-paid-from-option-${a.kas}`)).toBeVisible();

    const sets = watchSets(page);
    await openMenuAccounts(page, teamName22(OWNER));
    await openRowMenu(page, a.harian, HARIAN);

    return sets;
  }

  test(`selling:owner open menu Accounts ▸ Accounts, Unmark Operational (${C34}) — asks first`, async ({ page }) => {
    const a = ground.account22;
    const sets = await upToTheMenu(page);
    test.fail(true, CONFLICT);
    await clickIfOffered(page.getByTestId(`account-unmark-operational-${a.harian}`), "Unmark Operational");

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
      expect(await feed(page, ground.team22, true)).toContain(a.harian);
    });
  });

  test(`selling:owner open menu Accounts ▸ Accounts, Unmark Operational (${C34}) — no longer offered`, async ({ page }) => {
    const a = ground.account22;
    await upToTheMenu(page);
    test.fail(true, CONFLICT);
    if (await clickIfOffered(page.getByTestId(`account-unmark-operational-${a.harian}`), "Unmark Operational")) {
      const confirm = page.getByRole("alertdialog", { name: `Unmark ${HARIAN} as Operational` });
      const answered = page.waitForResponse((res: Response) => res.url().endsWith(OPERATIONAL_SET));
      await confirm.getByTestId("confirm-action").click();
      expect((await answered).status()).toBe(200);
    }

    await test.step("then: no longer offered as paid from on a restock and an expense", async () => {
      // The restock form's Paid from — BCA Kas, the one operational account left, pre-picked and offered; BCA Harian
      // not.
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

// ── regression: what #247 built — no mark to set, any active account pays ──────────────────────────────────────────
//
// any-active-account-pays (owner, 2026-12-04): the row ⋯ holds Capital · Edit ─ Archive and nothing about Operational;
// no Operational badge on the row (the Linked to cell) or on the account's page — even for BCA Harian, which the API
// still marks (given 34's ground, until #248); and BCA Belanja and BCA Tabungan, which nobody ever marked, are both
// offered as Paid from on the restock form and in the Biaya dialog. No acceptance row covers it: no title carries a
// given's case.
test.describe("regression: any active account pays — no operational mark to set (#247)", () => {
  test("regression: the row ⋯ offers no Mark or Unmark Operational and no Operational badge is drawn (#247)", async ({ page }) => {
    const a = ground.account;
    const b = ground.account22;

    await test.step("regression: an account nobody marked — no Mark Operational in its ⋯, no badge on its row (#247)", async () => {
      await signIn(page, OWNER, ground.team);
      await gotoAccounts(page, teamName(OWNER));
      await expect(page.getByTestId(`account-row-${a.other}`)).toContainText(OTHER);
      await openRowMenu(page, a.paying, PAYING);
      const menu = page.getByTestId(`account-row-menu-${a.paying}`);
      await expect(menu.getByRole("menuitem")).toHaveText([/^Add \/ Withdraw Capital$/, /^Edit$/, /^Archive/]);
      await expect(page.getByTestId(`account-mark-operational-${a.paying}`)).toHaveCount(0);
      await expect(menu.getByRole("menuitem", { name: /Operational/ })).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(page.getByTestId(`account-operational-${a.paying}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-row-${a.paying}`)).not.toContainText("Operational");
    });

    await test.step("regression: an account the API still marks — no Unmark Operational in its ⋯, no badge on its row (#247)", async () => {
      await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team22);
      // The ground: the API keeps BCA Harian's mark until #248.
      expect(await feed(page, ground.team22, true)).toContain(b.harian);
      await gotoAccounts(page, teamName22(OWNER));
      await openRowMenu(page, b.harian, HARIAN);
      const menu = page.getByTestId(`account-row-menu-${b.harian}`);
      await expect(menu.getByRole("menuitem")).toHaveText([/^Add \/ Withdraw Capital$/, /^Edit$/, /^Archive/]);
      await expect(page.getByTestId(`account-unmark-operational-${b.harian}`)).toHaveCount(0);
      await expect(page.getByTestId(`account-mark-operational-${b.harian}`)).toHaveCount(0);
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      for (const id of [b.harian, b.kas]) {
        await expect(page.getByTestId(`account-operational-${id}`)).toHaveCount(0);
        await expect(page.getByTestId(`account-row-${id}`)).not.toContainText("Operational");
      }
    });

    await test.step("regression: the account's page draws no Operational badge (#247)", async () => {
      await page.goto(`/financial-accounts/${b.harian}`);
      await expect(page.getByTestId("account-name-heading")).toHaveText(HARIAN);
      await expect(page.getByTestId("account-identity")).toBeVisible();
      await expect(page.getByTestId("account-name-heading").locator("xpath=..")).not.toContainText("Operational");
      await expect(page.getByTestId("financial-account-page").getByText("Operational", { exact: true })).toHaveCount(0);
    });
  });

  test("regression: an account nobody marked is offered as Paid from on the restock form and in the Biaya dialog (#247)", async ({
    page,
  }) => {
    const a = ground.account;
    await signIn(page, OWNER, ground.team);
    // The ground: neither account was ever marked.
    const operational = await feed(page, ground.team, true);
    expect(operational).not.toContain(a.paying);
    expect(operational).not.toContain(a.other);

    await test.step("regression: the restock form's Paid from offers both, with nothing said missing (#247)", async () => {
      await openRestockForm(page);
      await expect(page.getByTestId("restock-finance-account-missing")).toHaveCount(0);
      await page.getByTestId("restock-finance-account").click();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.other}`)).toBeVisible();
      await expect(page.getByTestId(`restock-finance-account-option-${a.paying}`)).toContainText(PAYING);
    });

    await test.step("regression: the Biaya dialog's Paid from offers both, with no notice holding it (#247)", async () => {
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
