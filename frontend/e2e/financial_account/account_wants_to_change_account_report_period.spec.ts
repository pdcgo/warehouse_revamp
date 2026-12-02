import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { today } from "../shared/metric_ground";
import {
  COLUMN,
  SELLING,
  account,
  accountName,
  balance,
  capital,
  cell,
  day,
  openReport,
  seriesRow,
  seriesRows,
  sign,
  signed,
  team,
  typeCell,
} from "../shared/account_report_ground";

// selling:owner wants to compare periods — the e2e test of docs/acceptances/financial_account/report.md, section
// *periods*: test id 22, when *change report period* — the period picker's quick range *Last 3 months* on the Account
// Report (/financial-accounts/report, landed on as it opens).
//
// One role (docs/acceptances/guide.md *e2e-tests-one-role*): the test runs as selling:owner only. Removed, and where
// each is proven now (FA = backend/services/financial_account_service/financial_account_v1/report_acceptance_test.go,
// RS = frontend/src/pages/financial-account-report/stories/):
// - the other roles' tests of 22 — who may read: the MetricData policy, in Go (FA);
// - the period longer than a year: 23 (frontend) — RS Filters.stories.tsx › ARangeOverAYearShowsNoFigures; 24
//   (unittest) — FA TestReportAcceptance_24_LongerThanAYearRefused.
// The report as it opens is account_wants_to_open_account_report.spec.ts; both share account_report_ground.ts.
//
// Business rules:
// - the-quick-ranges-are-days-then-months-then-years — "Last 3 months" is counted on the CALENDAR: the day after the
//   same date three months back, to today (jakartaWindowOf), and it stays live (the address carries `range=3m`).
// - the-report-is-five-cards-and-one-table — the cards and the periods table read the same window.
//
// Seed names → this spec's data (the data keeps its own names): Selling 1 = a team of its own, its owner only ·
// Account 1 = "BCA 19S <SUFFIX>" (bank BCA, operational).
//
// GROUND (beforeAll, as root, through the API from the test runner): Account 1 opens 120 days ago with Rp 1.000.000
// (before any window here). Capital in of Rp 300.000 two calendar months ago (the same date, two months back — outside
// the last 1 month, inside the last 3), and Rp 100.000 today.
//   → as it opens (last 1 month): opening Rp 1.300.000, net change +Rp 100.000, closing Rp 1.400.000;
//   → last 3 months: opening Rp 1.000.000, net change +Rp 400.000, closing Rp 1.400.000, Account 1 +Rp 400.000.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const WANTS = "wants to compare periods";
// The case's text, verbatim from report.md with the tags removed — the marking script finds the test by it.
const G22 = {
  case: "Account 1 moved 2 months ago: +Rp 300.000 capital · Account 1 moved today: +Rp 100.000 capital · period changed to last 3 months",
  then: "then: the move of 2 months ago now in the cards and the rows",
};

const OWNER = SELLING[0]; // selling:owner — the one role this test runs as
const TAG = "19"; // the team's tag (the data keeps it; the family's tags are unique per SUFFIX)

// Test 22's figures.
const OPENING = 1_000_000;
const MOVED_BEFORE = 300_000; // two months ago
const MOVED_TODAY = 100_000;

/** The same date `n` calendar months back (clamped to that month's last day), as yyyy-mm-dd. */
function monthsBack(n: number): string {
  const [y, m, d] = today().split("-").map(Number) as [number, number, number];
  const first = new Date(Date.UTC(y, m - 1 - n, 1));
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();

  return new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay))).toISOString().slice(0, 10);
}

/** The window of the quick range "Last `n` months": the day after the same date n months back, to today — every day, newest first. */
function lastMonths(n: number): { from: string; to: string; days: string[] } {
  const to = today();
  const from = new Date(Date.parse(`${monthsBack(n)}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  const days: string[] = [];
  for (let t = Date.parse(`${to}T00:00:00Z`); t >= Date.parse(`${from}T00:00:00Z`); t -= 86_400_000) {
    days.push(new Date(t).toISOString().slice(0, 10));
  }

  return { from, to, days };
}

const MOVED_ON = monthsBack(2);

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

/** A net change's share of the opening balance, as the card writes it (+40%). */
const shareOf = (change: number, open: number) =>
  new Intl.NumberFormat("en", { style: "percent", maximumFractionDigits: 1, signDisplay: "exceptZero" }).format(change / open);

const ground = { team: "", bca: "" };

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  // TEST 22 — Account 1 moved two months ago and today.
  const t = await team(TAG, "S", [OWNER]);
  const bca = await account(t, `${TAG}S`, "bca", OPENING, day(120));
  await capital(t, bca, "IN", MOVED_BEFORE, MOVED_ON);
  await capital(t, bca, "IN", MOVED_TODAY, today());
  ground.team = t;
  ground.bca = bca;
});

// ── 22 · the last 3 months bring the move of 2 months ago in ─────────────────────────────────────────────────────────

test.describe(`selling:owner ${WANTS} (${G22.case})`, () => {
  test(`selling:owner change report period (${G22.case})`, async ({ page }) => {
    const g = ground;
    const before = OPENING + MOVED_BEFORE;
    const close = OPENING + MOVED_BEFORE + MOVED_TODAY;
    await sign(page, TAG, OWNER, g.team);
    await openReport(page, TAG, OWNER);

    await test.step("regression: as it opens, the last 1 month leaves the move of 2 months ago out", async () => {
      await expect(page.getByTestId("account-report-range")).toContainText("Last 1 month");
      await expect(page.getByTestId("account-report-open-value")).toHaveText(balance(before));
      await expect(page.getByTestId("account-report-change-value")).toHaveText(signed(MOVED_TODAY));
      await expect(page.getByTestId("account-report-close-value")).toHaveText(balance(close));
      await expect(page.getByTestId("account-report-by-account-value")).toHaveText(signed(MOVED_TODAY));
      await expect(seriesRow(page, MOVED_ON)).toHaveCount(0);
    });

    // WHEN — the period picker's quick range "Last 3 months".
    await page.getByTestId("account-report-range").click();
    await expect(page.getByTestId("account-report-range-panel")).toBeVisible();
    await page.getByTestId("account-report-range-quick-3m").click();
    await expect(page).toHaveURL(/[?&]range=3m(&|$)/);
    await expect(page.getByTestId("account-report-range")).toContainText("Last 3 months");

    await test.step(G22.then, async () => {
      const { from, to, days } = lastMonths(3);
      // The cards: the window now opens before the move, so it is part of the net change.
      await expect.soft(page.getByTestId("account-report-open-value")).toHaveText(balance(OPENING));
      await expect.soft(page.getByTestId("account-report-open")).toContainText(`At the start of ${await cardDay(page, from)}`);
      await expect.soft(page.getByTestId("account-report-change-value")).toHaveText(signed(MOVED_BEFORE + MOVED_TODAY));
      await expect
        .soft(page.getByTestId("account-report-change"))
        .toContainText(`${shareOf(MOVED_BEFORE + MOVED_TODAY, OPENING)} of the opening balance`);
      await expect.soft(page.getByTestId("account-report-close-value")).toHaveText(balance(close));
      await expect.soft(page.getByTestId("account-report-close")).toContainText(`At the end of ${await cardDay(page, to)}`);
      await expect.soft(page.getByTestId("account-report-by-account")).toContainText(accountName("bca", `${TAG}S`));
      await expect.soft(page.getByTestId("account-report-by-account-value")).toHaveText(signed(MOVED_BEFORE + MOVED_TODAY));
      await expect.soft(page.getByTestId("account-report-by-account-note")).toHaveText("Of 1 account");
      await expect.soft(page.getByTestId("account-report-by-provider")).toContainText("BCA");
      await expect.soft(page.getByTestId("account-report-by-provider-value")).toHaveText(signed(MOVED_BEFORE + MOVED_TODAY));
      await expect.soft(page.getByTestId("account-report-by-provider-note")).toHaveText("Of 1 provider");

      // The rows: every day of the three months, newest first, 50 a page — today's move on page 1 …
      await page.getByTestId("account-report-pager-size").click();
      await page.getByRole("option", { name: "50", exact: true }).click();
      await expect(seriesRows(page)).toHaveCount(Math.min(50, days.length));
      await expect.soft(seriesRows(page).first()).toHaveAttribute("data-testid", `account-report-series-row-${to}`);
      await expect.soft(await cell(page, to, COLUMN.capital)).toHaveText(typeCell(MOVED_TODAY));
      await expect.soft(await cell(page, to, COLUMN.close)).toHaveText(balance(close));

      // … and the move of 2 months ago on its own day, on the page that holds it.
      const at = days.indexOf(MOVED_ON);
      expect(at, `${MOVED_ON} in the window ${from} … ${to}`).toBeGreaterThan(0);
      for (let p = 2; p <= Math.floor(at / 50) + 1; p++) {
        await page.getByTestId("account-report-pager-next").click();
        await expect(page.getByTestId(`account-report-pager-page-${p}`)).toHaveAttribute("aria-current", "page");
        await expect(seriesRows(page).first()).toHaveAttribute("data-testid", `account-report-series-row-${days[(p - 1) * 50]}`);
      }
      await expect(seriesRow(page, MOVED_ON)).toBeVisible();
      await expect.soft(await cell(page, MOVED_ON, COLUMN.capital)).toHaveText(typeCell(MOVED_BEFORE));
      await expect.soft(await cell(page, MOVED_ON, COLUMN.change)).toHaveText(signed(MOVED_BEFORE));
      await expect.soft(await cell(page, MOVED_ON, COLUMN.close)).toHaveText(balance(before));
      // The window's last page ends on its first day, which closes on the opening balance — the move came after it.
      const last = Math.ceil(days.length / 50);
      for (let p = Math.floor(at / 50) + 2; p <= last; p++) {
        await page.getByTestId("account-report-pager-next").click();
        await expect(page.getByTestId(`account-report-pager-page-${p}`)).toHaveAttribute("aria-current", "page");
      }
      await expect(seriesRows(page)).toHaveCount(days.length - (last - 1) * 50);
      await expect.soft(seriesRows(page).last()).toHaveAttribute("data-testid", `account-report-series-row-${from}`);
      await expect.soft(await cell(page, from, COLUMN.close)).toHaveText(balance(OPENING));
    });
  });
});
