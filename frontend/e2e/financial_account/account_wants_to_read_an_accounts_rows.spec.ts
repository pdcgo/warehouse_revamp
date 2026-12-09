import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_PASSWORD, ROOT_USERNAME, ROOT_USER_ID } from "../global-setup";
import { API_URL } from "../env";
import { SUFFIX, api, login } from "../shared/restock_helpers";

// selling:owner wants to read an account's rows — the e2e given 43 of docs/acceptances/financial_account/account.md,
// section *account detail*, as selling:owner (the decision e2e-tests-one-role), signed in to a selling team of its
// own. The WHEN, open menu Accounts ▸ Accounts · action: open Account 1 — the side menu's Accounts group, then its
// Accounts item (never the address typed in), then Account 1's name on its row of the Akun list
// (/financial-accounts → /financial-accounts/<id>).
//
//   43 (Account 1 opening Rp 500.000 · expense Rp 100.000 · withdrawal Rp 1.000.000)
//      then: each row with its type, amount and balance after — the statement (account-log-table) holds exactly
//            the three rows, newest first (the-log-says-balance-after): Withdrawal +Rp 1.000.000 → Rp 1.400.000 ·
//            Expense −Rp 100.000 → Rp 400.000 · Opening balance +Rp 500.000 → Rp 500.000; the page's balance reads
//            Rp 1.400.000
//
// The section's other ids (FA = backend/services/financial_account_service/financial_account_v1/
// account_acceptance_test.go, FD = frontend/src/pages/financial-account-detail/stories/):
//   - 44 (the same rows, selling:all), unittest → FA TestAccountAcceptance_41_LogListRowsWithBalanceAfter
//   - 45 (filter type: expense — a filter has no e2e), unittest → FA TestAccountAcceptance_42_LogListFilterExpense
//   - 46 checked cheaper (frontend, FD RowOrigin.stories.tsx "account 43 · transfer by hand, withdrawal automatic")
//   - 47 (the transfer row names its maker), unittest → FA TestAccountAcceptance_43_LogListTransferNamesItsMaker
//   - 48 checked cheaper (frontend, FD RowOrigin.stories.tsx "account 44 · dated yesterday, recorded today")
//   - 49 (moved yesterday, recorded today), unittest → FA TestAccountAcceptance_44_LogListMovedYesterdayRecordedToday
//
// Account 1 = this test's "E2E BCA Baris S <SUFFIX>" (bank BCA).
//
// The ground (root, once): a selling team, its owner, and Account 1's rows through their real doors, each landed
// before the next is sent: the opening from FinancialAccountCreate, the expense from ExpenseCreate paid from the
// account (any active one pays — an-expense-must-name-the-account-that-paid), the withdrawal from settlement's
// withdrawal row for a shop (Melati) that names the account (FinancialAccountShopSet), pushed to the listener's route
// as Pub/Sub would deliver it.

const PASSWORD = "e2e-acct-rows-pass-1";
// The given's one role (e2e-tests-one-role).
const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" };

// The case's text, verbatim from account.md with the tags removed — the marking script finds the test by it.
const C43 = "Account 1 opening Rp 500.000 · expense Rp 100.000 · withdrawal Rp 1.000.000";

const OPENING = 500_000;
const EXPENSE = 100_000;
const WITHDRAWAL = 1_000_000;

// A username is lowercase letters and digits only.
const USERNAME = `e2eacrows${OWNER.key}${SUFFIX}`;
const TEAM_NAME = `E2E Akun Baris selling ${SUFFIX}`;
// At most 10 characters: "FRS", the 6-digit SUFFIX.
const TEAM_CODE = `FRS${SUFFIX}`;
// Account 1.
const BCA_NAME = `E2E BCA Baris S ${SUFFIX}`;
const MELATI = `E2E Melati Baris ${SUFFIX}`;

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });

// Rupiah as the app prints it: "Rp 1.400.000", "−Rp 100.000".
const rp = (n: number) => `${n < 0 ? "−" : ""}Rp ${Math.abs(n).toLocaleString("id-ID")}`;

const ground = { team: "", bca: "" };

// A Pub/Sub push as the broker delivers it to a listener's route.
function pushBody(eventType: string, subscription: string, event: Record<string, unknown>) {
  return {
    message: {
      data: Buffer.from(JSON.stringify(event)).toString("base64"),
      attributes: { event_type: `warehouse.events.v1.${eventType}` },
      messageId: `${String(event.eventId)}-${Date.now()}`,
    },
    subscription: `projects/warehouse-dev/subscriptions/${subscription}`,
  };
}

// Settlement's withdrawal row (account_wants_to_open_accounts.spec.ts's withdrawal): negative there, money arriving here.
async function pushWithdrawal(page: Page, eventId: string, teamId: string, shopId: string, change: number) {
  const res = await page.request.post(`${API_URL}/event/financial-account-withdrawal/push`, {
    data: pushBody("SettlementLogPosted", "financial-account-withdrawal", {
      eventId,
      occurredAt: new Date().toISOString(),
      aggregateId: `settlement-log:${eventId}`,
      settlementLogPosted: {
        teamId,
        shopId,
        settlementType: "SETTLEMENT_TYPE_WITHDRAWAL",
        sourceType: "SOURCE_TYPE_IMPORTER",
        change: String(change),
        postedOn: today(),
        occurredOn: today(),
      },
    }),
  });
  expect(res.status(), `withdrawal push ${eventId}`).toBe(200);
}

type LogRow = { id: string; changeType?: string; change?: number; balanceAfter?: number; occurredAt?: string; createdAt?: string };

// Every row of an account's statement, newest first, asked with the signed-in user's token.
async function rowsOf(page: Page, teamId: string, accountId: string): Promise<LogRow[]> {
  const res = (await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountLogList", {
    teamId,
    filter: { accountId },
    dataRequest: ["FINANCIAL_ACCOUNT_LOG_LIST_DATA_TYPE_LOG"],
    page: { page: 1, limit: 50 },
  })) as { ids?: string[]; items?: { log?: { mapData?: Record<string, LogRow> } }[] };
  // The rows come keyed by id (a JS object orders integer keys ascending): put them back in the statement's order,
  // newest entry first (the ids run with entry order).
  const rows: LogRow[] = [];
  for (const item of res.items ?? []) rows.push(...Object.values(item.log?.mapData ?? {}));

  return rows.sort((a, b) => (BigInt(b.id) > BigInt(a.id) ? 1 : BigInt(b.id) < BigInt(a.id) ? -1 : 0));
}

// Waits until the account's statement holds `n` rows — each seed lands before the next is sent, so the rows keep the
// given's order.
async function rowsLanded(page: Page, teamId: string, accountId: string, n: number) {
  await expect.poll(async () => (await rowsOf(page, teamId, accountId)).length, { timeout: 30_000 }).toBe(n);
}

test.beforeAll(async ({ browser }) => {
  test.setTimeout(480_000);
  const page = await browser.newPage();
  await login(page, ROOT_USERNAME, ROOT_PASSWORD);

  const team = await api(page, "team.v1.TeamService/TeamCreate", {
    name: TEAM_NAME,
    teamCode: TEAM_CODE,
    type: "TEAM_TYPE_SELLING",
    ownerUserId: ROOT_USER_ID,
  });
  const teamId = String(team.team.id);
  ground.team = teamId;

  // The owner, the given's one role.
  await api(page, "user.v1.UserService/CreateUser", {
    teamId,
    username: USERNAME,
    password: PASSWORD,
    name: `Akun Baris ${OWNER.given} ${SUFFIX}`,
    role: OWNER.role,
  });

  // The opening: Rp 500.000.
  const bca = String(
    (
      await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: BCA_NAME,
        accountNumber: `E2E-AROWS-S-${SUFFIX}`,
        holderName: "E2E",
        openingBalance: OPENING,
        openingOn: today(),
      })
    ).account.id,
  );
  ground.bca = bca;
  await rowsLanded(page, teamId, bca, 1);

  // The expense: Rp 100.000 out of BCA (any active account pays).
  await api(page, "expense.v1.ExpenseService/ExpenseCreate", {
    teamId,
    kind: "EXPENSE_KIND_PAYROLL",
    type: "EXPENSE_TYPE_BASIC_SALARY",
    amount: EXPENSE,
    note: `e2e account rows ${SUFFIX}`,
    financeAccountId: bca,
    occurredAt: today(),
  });
  await rowsLanded(page, teamId, bca, 2);

  // The withdrawal: Rp 1.000.000 into BCA, from a shop that withdraws there.
  const shop = String(
    (
      await api(page, "selling.v1.ShopService/ShopCreate", {
        teamId,
        name: MELATI,
        shopCode: `FRM${SUFFIX}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await api(page, "financial_account.v1.FinancialAccountService/FinancialAccountShopSet", {
    teamId,
    accountId: bca,
    shopId: shop,
  });
  await pushWithdrawal(page, `e2e-acct-rows-w-S-${SUFFIX}`, teamId, shop, -WITHDRAWAL);
  await rowsLanded(page, teamId, bca, 3);

  // The ground, as the given has it: exactly three rows — no Transfer slipped in.
  const rows = await rowsOf(page, teamId, bca);
  expect(rows.map((r) => r.changeType)).toEqual([
    "FINANCIAL_ACCOUNT_CHANGE_TYPE_WITHDRAWAL",
    "FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE",
    "FINANCIAL_ACCOUNT_CHANGE_TYPE_OPENING_BALANCE",
  ]);

  await page.close();
});

// The WHEN's way in, open menu Accounts ▸ Accounts: the sidebar's Accounts group, then its Accounts item (the group's
// children stay mounted while it is shut, hidden — open it first). Never the address typed in.
async function openMenuAccounts(page: Page) {
  await page.goto("/");
  await expect(page.getByTestId("team-switcher")).toContainText(TEAM_NAME);

  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  await expect(group).toContainText("Accounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await expect(item).toHaveText("Accounts");
  await item.click();

  await expect(page).toHaveURL(/\/financial-accounts$/);
  await expect(page.getByTestId("financial-accounts-page")).toBeVisible();
}

// The statement's rows, as the desktop table draws them: Date · Type · Description · Change · Balance.
const logRows = (page: Page) => page.getByTestId("account-log-table").locator('[data-testid^="account-log-row-"]');

// The three rows the given names, newest first: [type, change, balance after].
const EXPECTED: [string, string, string][] = [
  ["Withdrawal", `+${rp(WITHDRAWAL)}`, rp(OPENING - EXPENSE + WITHDRAWAL)],
  ["Expense", rp(-EXPENSE), rp(OPENING - EXPENSE)],
  ["Opening balance", `+${rp(OPENING)}`, rp(OPENING)],
];

test.describe(`selling:owner wants to read an account's rows (${C43})`, () => {
  test(`selling:owner open menu Accounts ▸ Accounts (${C43})`, async ({ page }) => {
    const bca = ground.bca;

    // The owner signs in and works in the team (the active team is per tab, in sessionStorage).
    await login(page, USERNAME, PASSWORD);
    await page.evaluate((id) => window.sessionStorage.setItem("warehouse_revamp.team", id), ground.team);

    // The WHEN, open menu Accounts ▸ Accounts: the side menu to the Akun list.
    await openMenuAccounts(page);

    // The given on the list: bank BCA at Rp 1.400.000.
    const row = page.getByTestId(`account-row-${bca}`);
    await expect(row).toContainText(BCA_NAME);
    await expect(page.getByTestId(`account-balance-${bca}`)).toHaveText(rp(OPENING - EXPENSE + WITHDRAWAL));

    // The action, open Account 1: its name in the first cell of its row, to its page.
    await row.locator("td").first().getByText(BCA_NAME, { exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/financial-accounts/${bca}$`));
    await expect(page.getByTestId("financial-account-page")).toBeVisible();
    await expect(page.getByTestId("account-name-heading")).toHaveText(BCA_NAME);

    await test.step("then: each row with its type, amount and balance after: opening +Rp 500.000, balance after Rp 500.000 expense −Rp 100.000, balance after Rp 400.000 withdrawal +Rp 1.000.000, balance after Rp 1.400.000", async () => {
      await expect(page.getByTestId("account-detail-balance")).toHaveText(rp(OPENING - EXPENSE + WITHDRAWAL));
      await expect(logRows(page)).toHaveCount(EXPECTED.length);
      for (const [i, [type, change, balance]] of EXPECTED.entries()) {
        const cells = logRows(page).nth(i).locator("td");
        await expect(cells.nth(1), `row ${i + 1}'s type`).toHaveText(type);
        await expect(cells.nth(3), `row ${i + 1}'s amount`).toHaveText(change);
        await expect(cells.nth(4), `row ${i + 1}'s balance after`).toHaveText(balance);
      }
    });

    await test.step("regression: each row says how it came, in bold — the imported withdrawal Automatic · File import, the expense Automatic — from where it happened, the opening By hand (#316)", async () => {
      // a-statement-row-says-how-it-came-where-from-and-who (docs/business/financial_account/context_decision.md): the
      // withdrawal's event carries settlement's source (IMPORTER here), the account keeps it and names it; a row with no
      // source goes by its type (the expense: Biaya's listener); the opening is typed by a person. The bold word is
      // account-log-how-<id> (data-how), the source's name account-log-source-<id>.
      const way = (i: number) => logRows(page).nth(i).locator('[data-testid^="account-log-way-"]');
      const how = (i: number) => logRows(page).nth(i).locator('[data-testid^="account-log-how-"]');
      const source = (i: number) => logRows(page).nth(i).locator('[data-testid^="account-log-source-"]');

      await expect(how(0)).toHaveAttribute("data-how", "automatic");
      await expect(how(0)).toHaveText("Automatic");
      await expect(how(0)).toHaveCSS("font-weight", "700");
      await expect(source(0)).toHaveText("File import");
      await expect(way(0)).toContainText("Automatic · File import");

      await expect(how(1)).toHaveAttribute("data-how", "automatic");
      await expect(source(1)).toHaveCount(0);
      await expect(way(1)).toHaveText("Automatic — from where it happened");

      await expect(how(2)).toHaveAttribute("data-how", "manual");
      await expect(how(2)).toHaveText("By hand");
      await expect(source(2)).toHaveCount(0);
      await expect(way(2)).toContainText(/By hand · \S/);
    });
  });
});
