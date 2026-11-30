import { expect, test } from "@playwright/test";
import { today } from "./metric_ground";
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
  day,
  openReport,
  pickRange,
  seriesRow,
  seriesRows,
  sideOf,
  sign,
  signed,
  team,
  typeCell,
} from "./account_report_ground";

// ── group report by month — the check behind docs/acceptances/financial_account/report.md § periods (given 21) ───────
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts,
// its period picker account_wants_to_change_account_report_period.spec.ts; all share account_report_ground.ts.
//
// Business rules:
// - the report reads daily, monthly and yearly as its periods table's grain (the page's Day · Month · Year segment,
//   `account-report-grain`, in the address as `grain=month`); a month row is keyed by its first day and labelled
//   `yyyy-mm`, every month the window touches listed — a quiet one included — newest first.
// - the-quick-ranges-are-days-then-months-then-years — ⚠ the quick range *Last 3 months* is counted on the calendar
//   from today (on 29 Nov it starts on 30 Aug), so by month it draws FOUR rows, the first month's tail included. The
//   given's "period 3 months" is read here as three CALENDAR months — the 1st of the month two back through today, picked
//   on the calendar — as the settlement report's own "3 rows, one per month" check does; the report names it for the owner.
//
// GROUND (beforeAll, as root, through the API from the test runner): per side a team of its own, the side's three roles
// in it, one bank account BCA (operational), opened 120 days ago with Rp 1.000.000 (before the window). Capital in of
// Rp 300.000 on the 15th of the month two back, nothing in the month between, Rp 100.000 today.
//   → by month: this month +Rp 100.000 closing Rp 1.400.000 · last month quiet, closing Rp 1.300.000 · the month two
//     back +Rp 300.000, closing Rp 1.300.000.
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), with the three months picked,
// the grain segment's *Month* (`account-report-grain-month`).

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const G21 = {
  case: "period 3 months · monthly",
  then: "then: 3 rows, one per month",
};

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

const OPENING = 1_000_000;
const MOVED_BEFORE = 300_000; // the month two back
const MOVED_TODAY = 100_000;

/** The first day of the month `n` months before today's (Jakarta), as yyyy-mm-01. */
function monthStart(n: number): string {
  const [y, m] = today().split("-").map(Number) as [number, number];

  return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 10);
}

/** The 15th of the month two back — always past, always inside the three months, always after the opening. */
const MOVED_ON = `${monthStart(2).slice(0, 7)}-15`;

const ground = {} as Record<Side, { team: string; bca: string }>;

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) {
    const t = await team("21", side);
    const bca = await account(t, `21${side}`, "bca", OPENING, day(120));
    await capital(t, bca, "IN", MOVED_BEFORE, MOVED_ON);
    await capital(t, bca, "IN", MOVED_TODAY, today());
    ground[side] = { team: t, bca };
  }
});

// ── 21 · three months by month: three rows ───────────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all wants to compare periods (${G21.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} group report by month`, async ({ page }) => {
      const g = ground[sideOf(r)];
      await sign(page, "21", r, g.team);
      await openReport(page, "21", r);

      // GIVEN — period 3 months: the 1st of the month two back through today, on the calendar.
      const from = monthStart(2);
      const to = today();
      await pickRange(page, from, to);
      await expect(page).toHaveURL(new RegExp(`[?&]range=${from}\\.\\.${to}(&|$)`));

      await test.step("regression: by day, the three months read a row per day", async () => {
        await expect(page.getByTestId("account-report-grain-day").locator("input")).toBeChecked();
        await expect(seriesRow(page, to)).toBeVisible();
        await expect(seriesRows(page)).toHaveCount(20); // a page of the window's days (it holds at least 59)
      });

      // WHEN — the grain segment's Month.
      await page.getByTestId("account-report-grain-month").click();
      await expect(page).toHaveURL(/[?&]grain=month(&|$)/);
      await expect(page.getByTestId("account-report-grain-month").locator("input")).toBeChecked();

      await test.step(G21.then, async () => {
        const months = [0, 1, 2].map(monthStart); // newest first, yyyy-mm-01
        await expect(seriesRows(page)).toHaveCount(3);
        const ids = await seriesRows(page).evaluateAll((rows) => rows.map((row) => row.getAttribute("data-testid")));
        expect(ids).toEqual(months.map((m) => `account-report-series-row-${m}`));
        // Each row is labelled by its month …
        for (const m of months) {
          await expect.soft(seriesRow(page, m).locator(":scope > td").first()).toHaveText(m.slice(0, 7));
        }
        // … and holds that month's money: this month's capital, a quiet month between, the move of two months back.
        const [now, last, twoBack] = months as [string, string, string];
        await expect.soft(await cell(page, now, COLUMN.capital)).toHaveText(typeCell(MOVED_TODAY));
        await expect.soft(await cell(page, now, COLUMN.change)).toHaveText(signed(MOVED_TODAY));
        await expect.soft(await cell(page, now, COLUMN.close)).toHaveText(balance(OPENING + MOVED_BEFORE + MOVED_TODAY));
        await expect.soft(await cell(page, last, COLUMN.capital)).toHaveText(typeCell(0));
        await expect.soft(await cell(page, last, COLUMN.change)).toHaveText(signed(0));
        await expect.soft(await cell(page, last, COLUMN.close)).toHaveText(balance(OPENING + MOVED_BEFORE));
        await expect.soft(await cell(page, twoBack, COLUMN.capital)).toHaveText(typeCell(MOVED_BEFORE));
        await expect.soft(await cell(page, twoBack, COLUMN.change)).toHaveText(signed(MOVED_BEFORE));
        await expect.soft(await cell(page, twoBack, COLUMN.close)).toHaveText(balance(OPENING + MOVED_BEFORE));
        // The cards read the same window, whatever its grain.
        await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPENING));
        await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(MOVED_BEFORE + MOVED_TODAY));
        await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(OPENING + MOVED_BEFORE + MOVED_TODAY));
      });
    });
  }
});
