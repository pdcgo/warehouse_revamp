import { expect, test } from "@playwright/test";
import type { Page, Request, Response } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "./global-setup";
import { API_URL } from "./env";
import { SUFFIX, api, login } from "./restock_helpers";

// An owner or an admin of either team type wants to choose which accounts pay — the check behind
// docs/acceptances/financial_account/account.md, section *set up*, when *mark operational* (given 21) and when
// *unmark operational* (given 22). (Given 21 was numbered 15 until hfrada's renumbering, aa6e65f6, 11-24.)
// The given names selling:owner · selling:admin · warehouse:owner · warehouse:admin: one test per role, each signed
// in as a person of that role, in a team of its OWN (marking an account is admin and up —
// seeing-is-team-wide-moving-is-admin-and-up; operational-accounts-pay-for-operations).
//
//   21 (active bank BCA · not operational) — BCA Belanja, active, never marked, beside BCA Tabungan (never marked
//      either, so "offered" can be told from "every account"). The row menu's Mark Operational.
//      then: asks first — the Mark … as Operational confirm opens and nothing is sent while it stands; its Cancel
//            leaves the account unmarked (no FinancialAccountOperationalSet, the Paid from feed still lacks it, no
//            Operational badge); Mark Operational on it marks the account (200, the toast, the badge on the row and
//            on the account's page)
//      then: offered as Paid from on a restock and an expense — SELLING roles: before the mark the restock form's
//            Paid from says there is no operational account and the expense dialog's Paid from is held by its notice;
//            after it, both pickers offer BCA Belanja and not BCA Tabungan.
//
//   22 (active bank BCA · operational) — BCA Harian, active and marked operational (by the contract, once), beside
//      BCA Kas, operational too (so "no longer offered" can be told from "nothing offered"), in a team of the role's
//      own for this given (given 21's team must start with no operational account). The row menu's Unmark Operational.
//      then: asks first — the Unmark … as Operational confirm opens and nothing is sent while it stands; its Cancel
//            leaves the account marked (no FinancialAccountOperationalSet, the Paid from feed still holds it, the
//            Operational badge stays); Unmark Operational on it unmarks the account (200, the toast, the badge gone
//            from the row and from the account's page, the menu offering Mark Operational again)
//      then: no longer offered as paid from on a restock and an expense — SELLING roles: before the unmark both
//            pickers offer BCA Harian and BCA Kas; after it, both offer BCA Kas and not BCA Harian.
//
// ⚠ CONFLICT for the WAREHOUSE roles' second then (given 21 and given 22 alike): a warehouse team raises no restock
// and records no expense — RestockRequestCreate is the selling team's (a restock is raised by the team that buys), and
// Pengeluaran is the selling team's (capital-joins-the-types: "Warehouse teams keep the account action as today
// (Pengeluaran is the selling team's)"). So no screen of a warehouse team has a restock's or an expense's Paid from.
// Each warehouse role keeps that then as its own `test.fail` test asserting the row's words on the warehouse's own
// screens, and its main test proves what IS built (`regression:` steps): the mark (the unmark) reaches the Paid from
// feed, and both creates refuse the warehouse role. The report names it for the owner.
//
// The ground (root, once): a team per role, a person of that role made in it, and in it BCA Belanja and BCA Tabungan
// (both opened at Rp 0, never operational); a warehouse team also gets BCA Gudang for its conflict test. For given 22
// a second team per role (the same person added to it), holding BCA Harian and BCA Kas (opened at Rp 0, both marked
// operational); a warehouse team also gets BCA Depo (operational) for its conflict test.

const PASSWORD = "e2e-acct-oper-pass-1";
type Side = "selling" | "warehouse";
type Role = { given: string; role: string; key: string; side: Side; n: number };
// n: the role's digit in its team code and account numbers.
const MANAGERS: Role[] = [
  { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown", side: "selling", n: 1 },
  { given: "selling:admin", role: "ROLE_SELLING_ADMIN", key: "sadm", side: "selling", n: 2 },
  { given: "warehouse:owner", role: "ROLE_WAREHOUSE_OWNER", key: "wown", side: "warehouse", n: 3 },
  { given: "warehouse:admin", role: "ROLE_WAREHOUSE_ADMIN", key: "wadm", side: "warehouse", n: 4 },
];

// The given's case text, verbatim from account.md — the marking script finds the tests by it.
const C15 = "active bank BCA · not operational";
const C22 = "active bank BCA · operational";

// A username is lowercase letters and digits only.
const username = (r: Role) => `e2eacoper${r.key}${SUFFIX}`;
const teamName = (r: Role) => `E2E Akun Operasional ${r.key} ${SUFFIX}`;
// At most 10 characters: "AY", the role's digit, the 6-digit SUFFIX.
const teamCode = (r: Role) => `AY${r.n}${SUFFIX}`;
// Given 22's team: "AYU", the role's digit, the SUFFIX (10 characters).
const teamName22 = (r: Role) => `E2E Akun Lepas Operasional ${r.key} ${SUFFIX}`;
const teamCode22 = (r: Role) => `AYU${r.n}${SUFFIX}`;
// Ten digits, like a BCA number: "35", the SUFFIX, the account's digit, the role's digit. Unique app-wide
// (a-real-account-is-recorded-once) — no other spec's numbers start "35". Digits 1–3 given 21's, 4–6 given 22's.
const number = (tag: number, r: Role) => `35${SUFFIX}${tag}${r.n}`;

const PAYING = "BCA Belanja";
const OTHER = "BCA Tabungan";
const DEPOT = "BCA Gudang";
// Given 22: the account unmarked, the one that stays operational, the warehouse conflict test's own.
const HARIAN = "BCA Harian";
const KAS = "BCA Kas";
const DEPO = "BCA Depo";

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

type Accounts = { paying: string; other: string; depot: string };
type Accounts22 = { harian: string; kas: string; depo: string };
const ground = {
  team: {} as Record<string, string>,
  account: {} as Record<string, Accounts>,
  team22: {} as Record<string, string>,
  account22: {} as Record<string, Accounts22>,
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

  for (const r of MANAGERS) {
    const team = await api(page, "team.v1.TeamService/TeamCreate", {
      name: teamName(r),
      teamCode: teamCode(r),
      type: r.side === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
      ownerUserId: ROOT_USER_ID,
    });
    const teamId = String(team.team.id);
    ground.team[r.key] = teamId;

    const made = await api(page, "user.v1.UserService/CreateUser", {
      teamId,
      username: username(r),
      password: PASSWORD,
      name: `Akun Operasional ${r.given} ${SUFFIX}`,
      role: r.role,
    });

    // Given 21: BCA Belanja, active, not operational — beside BCA Tabungan, not operational either.
    const paying = await open(teamId, PAYING, number(1, r));
    const other = await open(teamId, OTHER, number(2, r));
    const depot = r.side === "warehouse" ? await open(teamId, DEPOT, number(3, r)) : "";
    ground.account[r.key] = { paying, other, depot };

    // Given 22, in a team of its own with the same person in it: BCA Harian, active and operational — beside BCA Kas,
    // operational too (and BCA Depo, operational, for a warehouse's conflict test).
    const team22 = String(
      (
        await api(page, "team.v1.TeamService/TeamCreate", {
          name: teamName22(r),
          teamCode: teamCode22(r),
          type: r.side === "selling" ? "TEAM_TYPE_SELLING" : "TEAM_TYPE_WAREHOUSE",
          ownerUserId: ROOT_USER_ID,
        })
      ).team.id,
    );
    ground.team22[r.key] = team22;
    await api(page, "user.v1.UserService/TeamUserUpdate", {
      teamId: team22,
      add: { userId: String(made.user.id), role: r.role },
    });
    const harian = await open(team22, HARIAN, number(4, r));
    const kas = await open(team22, KAS, number(5, r));
    const depo = r.side === "warehouse" ? await open(team22, DEPO, number(6, r)) : "";
    for (const accountId of [harian, kas, depo].filter(Boolean)) {
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
        teamId: team22,
        accountId,
        operational: true,
      });
    }
    ground.account22[r.key] = { harian, kas, depo };
  }

  await page.close();
});

// The role signs in and works in its own team (the active team is per tab, in sessionStorage — TeamContext).
async function signIn(page: Page, r: Role, teamId = ground.team[r.key]) {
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

test.describe(`acct wants to choose which accounts pay (${C15})`, () => {
  for (const r of MANAGERS) {
    test(`${r.given} mark operational (${C15})`, async ({ page }) => {
      const a = ground.account[r.key];
      const teamId = ground.team[r.key];
      await signIn(page, r);

      const sets: Request[] = [];
      page.on("request", (req) => {
        if (req.url().endsWith(OPERATIONAL_SET)) sets.push(req);
      });

      // The given: BCA Belanja is active and not operational — the Paid from feed lacks it, its row has no badge…
      expect(await paidFromFeed(page, teamId)).not.toContain(a.paying);
      if (r.side === "selling") {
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
      }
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

      if (r.side === "selling") {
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
      } else {
        await test.step("regression: the mark reaches the Paid from feed (operational only)", async () => {
          const feed = await paidFromFeed(page, teamId);
          expect(feed).toContain(a.paying);
          expect(feed).not.toContain(a.other);
        });

        await test.step("regression: a warehouse raises no restock and records no expense", async () => {
          const restock = await send(page, "inventory.v1.RestockRequestService/RestockRequestCreate", {
            teamId,
            warehouseId: teamId,
            items: [{ productId: "1", productCode: "E2E-OPER", name: "E2E operational", count: 1, total: 1000 }],
            financeAccountId: a.paying,
          });
          expect.soft(restock.status).not.toBe(200);
          expect.soft(restock.json.code).toBe("permission_denied");

          const expense = await send(page, "expense.v1.ExpenseService/ExpenseCreate", {
            teamId,
            kind: "EXPENSE_KIND_PAYROLL",
            type: "EXPENSE_TYPE_BASIC_SALARY",
            amount: 1000,
            occurredAt: today(),
            note: `E2E operational ${r.key} ${SUFFIX}`,
            financeAccountId: a.paying,
          });
          expect.soft(expense.status).not.toBe(200);
          expect.soft(expense.json.code).toBe("permission_denied");
        });
      }
    });
  }

  // The warehouse half of the second then — see the CONFLICT note at the top.
  for (const r of MANAGERS.filter((m) => m.side === "warehouse")) {
    test(`${r.given} mark operational (${C15}) — Paid from on a warehouse's restock and expense`, async ({ page }) => {
      test.fail(
        true,
        "conflict: a warehouse team raises no restock and records no expense — RestockRequestCreate is the selling " +
          "team's, and Pengeluaran is the selling team's (capital-joins-the-types) — so a warehouse's operational " +
          "account is never offered as a restock's or an expense's Paid from",
      );
      const a = ground.account[r.key];
      const teamId = ground.team[r.key];
      await signIn(page, r);

      // The given + WHEN through the contract (the screen's ask is the other test's): BCA Gudang marked by the role.
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
        teamId,
        accountId: a.depot,
        operational: true,
      });
      await gotoAccounts(page, r);
      await expect(page.getByTestId(`account-operational-${a.depot}`)).toBeVisible();

      await test.step("then: offered as Paid from on a restock and an expense", async () => {
        // A restock's Paid from: the warehouse's Restock page would need a door to a restock form.
        await page.goto("/inventories/restock");
        const create = page.getByTestId("open-create-restock").or(page.getByTestId("open-create-restock-empty"));
        await expect.soft(create.first()).toBeVisible({ timeout: 5_000 });
        if ((await create.count()) > 0) {
          await create.first().click();
          await page.getByTestId("restock-finance-account").click();
          await expect.soft(page.getByTestId(`restock-finance-account-option-${a.depot}`)).toBeVisible();
        }

        // An expense's Paid from: the warehouse's menu would need Expenses.
        const expenses = page.getByTestId("sidebar").locator('a[href="/expenses"]');
        await expect.soft(expenses).toHaveCount(1, { timeout: 5_000 });
        if ((await expenses.count()) > 0) {
          await openExpenseDialog(page);
          await page.getByTestId("expense-paid-from").click();
          await expect.soft(page.getByTestId(`expense-paid-from-option-${a.depot}`)).toBeVisible();
        }
      });
    });
  }
});

test.describe(`acct wants to choose which accounts pay (${C22})`, () => {
  for (const r of MANAGERS) {
    test(`${r.given} unmark operational (${C22})`, async ({ page }) => {
      const a = ground.account22[r.key];
      const teamId = ground.team22[r.key];
      await signIn(page, r, teamId);

      const sets: Request[] = [];
      page.on("request", (req) => {
        if (req.url().endsWith(OPERATIONAL_SET)) sets.push(req);
      });

      // The given: BCA Harian is active and operational — the Paid from feed holds it, beside BCA Kas…
      const before = await paidFromFeed(page, teamId);
      expect(before).toContain(a.harian);
      expect(before).toContain(a.kas);
      if (r.side === "selling") {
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
      }
      // …and its row carries the Operational badge.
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

      if (r.side === "selling") {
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
      } else {
        await test.step("regression: the unmark leaves the Paid from feed (operational only)", async () => {
          const feed = await paidFromFeed(page, teamId);
          expect(feed).not.toContain(a.harian);
          expect(feed).toContain(a.kas);
        });
      }
    });
  }

  // The warehouse half of the second then — see the CONFLICT note at the top.
  for (const r of MANAGERS.filter((m) => m.side === "warehouse")) {
    test(`${r.given} unmark operational (${C22}) — Paid from on a warehouse's restock and expense`, async ({ page }) => {
      test.fail(
        true,
        "conflict: a warehouse team raises no restock and records no expense — RestockRequestCreate is the selling " +
          "team's, and Pengeluaran is the selling team's (capital-joins-the-types) — so a warehouse's account is never " +
          "offered as a restock's or an expense's Paid from, and its unmark has no picker to leave",
      );
      const a = ground.account22[r.key];
      const teamId = ground.team22[r.key];
      await signIn(page, r, teamId);

      // The given: BCA Depo active and operational.
      await gotoAccounts(page, r, teamName22(r));
      await expect(page.getByTestId(`account-operational-${a.depo}`)).toBeVisible();
      // The WHEN through the contract (the screen's ask is the other test's): BCA Depo unmarked by the role.
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
        teamId,
        accountId: a.depo,
        operational: false,
      });
      await gotoAccounts(page, r, teamName22(r));
      await expect(page.getByTestId(`account-row-${a.depo}`)).toBeVisible();
      await expect(page.getByTestId(`account-operational-${a.depo}`)).toHaveCount(0);

      await test.step("then: no longer offered as paid from on a restock and an expense", async () => {
        // A restock's Paid from: the warehouse's Restock page would need a door to a restock form — offering BCA Kas,
        // still operational, and not BCA Depo.
        await page.goto("/inventories/restock");
        const create = page.getByTestId("open-create-restock").or(page.getByTestId("open-create-restock-empty"));
        await expect.soft(create.first()).toBeVisible({ timeout: 5_000 });
        if ((await create.count()) > 0) {
          await create.first().click();
          await page.getByTestId("restock-finance-account").click();
          await expect.soft(page.getByTestId(`restock-finance-account-option-${a.kas}`)).toBeVisible();
          await expect.soft(page.getByTestId(`restock-finance-account-option-${a.depo}`)).toHaveCount(0);
        }

        // An expense's Paid from: the warehouse's menu would need Expenses.
        const expenses = page.getByTestId("sidebar").locator('a[href="/expenses"]');
        await expect.soft(expenses).toHaveCount(1, { timeout: 5_000 });
        if ((await expenses.count()) > 0) {
          await openExpenseDialog(page);
          await page.getByTestId("expense-paid-from").click();
          await expect.soft(page.getByTestId(`expense-paid-from-option-${a.kas}`)).toBeVisible();
          await expect.soft(page.getByTestId(`expense-paid-from-option-${a.depo}`)).toHaveCount(0);
        }
      });
    });
  }
});
