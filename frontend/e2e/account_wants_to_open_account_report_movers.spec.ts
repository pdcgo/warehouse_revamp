import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  SELLING,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  accountName,
  balance,
  capital,
  day,
  figure,
  openReport,
  posted,
  sideOf,
  sign,
  signed,
  team,
  transfer,
} from "./account_report_ground";

// ── open account movers — the check behind docs/acceptances/financial_account/report.md § detail (given 24) ──────────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// the family shares account_report_ground.ts.
//
// Business rules:
// - WHAT MOVED THE MONEY, BY ACCOUNT (MoversDialog.tsx; financial_accounts_decision.md, the Akun · Penyedia cards): the
//   Account card names the one that moved most and "Details ›" (`account-report-by-account-detail`) opens all of them —
//   ranked by the SIZE of the change, the largest in or out first (useAccountReportGroups: the search returns every key,
//   the size order is applied on the screen), each with its net change and closing balance, and a Total row equal to the
//   Net change and Closing balance cards. An account row opens the account's page (owner: *"akun di perubahan per akun?
//   boleh sih disitu"*).
// - ⚠ NOT BUILT: the dialog draws no OPENING balance. Its screen decision (2026-10-07) lists *name, net change, close*;
//   this then (written 2026-11-24, later) asks for *opening, change and closing* — the `Mover` already carries `open`
//   ("the Rincian tab reads it; the dialog does not"). So then 1's check is its own `test.fail` per role, and what IS
//   built of it (the ranking, the change, the closing) is a `regression:` step of each role's test.
//
// GROUND (beforeAll, as root, through the API from the test runner): per side a team of its own, the side's three roles
// in it; accounts opened 40 days ago, before the default window (the last 1 month). BCA opens with Rp 2.000.000,
// ShopeePay with Rp 3.000.000 — the larger, so a ranking by opening or by closing would put ShopeePay first. In the
// window: Rp 650.000 capital out of BCA 8 days ago, and Rp 900.000 from BCA to ShopeePay 3 days ago. Both are posted by
// the account service itself (no listener).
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

const G24 = {
  case: "active bank BCA · active wallet ShopeePay · both moved in the last 1 month",
  thenRanked: "then: every account ranked by its change, with opening, change and closing",
  thenOpens: "then: an account opens its page when clicked",
};

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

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

const ground = {} as Record<Side, { team: string; bca: string; pay: string }>;

/** Given 24's ground on one side. */
async function seed(side: Side) {
  const teamId = await team("24", side);
  const tag = `24${side}`;
  const bca = await account(teamId, tag, "bca", BCA_OPEN, day(40));
  const pay = await account(teamId, tag, "shopeepay", PAY_OPEN, day(40));
  await capital(teamId, bca, "OUT", CAPITAL_OUT, day(AGO.capital));
  await transfer(teamId, bca, pay, TRANSFER, day(AGO.transfer));

  return { team: teamId, bca, pay };
}

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) ground[side] = await seed(side);

  // Both moves are on the daily rows before any role reads them.
  for (const side of SIDES) {
    const g = ground[side];
    await posted(`given 24 ${side} BCA's change`, () => figure(g.team, g.bca, "change", day(20)), BCA_CHANGE);
    await posted(`given 24 ${side} ShopeePay's change`, () => figure(g.team, g.pay, "change", day(20)), PAY_CHANGE);
  }
});

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

/** The rupiah figures a text carries, in order, signed: "−Rp 1.550.000 Rp 450.000" → [−1550000, 450000]. */
const figures = (text: string) =>
  [...norm(text).matchAll(/([−-]?)Rp\s?([\d.]+)/g)].map(([, sign, n]) => (sign ? -1 : 1) * Number(n!.replace(/\./g, "")));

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

/** On the report, as the role, its defaults; the cards the dialog answers for checked first. */
async function onReport(page: Page, r: Role) {
  const g = ground[sideOf(r)];
  await sign(page, "24", r, g.team);
  await openReport(page, "24", r);
  await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPEN));
  await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(NET));
  await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));
  // The Account card names the one that moved most — BCA, by the size of its change.
  await expect.soft(page.getByTestId("account-report-by-account")).toContainText(accountName("bca", `24${sideOf(r)}`));
  await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(BCA_CHANGE));
  await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Biggest of 2 accounts");

  return g;
}

// ── 24 · what the change is made of, by account ──────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all wants to see what the change is made of (${G24.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} open account movers`, async ({ page }) => {
      const g = await onReport(page, r);
      const tag = `24${sideOf(r)}`;

      // WHEN — Details › on the Account card.
      const dialog = await openMovers(page);
      await expect.soft(dialog).toContainText("The whole team");

      await test.step("regression: every account ranked by the size of its change, with its change and closing — what is built of then 1", async () => {
        // BCA moved −1.550.000, ShopeePay +900.000: by the size of the change BCA is first — though ShopeePay opened
        // and closed higher, and its change is the larger signed one.
        await expect(row(page, g.bca)).toBeVisible();
        expect.soft(await order(page)).toEqual([g.bca, g.pay]);
        // Desktop: Account · Net change · Closing balance.
        await expect.soft(row(page, g.bca).locator(":scope > td").nth(0)).toContainText(accountName("bca", tag));
        await expect.soft(row(page, g.bca).locator(":scope > td").nth(1)).toHaveText(signed(BCA_CHANGE));
        await expect.soft(row(page, g.bca).locator(":scope > td").nth(2)).toHaveText(balance(BCA_CLOSE));
        await expect.soft(row(page, g.pay).locator(":scope > td").nth(0)).toContainText(accountName("shopeepay", tag));
        await expect.soft(row(page, g.pay).locator(":scope > td").nth(1)).toHaveText(signed(PAY_CHANGE));
        await expect.soft(row(page, g.pay).locator(":scope > td").nth(2)).toHaveText(balance(PAY_CLOSE));
        // The Total row is the team's — the Net change and Closing balance cards.
        const total = dialog.getByTestId("movers-total-account");
        await expect.soft(total.locator(":scope > td").nth(0)).toHaveText("Total");
        await expect.soft(total.locator(":scope > td").nth(1)).toHaveText(signed(NET));
        await expect.soft(total.locator(":scope > td").nth(2)).toHaveText(balance(CLOSE));
      });

      await test.step(G24.thenOpens, async () => {
        // BCA's row, clicked: its own page.
        await row(page, g.bca).locator(":scope > td").first().click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${g.bca}(\\?|$)`));
        await expect(page.getByTestId("financial-account-page")).toBeVisible();
        await expect.soft(page.getByTestId("account-name-heading")).toHaveText(accountName("bca", tag));
        // Back on the report, ShopeePay's row opens ShopeePay's page.
        await page.goBack();
        await expect(page.getByTestId("account-report-page")).toBeVisible();
        await expect(page.getByTestId("account-report-close-value")).toHaveText(balance(CLOSE));
        await openMovers(page);
        await row(page, g.pay).locator(":scope > td").first().click();
        await expect(page).toHaveURL(new RegExp(`/financial-accounts/${g.pay}(\\?|$)`));
        await expect(page.getByTestId("financial-account-page")).toBeVisible();
        await expect.soft(page.getByTestId("account-name-heading")).toHaveText(accountName("shopeepay", tag));
      });
    });

    test(`${r.given} open account movers — the opening balance`, async ({ page }) => {
      test.fail(
        true,
        "⬜ not built — the movers dialog (Change by Account) draws each account's change and closing but no opening " +
          "balance: its screen decision (financial_accounts_decision.md, 2026-10-07: name, net change, close) predates " +
          "this then (2026-11-24). e2e_report/tester/20261129-083552-acceptance-open-account-movers.md",
      );
      const g = await onReport(page, r);

      // WHEN — Details › on the Account card.
      const dialog = await openMovers(page);

      await test.step(G24.thenRanked, async () => {
        await expect(row(page, g.bca)).toBeVisible();
        // Ranked by its change — by the size of it: BCA (−1.550.000) before ShopeePay (+900.000).
        expect.soft(await order(page)).toEqual([g.bca, g.pay]);
        // Each with its opening, change and closing — wherever the row puts them.
        for (const [id, open, change, close] of [
          [g.bca, BCA_OPEN, BCA_CHANGE, BCA_CLOSE],
          [g.pay, PAY_OPEN, PAY_CHANGE, PAY_CLOSE],
        ] as const) {
          const read = figures(await row(page, id).innerText());
          expect.soft(read, `account ${id}: its change and closing`).toEqual(expect.arrayContaining([change, close]));
          expect.soft(read, `account ${id}: its opening balance Rp ${open}`).toContain(open);
        }
        // …under an Opening balance heading beside Net change and Closing balance.
        const headings = (await dialog.locator("thead th").allTextContents()).map((t) => t.trim());
        expect.soft(headings).toEqual(expect.arrayContaining(["Net change", "Closing balance"]));
        expect.soft(headings, "an Opening balance column").toContain("Opening balance");
      });
    });
  }
});
