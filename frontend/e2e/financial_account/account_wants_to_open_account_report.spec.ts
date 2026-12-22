import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { asRoot } from "../shared/metric_ground";
import {
  COLUMN,
  SELLING,
  SUFFIX,
  account,
  accountName,
  balance,
  cell,
  column,
  day,
  expense,
  figure,
  lastMonth,
  pickAccount,
  posted,
  seriesRows,
  sign,
  signed,
  team,
  transfer,
  typeCell,
  username,
  withdrawal,
} from "../shared/account_report_ground";

// selling:owner wants to know what moved the money — the e2e tests of docs/acceptances/financial_account/report.md,
// section *open*: test ids 1 and 7, each when *open menu Accounts ▸ Account Report* — the side menu's Accounts group,
// then its Account Report item (never the address typed in). Test 1 also walks, as its own steps, the lower thens of
// the same when and case: 2 (frontend) and 3 (unittest); 4's two cards are read as `regression:` steps, since its thens
// count the given's own 5-account seed (#476) and this ground holds 2.
//
// One role (docs/acceptances/guide.md *e2e-tests-one-role*): each test runs as selling:owner only. Removed, and where
// each is proven now (FA = backend/services/financial_account_service/financial_account_v1/report_acceptance_test.go,
// AD = backend/cmd/app_development/report_acceptance_test.go):
// - the other roles' tests of 1 and 7 — who may read: the MetricData / MetricSearch policy (FA
//   TestReportAcceptance_3_OpeningNetChangeTransferNetsToZero, TestReportAcceptance_4_AccountAndProviderCards);
// - 5, an expense recorded just now (integration) — AD TestReportAcceptance_5_AnExpenseShowsAtOnceInTodaysRow;
// - 6, a transfer created today for yesterday (unittest) — FA TestReportAcceptance_6_TransferCountedOnTheDayTheMoneyMoved.
// The columns (8–21) are FA/AD TestReportAcceptance_8 … _21; account_selling_wants_to_manage_accounts.spec.ts keeps the
// report's older regression (the report agrees with the accounts page).
//
// Business rules (docs/business/financial_account/context_decision.md):
// - the-report-is-five-cards-and-one-table — opening balance (at the start of the first day), net change (its share of
//   the opening), closing balance (opening + net change), and the account and the provider that moved most.
// - Every account the report can name is offered, archived and Lainnya included (AccountFilter) — its past happened.
//
// Seed names → this spec's data (the data keeps its own names): Selling 1 = a team of its own per test, its owner only ·
// Account 1 = "BCA 1S <SUFFIX>" / "BCA 4S <SUFFIX>" (bank BCA) · Account 3 = "ShopeePay 1S <SUFFIX>" /
// "ShopeePay 4S <SUFFIX>" (wallet ShopeePay) · Shop 1 = shop "E2E Melati 1S <SUFFIX>".
//
// GROUND (beforeAll, as root, through the API from the test runner). Accounts open 40 days ago, so the last-1-month
// window opens on their balance.
//   1  Account 1 opens with Rp 1.000.000, Account 3 with Rp 500.000. In the window: a withdrawal of Rp 2.000.000 into
//      Account 1 15 days ago (Shop 1 points at it — FinancialAccountShopSet — and its withdrawal is pushed as
//      settlement would), an expense of Rp 300.000 from Account 1 8 days ago, Rp 400.000 from Account 1 to Account 3
//      3 days ago.
//      → opening Rp 1.500.000, net change +Rp 1.700.000, closing Rp 3.200.000; Account 1 +Rp 1.300.000, Account 3
//      +Rp 400.000.
//   7  Account 1 Rp 500.000, Account 3 Rp 0; 10 days ago all Rp 500.000 to Account 3, then Account 1 archived (at zero).

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

// The cases' texts, verbatim from report.md with the tags removed — the marking script finds the tests by them.
const G1 = {
  case:
    "Account 1 Rp 1.000.000, before the last 1 month · Account 3 Rp 500.000, before the last 1 month · in the last 1 month: withdrawal Rp 2.000.000 into Account 1 · in the last 1 month: expense Rp 300.000 from Account 1 · in the last 1 month: transfer Rp 400.000 from Account 1 to Account 3 · Account 1 moved most",
  thenOpens: "then: opens on the last 1 month, by day",
  // 3 (unittest), the same when and case.
  thenOpening: "then: opening balance, at the start of the first day",
  thenNet: "then: net change, with its share of the opening balance",
  // 2 (frontend).
  thenClosing: "then: closing balance, said to be opening balance + net change",
  // 4 (unittest) — its thens read *biggest of 5 accounts* / *biggest of 4 providers* on the given's own 5-account seed
  // since #476, proven in Go (TestReportAcceptance_4_AccountAndProviderCards). Here the two cards are read on THIS
  // ground (2 accounts, 2 providers), so they are regression steps, not the given's thens.
  regAccount: "regression: account card: Account 1, biggest of this ground's 2 accounts",
  regProvider: "regression: provider card: BCA, biggest of this ground's 2 providers",
  // 2.
  thenRows: "then: one row per day with its closing balance, quiet days included, newest first",
  // 3.
  thenTransfer: "then: transfer nets to zero for the team",
};
const G7 = {
  case: "Account 1 Rp 500.000, before the last 1 month · in the last 1 month: transfer Rp 500.000 from Account 1 to Account 3 · Account 1 archived",
  then: "then: Account 1 still counted, and offered in the account filter",
};

const WANTS = "wants to know what moved the money";
const OWNER = SELLING[0]; // selling:owner — the one role these tests run as
const G1_TAG = "1S"; // test 1's team tag — its accounts' names carry it
const G7_TAG = "4"; // test 7's team tag (the data keeps it; the family's tags are unique per SUFFIX)

// Test 1's figures.
const BCA_OPEN = 1_000_000;
const PAY_OPEN = 500_000;
const WITHDRAWAL = 2_000_000;
const EXPENSE = 300_000;
const TRANSFER = 400_000;
const OPEN = BCA_OPEN + PAY_OPEN; // 1.500.000
const NET = WITHDRAWAL - EXPENSE; // +1.700.000 — the transfer nets to zero
const CLOSE = OPEN + NET; // 3.200.000
const BCA_CHANGE = WITHDRAWAL - EXPENSE - TRANSFER; // +1.300.000
const AGO = { withdrawal: 15, expense: 8, transfer: 3 };
// Test 7's.
const G7_BCA = 500_000;
const G7_PAY = 0;
const G7_MOVED = G7_BCA; // all of it: Account 1 closes at zero, so it can be archived

interface Pair {
  team: string;
  bca: string;
  pay: string;
}
const ground = {
  g1: {} as Pair,
  g7: {} as Pair,
};

/** Test 1's ground: the selling team (its owner), its BCA (Melati's account) and ShopeePay. */
async function seedGiven1(): Promise<Pair> {
  const teamId = await team("1", "S", [OWNER]);
  const bca = await account(teamId, G1_TAG, "bca", BCA_OPEN, day(40));
  const shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId,
        name: `E2E Melati ${G1_TAG} ${SUFFIX}`,
        shopCode: `GM1${SUFFIX.slice(0, 6)}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId: shop, accountId: bca });
  const pay = await account(teamId, G1_TAG, "shopeepay", PAY_OPEN, day(40));
  await withdrawal(teamId, shop, WITHDRAWAL, day(AGO.withdrawal), `${G1_TAG}-window`);
  await expense(teamId, bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", EXPENSE, day(AGO.expense));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

/**
 * Test 7's ground: the selling team (its owner), Account 1 (BCA) Rp 500.000 — all of it moved to Account 3 (ShopeePay,
 * Rp 0) in the window — then archived (at zero).
 */
async function seedGiven7(): Promise<Pair> {
  const teamId = await team(G7_TAG, "S", [OWNER]);
  const bca = await account(teamId, `${G7_TAG}S`, "bca", G7_BCA, day(40));
  const pay = await account(teamId, `${G7_TAG}S`, "shopeepay", G7_PAY, day(40));
  await transfer(teamId, bca, pay, G7_MOVED, day(10));
  await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountArchive", { teamId, accountId: bca });

  return { team: teamId, bca, pay };
}

/**
 * THE WHEN — open menu Accounts ▸ Account Report: the sidebar's Accounts group, then its Account Report item (the
 * group's children stay mounted while it is shut, hidden — open it first); loaded as openReport.
 */
async function openReportByMenu(page: Page, tag: string) {
  await page.goto("/");
  const group = page.getByTestId("nav-group-toggle-nav.financialAccounts");
  const item = page.getByTestId("nav-group-nav.financialAccounts").locator('a[href="/financial-accounts/report"]');
  await expect(item).toHaveCount(1);
  if (!(await item.isVisible())) await group.click();
  await item.click();
  await expect(page).toHaveURL(/\/financial-accounts\/report/);
  await expect(page.getByTestId("account-report-page")).toBeVisible();
  await expect(page.getByTestId("current-user")).toHaveText(username(tag, OWNER.key));
  await expect(page.getByTestId("account-report-close-value")).toHaveText(/Rp/, { timeout: 15_000 });
  await expect(page.getByTestId("account-report-series").or(page.getByTestId("account-report-series-empty"))).toBeVisible();
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  ground.g1 = await seedGiven1();
  ground.g7 = await seedGiven7();

  // Test 1's money a listener posts, waited for: the owner then reads the settled figure.
  const g1 = ground.g1;
  await posted("given 1 withdrawal", () => figure(g1.team, g1.bca, "withdrawal", day(20)), WITHDRAWAL);
  await posted("given 1 expense", () => figure(g1.team, g1.bca, "expense", day(20)), -EXPENSE);
});

/** Test 1's team-wide closing balance at the end of the day `ago` days back. */
const closeAt = (ago: number) => (ago > AGO.withdrawal ? OPEN : ago > AGO.expense ? OPEN + WITHDRAWAL : CLOSE);

/** The card's date line — written in the page's language, on a Jakarta day. */
const cardDay = (page: Page, d: string) =>
  page.evaluate(
    (iso) =>
      new Date(Date.parse(`${iso}T00:00:00+07:00`)).toLocaleDateString(document.documentElement.lang || undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
        timeZone: "Asia/Jakarta",
      }),
    d,
  );

// ── 1 · what moved the money over the last month ─────────────────────────────────────────────────────────────────────

test.describe(`selling:owner ${WANTS} (${G1.case})`, () => {
  test(`selling:owner open menu Accounts ▸ Account Report (${G1.case})`, async ({ page }) => {
    const g = ground.g1;
    const { from, to, days } = lastMonth();
    await sign(page, "1", OWNER, g.team);
    await openReportByMenu(page, "1");

    await test.step(G1.thenOpens, async () => {
      // Nothing narrowed: the address carries no window, no grain — the defaults.
      expect.soft(new URL(page.url()).search).toBe("");
      await expect.soft(page.getByTestId("account-report-range")).toContainText("Last 1 month");
      await expect.soft(page.getByTestId("account-report-grain-day").locator("input")).toBeChecked();
      // By day: the first row is today's, keyed by its day.
      await expect.soft(seriesRows(page).first()).toHaveAttribute("data-testid", `account-report-series-row-${to}`);
      await expect.soft(seriesRows(page).first().locator(":scope > td").first()).toHaveText(to);
    });

    await test.step(G1.thenOpening, async () => {
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
      await expect.soft(page.getByTestId("account-report-open")).toContainText(`At the start of ${await cardDay(page, from)}`);
      // The first day opens where the day before closed: the last row (the window's first day) carries the opening.
      await expect.soft(page.getByTestId("account-report-open")).toContainText("Opening balance");
    });

    await test.step(G1.thenNet, async () => {
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
      const share = new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(NET / OPEN);
      await expect.soft(page.getByTestId("account-report-change")).toContainText(`${share} of the opening balance`);
    });

    await test.step(G1.thenClosing, async () => {
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));
      await expect.soft(page.getByTestId("account-report-close-note")).toHaveText("Opening balance + net change");
      await expect.soft(page.getByTestId("account-report-close")).toContainText(`At the end of ${await cardDay(page, to)}`);
      expect.soft(OPEN + NET).toBe(CLOSE);
    });

    await test.step(G1.regAccount, async () => {
      const card = page.getByTestId("account-report-by-account");
      await expect.soft(card).toContainText(accountName("bca", G1_TAG));
      await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(BCA_CHANGE));
      await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Biggest of 2 accounts");
    });

    await test.step(G1.regProvider, async () => {
      const card = page.getByTestId("account-report-by-provider");
      await expect.soft(card).toContainText("BCA");
      await expect.soft(card).not.toContainText("ShopeePay");
      await expect.soft(page.getByTestId("account-report-by-provider-value")).toHaveText(signed(BCA_CHANGE));
      await expect.soft(page.getByTestId("account-report-by-provider-note")).toHaveText("Biggest of 2 providers");
    });

    await test.step(G1.thenRows, async () => {
      // Every day of the window on one page (the pager's 50), newest first — the quiet ones included.
      await page.getByTestId("account-report-pager-size").click();
      await page.getByRole("option", { name: "50", exact: true }).click();
      await expect(seriesRows(page)).toHaveCount(days.length);
      const ids = await seriesRows(page).evaluateAll((rows) => rows.map((r) => r.getAttribute("data-testid")));
      expect.soft(ids).toEqual(days.map((d) => `account-report-series-row-${d}`));
      // Each row's closing balance carries the day forward; a quiet day nets Rp 0.
      const closeCol = await column(page, COLUMN.close);
      const changeCol = await column(page, COLUMN.change);
      const closes = await seriesRows(page).locator(`:scope > td:nth-child(${closeCol + 1})`).allTextContents();
      const changes = await seriesRows(page).locator(`:scope > td:nth-child(${changeCol + 1})`).allTextContents();
      expect.soft(closes.map((t) => t.trim())).toEqual(days.map((_, ago) => balance(closeAt(ago))));
      const moved = (ago: number) => (ago === AGO.withdrawal ? WITHDRAWAL : ago === AGO.expense ? -EXPENSE : 0);
      expect.soft(changes.map((t) => t.trim())).toEqual(days.map((_, ago) => signed(moved(ago))));
      // The movements in their own columns, on their days.
      await expect.soft(await cell(page, day(AGO.withdrawal), "Withdrawal")).toHaveText(typeCell(WITHDRAWAL));
      await expect.soft(await cell(page, day(AGO.expense), "Expense")).toHaveText(typeCell(-EXPENSE));
    });

    await test.step(G1.thenTransfer, async () => {
      // Both legs are the team's own accounts: the transfer day's Transfer reads nothing, and the day nets Rp 0.
      const d = day(AGO.transfer);
      await expect.soft(await cell(page, d, COLUMN.transfer)).toHaveText("—");
      await expect.soft(await cell(page, d, COLUMN.change)).toHaveText(signed(0));
      await expect.soft(await cell(page, d, COLUMN.close)).toHaveText(balance(closeAt(AGO.transfer + 1)));
      // The window's net change is the withdrawal less the expense — the Rp 400.000 adds nothing.
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(WITHDRAWAL - EXPENSE));
    });
  });
});

// ── 7 · an archived Account 1 that moved this month ──────────────────────────────────────────────────────────────────

test.describe(`selling:owner ${WANTS} (${G7.case})`, () => {
  test(`selling:owner open menu Accounts ▸ Account Report (${G7.case})`, async ({ page }) => {
    const g = ground.g7;
    const name = accountName("bca", `${G7_TAG}S`);
    await sign(page, G7_TAG, OWNER, g.team);
    await openReportByMenu(page, G7_TAG);

    await test.step(G7.then, async () => {
      // Counted: the window opens on Account 1's Rp 500.000 (Account 3 held nothing), and the move between the team's
      // own two accounts nets to zero. Left out, the window would open at Rp 0 and gain Rp 500.000.
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(G7_BCA + G7_PAY));
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(0));
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(G7_BCA + G7_PAY));
      await expect.soft(await cell(page, day(10), COLUMN.transfer)).toHaveText("—");
      // Ranked with the others: Account 1's row under Change by Account, −Rp 500.000, closing at Rp 0.
      await page.getByTestId("account-report-by-account-detail").click();
      const movers = page.getByTestId("movers-account");
      await expect(movers).toBeVisible();
      const bcaRow = movers.getByTestId(`movers-row-accountId-${g.bca}`);
      await expect.soft(bcaRow).toContainText(name);
      // Desktop: Account · Net change · Closing balance.
      await expect.soft(bcaRow.locator(":scope > td").nth(1)).toHaveText(signed(-G7_MOVED));
      await expect.soft(bcaRow.locator(":scope > td").nth(2)).toHaveText(balance(0));
      await page.keyboard.press("Escape");
      await expect(movers).toBeHidden();
      // Offered in the account filter — and picked, its own figures.
      await page.getByTestId("account-report-account").click();
      await expect.soft(page.getByTestId(`account-report-account-option-${g.bca}`)).toContainText(name);
      await page.keyboard.press("Escape");
      await pickAccount(page, g.bca);
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(G7_BCA));
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(-G7_MOVED));
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(0));
      await expect.soft(await cell(page, day(10), COLUMN.transfer)).toHaveText(typeCell(-G7_MOVED));
    });
    await test.step("regression: the archived account is archived", async () => {
      const list = await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountList", {
        teamId: g.team,
        filter: { archivedOnly: true },
        dataRequest: ["FINANCIAL_ACCOUNT_LIST_DATA_TYPE_ACCOUNT"],
        page: { page: 1, limit: 10 },
      });
      expect.soft((list.ids ?? []).map(String)).toEqual([g.bca]);
    });
  });
});
