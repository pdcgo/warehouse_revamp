import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  SELLING,
  account,
  accountName,
  balance,
  capital,
  day,
  figure,
  openReport,
  posted,
  sign,
  signed,
  team,
  transfer,
} from "../shared/account_report_ground";

// ── open account movers — the check behind docs/acceptances/financial_account/report.md, given 29 ────────────────────
//
// Given 29 (e2e · selling:owner · open account movers), realigned to ONE sample role (docs/acceptances/guide.md,
// e2e-tests-one-role): one test.describe per given + when, its case in parentheses, one test.step("then: …") per then,
// stored verbatim (acceptance_mark.py matches the literal text); a step that is no then is named `regression: …`. The
// report as it opens is account_wants_to_open_account_report.spec.ts; the family shares account_report_ground.ts.
//
// The doc's case words → this spec's data (each made unique by SUFFIX): Account 1 = "BCA 24S …" (bank BCA) · Account 3 =
// "ShopeePay 24S …" (wallet ShopeePay) · User 1 = the team's selling:owner `e2egr24so…` (the tag 24S is the data's own
// name, not the doc's id).
//
// Removed, ✅ by a cheaper test (unittest = backend/services/financial_account_service/financial_account_v1/
// report_acceptance_test.go): given 29 as selling:admin, selling:cs and the three warehouse roles, with the warehouse
// team's seeding (who may read the movers: unittest TestReportAcceptance_30_AccountsRankedByTheirChange, every role) ·
// every role's "— the opening balance" test (a test.fail on report 30's then "every account ranked by its change, with
// opening, change and closing" — report 30 is the RPC's (MetricSearch), proven in Go by
// TestReportAcceptance_30_AccountsRankedByTheirChange; the dialog's missing opening column is no then any more).
//
// Business rules:
// - WHAT MOVED THE MONEY, BY ACCOUNT (MoversDialog.tsx; financial_accounts_decision.md, the Akun · Penyedia cards): the
//   Account card names the one that moved most and "Details ›" (`account-report-by-account-detail`) opens all of them —
//   ranked by the SIZE of the change, the largest in or out first (useAccountReportGroups: the search returns every key,
//   the size order is applied on the screen), each with its net change and closing balance, and a Total row equal to the
//   Net change and Closing balance cards. An account row opens the account's page (owner: *"akun di perubahan per akun?
//   boleh sih disitu"*).
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team of its own, its selling:owner in it;
// accounts opened 40 days ago, before the default window (the last 1 month). BCA opens with Rp 2.000.000, ShopeePay with
// Rp 3.000.000 — the larger, so a ranking by opening or by closing would put ShopeePay first. In the window: Rp 650.000
// capital out of BCA 8 days ago, and Rp 900.000 from BCA to ShopeePay 3 days ago. Both are posted by the account service
// itself (no listener).
//   → BCA: opening Rp 2.000.000 · change −Rp 1.550.000 · closing Rp 450.000
//   → ShopeePay: opening Rp 3.000.000 · change +Rp 900.000 · closing Rp 3.900.000
//   → ranked by the size of the change: BCA (1.550.000) before ShopeePay (900.000) — a signed ranking, an opening or a
//     closing ranking would each put ShopeePay first, so only "by its change" reads BCA first.
//   → the team: opening Rp 5.000.000 · net change −Rp 650.000 · closing Rp 4.350.000
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), on its defaults, "Details ›" on
// the Account card.

// The report's days are Jakarta days; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G29 = {
  case: "Account 1 Rp 2.000.000, before the last 1 month · Account 3 Rp 3.000.000, before the last 1 month · in the last 1 month: capital Rp 650.000 out of Account 1 · in the last 1 month: transfer Rp 900.000 from Account 1 to Account 3",
  thenOpens: "then: an account opens its page when clicked",
};

const OWNER = SELLING[0]; // selling:owner — the given's one role
const TAG = "24S"; // the team's tag — its accounts' names carry it

const BCA_OPEN = 2_000_000;
const PAY_OPEN = 3_000_000;
const CAPITAL_OUT = 650_000; // 8 days ago, out of BCA
const TRANSFER = 900_000; // 3 days ago, BCA → ShopeePay
const AGO = { capital: 8, transfer: 3 };

const BCA_CHANGE = -CAPITAL_OUT - TRANSFER; // −1.550.000
const PAY_CHANGE = TRANSFER; // +900.000
const BCA_CLOSE = BCA_OPEN + BCA_CHANGE; // 450.000
const PAY_CLOSE = PAY_OPEN + PAY_CHANGE; // 3.900.000
const OPEN = BCA_OPEN + PAY_OPEN; // 5.000.000
const NET = BCA_CHANGE + PAY_CHANGE; // −650.000
const CLOSE = OPEN + NET; // 4.350.000

let ground: { team: string; bca: string; pay: string };

/** Given 29's ground: the selling team with its owner, its BCA and ShopeePay. */
async function seed() {
  const teamId = await team("24", "S", [OWNER]);
  const bca = await account(teamId, TAG, "bca", BCA_OPEN, day(40));
  const pay = await account(teamId, TAG, "shopeepay", PAY_OPEN, day(40));
  await capital(teamId, bca, "OUT", CAPITAL_OUT, day(AGO.capital));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  ground = await seed();

  // Both moves are on the daily rows before the owner reads them.
  const g = ground;
  await posted("given 29 BCA's change", () => figure(g.team, g.bca, "change", day(20)), BCA_CHANGE);
  await posted("given 29 ShopeePay's change", () => figure(g.team, g.pay, "change", day(20)), PAY_CHANGE);
});

/** THE WHEN — "Details ›" on the Account card; the movers dialog open. */
async function openMovers(page: Page) {
  await page.getByTestId("account-report-by-account-detail").click();
  const dialog = page.getByTestId("movers-account");
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("Change by Account");

  return dialog;
}

/** The dialog's account rows in the order it draws them — their account ids. */
async function order(page: Page): Promise<string[]> {
  return page
    .getByTestId("movers-account")
    .locator('[data-testid^="movers-row-"]')
    .evaluateAll((els) => els.map((el) => (el.getAttribute("data-testid") ?? "").replace("movers-row-accountId-", "")));
}

const row = (page: Page, accountId: string) => page.getByTestId("movers-account").getByTestId(`movers-row-accountId-${accountId}`);

/** On the report, as the owner, its defaults; the cards the dialog answers for checked first. */
async function onReport(page: Page) {
  const g = ground;
  await sign(page, "24", OWNER, g.team);
  await openReport(page, "24", OWNER);
  await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
  await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
  await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));
  // The Account card names the one that moved most — BCA, by the size of its change.
  await expect.soft(page.getByTestId("account-report-by-account")).toContainText(accountName("bca", TAG));
  await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(BCA_CHANGE));
  await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Biggest of 2 accounts");

  return g;
}

// ── 29 · what the change is made of, by account ──────────────────────────────────────────────────────────────────────

test.describe(`selling:owner wants to see what the change is made of (${G29.case})`, () => {
  test(`selling:owner open account movers (${G29.case})`, async ({ page }) => {
    const g = await onReport(page);

    // WHEN — Details › on the Account card.
    const dialog = await openMovers(page);
    await expect.soft(dialog).toContainText("The whole team");

    await test.step("regression: every account ranked by the size of its change, with its change and closing", async () => {
      // BCA moved −1.550.000, ShopeePay +900.000: by the size of the change BCA is first — though ShopeePay opened
      // and closed higher, and its change is the larger signed one.
      await expect(row(page, g.bca)).toBeVisible();
      expect.soft(await order(page)).toEqual([g.bca, g.pay]);
      // Desktop: Account · Net change · Closing balance.
      await expect.soft(row(page, g.bca).locator(":scope > td").nth(0)).toContainText(accountName("bca", TAG));
      await expect.soft(row(page, g.bca).locator(":scope > td").nth(1)).toHaveText(signed(BCA_CHANGE));
      await expect.soft(row(page, g.bca).locator(":scope > td").nth(2)).toHaveText(balance(BCA_CLOSE));
      await expect.soft(row(page, g.pay).locator(":scope > td").nth(0)).toContainText(accountName("shopeepay", TAG));
      await expect.soft(row(page, g.pay).locator(":scope > td").nth(1)).toHaveText(signed(PAY_CHANGE));
      await expect.soft(row(page, g.pay).locator(":scope > td").nth(2)).toHaveText(balance(PAY_CLOSE));
      // The Total row is the team's — the Net change and Closing balance cards.
      const total = dialog.getByTestId("movers-total-account");
      await expect.soft(total.locator(":scope > td").nth(0)).toHaveText("Total");
      await expect.soft(total.locator(":scope > td").nth(1)).toHaveText(signed(NET));
      await expect.soft(total.locator(":scope > td").nth(2)).toHaveText(balance(CLOSE));
    });

    await test.step(G29.thenOpens, async () => {
      // BCA's row, clicked: its own page.
      await row(page, g.bca).locator(":scope > td").first().click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${g.bca}(\\?|$)`));
      await expect(page.getByTestId("financial-account-page")).toBeVisible();
      await expect.soft(page.getByTestId("account-name-heading")).toHaveText(accountName("bca", TAG));
      // Back on the report, ShopeePay's row opens ShopeePay's page.
      await page.goBack();
      await expect(page.getByTestId("account-report-page")).toBeVisible();
      await expect(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));
      await openMovers(page);
      await row(page, g.pay).locator(":scope > td").first().click();
      await expect(page).toHaveURL(new RegExp(`/financial-accounts/${g.pay}(\\?|$)`));
      await expect(page.getByTestId("financial-account-page")).toBeVisible();
      await expect.soft(page.getByTestId("account-name-heading")).toHaveText(accountName("shopeepay", TAG));
    });
  });
});
