import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import {
  COLUMN,
  SELLING,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  balance,
  capital,
  cell,
  column,
  day,
  openReport,
  pickAccount,
  seriesRow,
  seriesRows,
  sideOf,
  sign,
  signed,
  team,
  transfer,
  typeCell,
} from "./account_report_ground";

// ── filter report by account — the check behind docs/acceptances/financial_account/report.md § account (given 22) ─────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// the family shares account_report_ground.ts.
//
// Business rules:
// - the account filter (`account-report-account`, in the address as `account=<id>`) narrows the WHOLE page to one
//   account: the three cards (opening balance, net change, closing balance) and the periods table read that account's
//   money alone; a transfer between two of the team's accounts nets to nothing for the team, and reads as its out-leg
//   on the account it left.
// - the two mover cards (by account, by provider) rank the team's accounts and providers — one account has nothing to
//   rank, so they are not drawn while one is picked (ReportSummary.tsx, the owner's *"keduanya"*).
//
// GROUND (beforeAll, as root, through the API from the test runner): per side a team of its own, the side's three roles
// in it; bank BCA (operational) opened 60 days ago with Rp 1.000.000 and wallet ShopeePay opened 60 days ago with
// Rp 400.000 — both before the report's default window (the last 1 month). In the window: capital in of Rp 150.000 to
// BCA 6 days ago (BCA's own move), capital in of Rp 70.000 to ShopeePay 4 days ago (ShopeePay's own — it must NOT reach
// BCA's rows), and the given's transfer from BCA to ShopeePay of Rp 250.000 3 days ago.
//   → the team:  opening Rp 1.400.000 · net change +Rp 220.000 · closing Rp 1.620.000; the transfer day reads "—"
//   → BCA alone: opening Rp 1.000.000 · net change −Rp 100.000 · closing Rp 900.000; the transfer day −Rp 250.000
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), BCA picked in the account filter.

// The report's days are Jakarta days; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G22 = {
  case: "active bank BCA · active wallet ShopeePay · transfer from BCA to ShopeePay · BCA picked",
  thenFigures: "then: opening balance, net change and closing balance are BCA's alone",
  thenCards: "then: account and provider cards gone",
  thenRows: "then: rows hold only BCA's movements, the transfer out included",
};

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

const BCA_OPEN = 1_000_000;
const PAY_OPEN = 400_000;
const BCA_IN = 150_000; // 6 days ago, BCA's own
const PAY_IN = 70_000; // 4 days ago, ShopeePay's own
const MOVED = 250_000; // 3 days ago, BCA → ShopeePay

const BCA_IN_ON = day(6);
const PAY_IN_ON = day(4);
const MOVED_ON = day(3);

const ground = {} as Record<Side, { team: string; bca: string; pay: string }>;

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) {
    const t = await team("22", side);
    const bca = await account(t, `22${side}`, "bca", BCA_OPEN, day(60));
    const pay = await account(t, `22${side}`, "shopeepay", PAY_OPEN, day(60));
    await capital(t, bca, "IN", BCA_IN, BCA_IN_ON);
    await capital(t, pay, "IN", PAY_IN, PAY_IN_ON);
    await transfer(t, bca, pay, MOVED, MOVED_ON);
    ground[side] = { team: t, bca, pay };
  }
});

/** Every row of the periods table as [its day, its Net change], whitespace collapsed. */
async function netChanges(page: Page): Promise<[string, string][]> {
  const at = await column(page, COLUMN.change);

  return seriesRows(page).evaluateAll(
    (rows, i) =>
      rows.map((row) => [
        (row.getAttribute("data-testid") ?? "").replace("account-report-series-row-", ""),
        (row.querySelectorAll(":scope > td")[i]?.textContent ?? "").replace(/\s+/g, " ").trim(),
      ]) as [string, string][],
    at,
  );
}

const norm = (s: string) => s.replace(/\s+/g, " ").trim();

// ── 22 · BCA picked: BCA's money alone ───────────────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all wants to see one account's money (${G22.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} filter report by account`, async ({ page }) => {
      const g = ground[sideOf(r)];
      await sign(page, "22", r, g.team);
      await openReport(page, "22", r);

      await test.step("regression: before the pick, the report is the whole team's", async () => {
        await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(BCA_OPEN + PAY_OPEN));
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(BCA_IN + PAY_IN));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(BCA_OPEN + PAY_OPEN + BCA_IN + PAY_IN));
        // The two mover cards are drawn for the team …
        await expect(page.getByTestId("account-report-by-account")).toBeVisible();
        await expect(page.getByTestId("account-report-by-provider")).toBeVisible();
        // … the transfer between its own accounts nets to nothing, and ShopeePay's own capital is the team's.
        await expect.soft(await cell(page, MOVED_ON, COLUMN.transfer)).toHaveText("—");
        await expect.soft(await cell(page, PAY_IN_ON, COLUMN.capital)).toHaveText(typeCell(PAY_IN));
      });

      // WHEN — BCA picked in the account filter.
      await pickAccount(page, g.bca);

      await test.step(G22.thenFigures, async () => {
        await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(BCA_OPEN));
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(BCA_IN - MOVED));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(BCA_OPEN + BCA_IN - MOVED));
      });

      await test.step(G22.thenCards, async () => {
        await expect.soft(page.getByTestId("account-report-by-account")).toHaveCount(0);
        await expect.soft(page.getByTestId("account-report-by-provider")).toHaveCount(0);
        // The three figure cards stay.
        await expect.soft(page.getByTestId("account-report-open")).toBeVisible();
        await expect.soft(page.getByTestId("account-report-change")).toBeVisible();
        await expect.soft(page.getByTestId("account-report-close")).toBeVisible();
      });

      await test.step(G22.thenRows, async () => {
        // The transfer out, on the day it moved: −Rp 250.000 off BCA.
        await expect.soft(await cell(page, MOVED_ON, COLUMN.transfer)).toHaveText(typeCell(-MOVED));
        await expect.soft(await cell(page, MOVED_ON, COLUMN.change)).toHaveText(signed(-MOVED));
        await expect.soft(await cell(page, MOVED_ON, COLUMN.close)).toHaveText(balance(BCA_OPEN + BCA_IN - MOVED));
        // BCA's own capital is in its rows …
        await expect.soft(await cell(page, BCA_IN_ON, COLUMN.capital)).toHaveText(typeCell(BCA_IN));
        await expect.soft(await cell(page, BCA_IN_ON, COLUMN.close)).toHaveText(balance(BCA_OPEN + BCA_IN));
        // … ShopeePay's is not: its day is quiet on BCA.
        await expect.soft(await cell(page, PAY_IN_ON, COLUMN.capital)).toHaveText("—");
        await expect.soft(await cell(page, PAY_IN_ON, COLUMN.change)).toHaveText(signed(0));
        await expect.soft(await cell(page, PAY_IN_ON, COLUMN.close)).toHaveText(balance(BCA_OPEN + BCA_IN));
        await expect.soft(await cell(page, day(7), COLUMN.close)).toHaveText(balance(BCA_OPEN));
        // And on the whole page of rows, BCA's two moves are the only ones.
        await expect(seriesRow(page, MOVED_ON)).toBeVisible();
        const moved = (await netChanges(page)).filter(([, text]) => text !== norm(signed(0)));
        expect.soft(moved).toEqual([
          [MOVED_ON, norm(signed(-MOVED))],
          [BCA_IN_ON, norm(signed(BCA_IN))],
        ]);
      });
    });
  }
});
