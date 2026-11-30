import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { asRoot, today } from "./metric_ground";
import {
  COLUMN,
  SELLING,
  WAREHOUSE,
  SUFFIX,
  type Role,
  type Side,
  account,
  accountName,
  accountsOfShop,
  balance,
  cell,
  column,
  day,
  expense,
  figure,
  lastMonth,
  logRows,
  openReport,
  pickAccount,
  posted,
  reconcile,
  seriesRows,
  sideOf,
  sign,
  signed,
  team,
  transfer,
  typeCell,
  withdrawal,
} from "./account_report_ground";

// ── open account report — the checks behind docs/acceptances/financial_account/report.md § open (givens 1–4) ────────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The columns' givens (5–18) are
// account_wants_to_open_account_report_columns.spec.ts; financial_accounts.spec.ts keeps the report's older regression
// (the report agrees with the accounts page).
//
// Business rules (docs/business/financial_account/context_decision.md):
// - the-report-is-five-cards-and-one-table — opening balance (at the start of the first day), net change (its share of
//   the opening), closing balance (opening + net change), and the account and the provider that moved most.
// - a-row-counts-on-the-day-the-money-moved — a transfer typed today for yesterday lands in yesterday's row.
// - the-daily-row-is-written-with-the-log-row — the report never lags the balances: an expense shows at once.
// - Every account the report can name is offered, archived and Lainnya included (AccountFilter) — its past happened.
//
// GROUND (beforeAll, as root, through the API from the test runner): per given and side a team of its own, the side's
// three roles in it (given 2: a team per role — the role's own test records the expense). Accounts open 40 days ago, so
// the last-1-month window opens on their balance.
//   1  BCA opens with Rp 1.000.000, ShopeePay with Rp 500.000. In the window: a withdrawal of Rp 2.000.000 into BCA
//      15 days ago, an expense of Rp 300.000 from BCA 8 days ago, Rp 400.000 from BCA to ShopeePay 3 days ago.
//      Selling: the team's shop Melati points at BCA (FinancialAccountShopSet) and its withdrawal is pushed as settlement
//      would. Warehouse (a warehouse links no shop — ShopSet answers not_found): a withdrawal of Rp 1.000.000 from a shop
//      id no shop has, 40 days ago, lands an unknown account; it is filled in as bank BCA (FinancialAccountIdentify — the
//      same account, its link kept), so the in-window Rp 2.000.000 from that shop lands in BCA too. The warehouse's
//      expense is typed by root (Biaya's door is the selling team's; ExpenseCreate takes the warehouse's team).
//      → opening Rp 1.500.000, net change +Rp 1.700.000, closing Rp 3.200.000; BCA +Rp 1.300.000, ShopeePay
//      +Rp 400.000.
//   2  per role: BCA opens with Rp 1.000.000; the role's test records an expense of Rp 250.000 from it, today.
//   3  BCA Rp 1.000.000, ShopeePay Rp 500.000; a transfer of Rp 200.000 created today for yesterday.
//   4  BCA Rp 500.000, ShopeePay Rp 100.000; 10 days ago Rp 400.000 to ShopeePay, 5 days ago BCA counted at Rp 0
//      (a Rp 100.000 adjustment), then BCA archived (at zero).
//
// THE WHEN, as the person does it: the Account Report at /financial-accounts/report (the accounts page's button opens
// it — financial_accounts.spec.ts), on its defaults.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G1 = {
  case:
    "active bank BCA · active wallet ShopeePay · in the last 1 month: withdrawal into BCA · expense from BCA · transfer from BCA to ShopeePay · BCA moved most",
  thenOpens: "then: opens on the last 1 month, by day",
  thenOpening: "then: opening balance, at the start of the first day",
  thenNet: "then: net change, with its share of the opening balance",
  thenClosing: "then: closing balance, said to be opening balance + net change",
  thenAccount: "then: account card: BCA, biggest of 2 accounts",
  thenProvider: "then: provider card: BCA, biggest of 2 providers",
  thenRows: "then: one row per day with its closing balance, quiet days included, newest first",
  thenTransfer: "then: transfer nets to zero for the team",
};
const G2 = { case: "active bank BCA · expense from BCA recorded just now", then: "then: the expense shows at once in today's row" };
const G3 = {
  case: "active bank BCA · active wallet ShopeePay · transfer created today · money moved yesterday",
  then: "then: the transfer counted in yesterday's row",
};
const G4 = { case: "archived bank BCA · it moved in the last 1 month", then: "then: BCA still counted, and offered in the account filter" };

const WANTS = "wants to know what moved the money";
const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

// Given 1's figures.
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
// Given 2, 3, 4.
const JUST_NOW = 250_000;
const YESTERDAY_TRANSFER = 200_000;
const G4_BCA = 500_000;
const G4_PAY = 100_000;
const G4_MOVED = 400_000;
const G4_SHORT = 100_000;

// A shop id no shop has — the warehouse's withdrawals come from it (the listener needs no shop to hold its money).
const ORPHAN = String(800_000 + Number(SUFFIX.slice(0, 5)));

interface Pair {
  team: string;
  bca: string;
  pay: string;
}
const ground = {
  g1: {} as Record<Side, Pair>,
  g2: {} as Record<string, { team: string; bca: string }>, // role key →
  g3: {} as Record<Side, Pair>,
  g4: {} as Record<Side, Pair>,
};

/** Given 1's ground on one side. */
async function seedGiven1(side: Side): Promise<Pair> {
  const teamId = await team("1", side);
  const tag = `1${side}`;
  let bca: string;
  let shop: string;
  if (side === "S") {
    bca = await account(teamId, tag, "bca", BCA_OPEN, day(40));
    shop = String(
      (
        await asRoot("selling.v1.ShopService/ShopCreate", {
          teamId,
          name: `E2E Melati ${tag} ${SUFFIX}`,
          shopCode: `GM1${SUFFIX.slice(0, 6)}`,
          marketplace: "MARKETPLACE_SHOPEE",
        })
      ).shop.id,
    );
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountShopSet", { teamId, shopId: shop, accountId: bca });
  } else {
    shop = ORPHAN;
    await withdrawal(teamId, shop, BCA_OPEN, day(40), `${tag}-before`);
    const landed = await accountsOfShop(teamId, shop);
    expect(landed, "given 1: the warehouse's unknown account").toHaveLength(1);
    bca = landed[0]!;
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountIdentify", {
      teamId,
      accountId: bca,
      fillIn: {
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        accountNumber: `E2E-GR-${tag}-bca-${SUFFIX}`,
        holderName: "E2E",
        name: accountName("bca", tag),
      },
    });
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountOperationalSet", {
      teamId,
      accountId: bca,
      operational: true,
    });
  }
  const pay = await account(teamId, tag, "shopeepay", PAY_OPEN, day(40));
  await withdrawal(teamId, shop, WITHDRAWAL, day(AGO.withdrawal), `${tag}-window`);
  await expense(teamId, bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", EXPENSE, day(AGO.expense));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

/** A two-account team (BCA + ShopeePay, opened 40 days ago) for a given on one side. */
async function pair(g: string, side: Side, bcaOpen: number, payOpen: number): Promise<Pair> {
  const teamId = await team(g, side);
  const bca = await account(teamId, `${g}${side}`, "bca", bcaOpen, day(40));
  const pay = await account(teamId, `${g}${side}`, "shopeepay", payOpen, day(40));

  return { team: teamId, bca, pay };
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) {
    ground.g1[side] = await seedGiven1(side);

    // GIVEN 3 — the transfer typed today for yesterday.
    ground.g3[side] = await pair("3", side, BCA_OPEN, PAY_OPEN);
    await transfer(ground.g3[side].team, ground.g3[side].bca, ground.g3[side].pay, YESTERDAY_TRANSFER, day(1));

    // GIVEN 4 — BCA moved out in the window, counted at zero and archived.
    const g4 = (ground.g4[side] = await pair("4", side, G4_BCA, G4_PAY));
    await transfer(g4.team, g4.bca, g4.pay, G4_MOVED, day(10));
    await reconcile(g4.team, g4.bca, 0, day(5));
    await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountArchive", { teamId: g4.team, accountId: g4.bca });
  }

  // GIVEN 2 — a team per role, its BCA; the expense is the role's own test's.
  for (const r of ROLES) {
    const tag = `2-${r.key}`;
    const teamId = await team(tag, sideOf(r), [r]);
    ground.g2[r.key] = { team: teamId, bca: await account(teamId, `2${r.key}`, "bca", BCA_OPEN, day(40)) };
  }

  // Given 1's money a listener posts, waited for: every role then reads the settled figure.
  for (const side of SIDES) {
    const g = ground.g1[side];
    await posted(`given 1 ${side} withdrawal`, () => figure(g.team, g.bca, "withdrawal", day(20)), WITHDRAWAL);
    await posted(`given 1 ${side} expense`, () => figure(g.team, g.bca, "expense", day(20)), -EXPENSE);
  }
});

/** Given 1's team-wide closing balance at the end of the day `ago` days back. */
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

test.describe(`selling:all · warehouse:all ${WANTS} (${G1.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open account report`, async ({ page }) => {
      const side = sideOf(r);
      const g = ground.g1[side];
      const { from, to, days } = lastMonth();
      await sign(page, "1", r, g.team);
      await openReport(page, "1", r);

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

      await test.step(G1.thenAccount, async () => {
        const card = page.getByTestId("account-report-by-account");
        await expect.soft(card).toContainText(accountName("bca", `1${side}`));
        await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(BCA_CHANGE));
        await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Biggest of 2 accounts");
      });

      await test.step(G1.thenProvider, async () => {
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
  }
});

// ── 2 · an expense recorded just now ─────────────────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all ${WANTS} (${G2.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open account report`, async ({ page }) => {
      const g = ground.g2[r.key]!;
      const d = today();
      await sign(page, `2-${r.key}`, r, g.team);

      // The given — the expense recorded just now (by root: a CS or a warehouse role types none), and its row on BCA.
      await expense(g.team, g.bca, "EXPENSE_KIND_OPERATIONAL", "EXPENSE_TYPE_ELECTRICITY", JUST_NOW, d);
      await expect
        .poll(async () => (await logRows(g.team, g.bca)).some((row) => row.changeType === "FINANCIAL_ACCOUNT_CHANGE_TYPE_EXPENSE"), {
          timeout: 60_000,
          message: "the expense's row on BCA",
        })
        .toBe(true);

      await openReport(page, `2-${r.key}`, r);

      await test.step(G2.then, async () => {
        // One load, no re-reading: the daily row is written with the account's row, so the report already has it.
        await expect.soft(await cell(page, d, COLUMN.expense)).toHaveText(typeCell(-JUST_NOW));
        await expect.soft(await cell(page, d, COLUMN.change)).toHaveText(signed(-JUST_NOW));
        await expect.soft(await cell(page, d, COLUMN.close)).toHaveText(balance(BCA_OPEN - JUST_NOW));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(BCA_OPEN - JUST_NOW));
      });
    });
  }
});

// ── 3 · a transfer typed today for yesterday ─────────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all ${WANTS} (${G3.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open account report`, async ({ page }) => {
      const side = sideOf(r);
      const g = ground.g3[side];
      const yesterday = day(1);
      await sign(page, "3", r, g.team);
      await openReport(page, "3", r);

      await test.step(G3.then, async () => {
        // The whole team: the two legs are its own, so the day nets to nothing — the day it moved is read per account.
        await expect.soft(await cell(page, yesterday, COLUMN.transfer)).toHaveText("—");
        await expect.soft(await cell(page, today(), COLUMN.transfer)).toHaveText("—");
        // BCA picked: the Rp 200.000 left it YESTERDAY — the day the money moved, not the day it was typed.
        await pickAccount(page, g.bca);
        await expect.soft(await cell(page, yesterday, COLUMN.transfer)).toHaveText(typeCell(-YESTERDAY_TRANSFER));
        await expect.soft(await cell(page, yesterday, COLUMN.close)).toHaveText(balance(BCA_OPEN - YESTERDAY_TRANSFER));
        await expect.soft(await cell(page, today(), COLUMN.transfer)).toHaveText("—");
        await expect.soft(await cell(page, day(2), COLUMN.close)).toHaveText(balance(BCA_OPEN));
        // …and arrived in ShopeePay yesterday.
        await page.goto(`/financial-accounts/report?account=${g.pay}`);
        await expect(page.getByTestId("account-report-close-value")).toHaveText(balance(PAY_OPEN + YESTERDAY_TRANSFER));
        await expect.soft(await cell(page, yesterday, COLUMN.transfer)).toHaveText(typeCell(YESTERDAY_TRANSFER));
        await expect.soft(await cell(page, today(), COLUMN.transfer)).toHaveText("—");
      });
    });
  }
});

// ── 4 · an archived BCA that moved this month ────────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all ${WANTS} (${G4.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open account report`, async ({ page }) => {
      const side = sideOf(r);
      const g = ground.g4[side];
      const name = accountName("bca", `4${side}`);
      await sign(page, "4", r, g.team);
      await openReport(page, "4", r);

      await test.step(G4.then, async () => {
        // Counted: the window opens on BCA's Rp 500.000 too, and its moves are in the rows.
        await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(G4_BCA + G4_PAY));
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(-G4_SHORT));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(G4_BCA + G4_PAY - G4_SHORT));
        await expect.soft(await cell(page, day(5), COLUMN.adjustment)).toHaveText(typeCell(-G4_SHORT));
        // The archived BCA moved most (by the size of the change) — named on the account card, ranked with the others.
        await expect.soft(page.getByTestId("account-report-by-account")).toContainText(name);
        await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(-G4_BCA));
        await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Biggest of 2 accounts");
        await page.getByTestId("account-report-by-account-detail").click();
        const movers = page.getByTestId("movers-account");
        await expect(movers).toBeVisible();
        const bcaRow = movers.getByTestId(`movers-row-accountId-${g.bca}`);
        await expect.soft(bcaRow).toContainText(name);
        // Desktop: Account · Net change · Closing balance.
        await expect.soft(bcaRow.locator(":scope > td").nth(1)).toHaveText(signed(-G4_BCA));
        await expect.soft(bcaRow.locator(":scope > td").nth(2)).toHaveText(balance(0));
        await page.keyboard.press("Escape");
        await expect(movers).toBeHidden();
        // Offered in the account filter — and picked, its own figures.
        await page.getByTestId("account-report-account").click();
        await expect.soft(page.getByTestId(`account-report-account-option-${g.bca}`)).toContainText(name);
        await page.keyboard.press("Escape");
        await pickAccount(page, g.bca);
        await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(G4_BCA));
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(-G4_BCA));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(0));
        await expect.soft(await cell(page, day(10), COLUMN.transfer)).toHaveText(typeCell(-G4_MOVED));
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
  }
});
