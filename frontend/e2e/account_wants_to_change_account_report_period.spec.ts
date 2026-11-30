import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { today } from "./metric_ground";
import {
  COLUMN,
  SELLING,
  WAREHOUSE,
  type Role,
  type Side,
  account,
  accountName,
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

// ── change report period — the checks behind docs/acceptances/financial_account/report.md § periods (givens 19–20) ───
//
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as
// the given, its case in parentheses VERBATIM), per role a test — selling:all = owner, admin, cs; warehouse:all = owner,
// admin, staff — and one test.step("then: …") per then, stored verbatim (acceptance_mark.py matches the literal text).
// A step that is no then is named `regression: …`. The report as it opens is account_wants_to_open_account_report.spec.ts;
// both share account_report_ground.ts (its SUFFIX, its team / account / capital seeds, its readers).
//
// Business rules:
// - the-quick-ranges-are-days-then-months-then-years — "Last 3 months" is counted on the CALENDAR: the day after the
//   same date three months back, to today (jakartaWindowOf), and it stays live (the address carries `range=3m`).
// - a-metric-reads-at-most-a-year — the Finance metrics refuse a window longer than 366 days, so the report does not
//   send it; the line under the filters says so, and (backlog #130, listQueryWhile) nothing of the last window is kept.
// - the-report-is-five-cards-and-one-table — the cards and the periods table read the same window.
//
// GROUND (beforeAll, as root, through the API from the test runner): per given and side a team of its own, the side's
// three roles in it, one bank account BCA (operational).
//   19  BCA opens 120 days ago with Rp 1.000.000 (before any window here). Capital in of Rp 300.000 two calendar months
//       ago (the same date, two months back — outside the last 1 month, inside the last 3), and Rp 100.000 today.
//       → as it opens (last 1 month): opening Rp 1.300.000, net change +Rp 100.000, closing Rp 1.400.000;
//       → last 3 months: opening Rp 1.000.000, net change +Rp 400.000, closing Rp 1.400.000, BCA +Rp 400.000.
//   20  BCA opens 40 days ago with Rp 1.000.000; capital in of Rp 200.000 today — a loaded report the longer window
//       must not keep on screen.
//
// THE WHEN, as the person does it: on the Account Report (/financial-accounts/report), the period picker
// (`account-report-range`) — given 19 its quick range *Last 3 months*, given 20 a From–To of 401 days on the calendar.

// The report's days are Jakarta days, and so are its labels; the e2e PC's browser runs on UTC.
test.use({ timezoneId: "Asia/Jakarta" });

const WANTS = "wants to compare periods";
const G19 = {
  case: "active bank BCA · moved 2 months ago and today · period changed to last 3 months",
  then: "then: the move of 2 months ago now in the cards and the rows",
};
const G20 = { case: "period longer than a year", then: "then: report not loaded, message says a year at most" };

const ROLES: readonly Role[] = [...SELLING, ...WAREHOUSE];
const SIDES: Side[] = ["S", "W"];

// Given 19's figures.
const OPENING = 1_000_000;
const MOVED_BEFORE = 300_000; // two months ago
const MOVED_TODAY = 100_000;
// Given 20's.
const G20_TODAY = 200_000;
// A 401-day window — today and the 400 days before it.
const LONG_DAYS = 401;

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

interface One {
  team: string;
  bca: string;
}
const ground = { g19: {} as Record<Side, One>, g20: {} as Record<Side, One> };

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);

  for (const side of SIDES) {
    // GIVEN 19 — BCA moved two months ago and today.
    const t19 = await team("19", side);
    const bca19 = await account(t19, `19${side}`, "bca", OPENING, day(120));
    await capital(t19, bca19, "IN", MOVED_BEFORE, MOVED_ON);
    await capital(t19, bca19, "IN", MOVED_TODAY, today());
    ground.g19[side] = { team: t19, bca: bca19 };

    // GIVEN 20 — a loaded report first.
    const t20 = await team("20", side);
    const bca20 = await account(t20, `20${side}`, "bca", OPENING, day(40));
    await capital(t20, bca20, "IN", G20_TODAY, today());
    ground.g20[side] = { team: t20, bca: bca20 };
  }
});

// ── 19 · the last 3 months bring the move of 2 months ago in ─────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all ${WANTS} (${G19.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} change report period`, async ({ page }) => {
      const side = sideOf(r);
      const g = ground.g19[side];
      const before = OPENING + MOVED_BEFORE;
      const close = OPENING + MOVED_BEFORE + MOVED_TODAY;
      await sign(page, "19", r, g.team);
      await openReport(page, "19", r);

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

      await test.step(G19.then, async () => {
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
        await expect.soft(page.getByTestId("account-report-by-account")).toContainText(accountName("bca", `19${side}`));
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
  }
});

// ── 20 · a window longer than a year is not read ─────────────────────────────────────────────────────────────────────

test.describe(`selling:all · warehouse:all ${WANTS} (${G20.case})`, () => {
  for (const r of ROLES) {
    test(`${r.given} change report period`, async ({ page }) => {
      const side = sideOf(r);
      const g = ground.g20[side];
      await sign(page, "20", r, g.team);
      await openReport(page, "20", r);
      // A loaded report on screen first — the one a longer window must not keep showing.
      await expect(page.getByTestId("account-report-close-value")).toHaveText(balance(OPENING + G20_TODAY));
      await expect(seriesRow(page, today())).toBeVisible();
      await expect(page.getByTestId("account-report-range-invalid")).toHaveCount(0);

      // Every report read sent from here on.
      const reads: string[] = [];
      page.on("request", (req) => {
        if (req.url().includes("FinancialAccountAnalyticService/")) reads.push(req.url());
      });

      // WHEN — today and the 400 days before it, picked on the calendar.
      const to = today();
      const from = day(LONG_DAYS - 1);
      await pickRange(page, from, to);
      await expect(page).toHaveURL(new RegExp(`[?&]range=${from}\\.\\.${to}(&|$)`));

      await test.step(G20.then, async () => {
        await expect(page.getByTestId("account-report-range-invalid")).toHaveText(
          `That range covers ${LONG_DAYS} days. A report reads at most 366 — pick a year at most.`,
        );
        await page.waitForLoadState("networkidle");
        // Not loaded: nothing is asked of the server for that window …
        expect(reads).toEqual([]);
        // … and no figure of the last window stays on screen. (Soft, so a run names every part still drawn.)
        for (const card of ["open", "change", "close", "by-account", "by-provider"]) {
          await expect.soft(page.getByTestId(`account-report-${card}-value`)).toHaveText("—", { timeout: 3_000 });
        }
        await expect.soft(seriesRow(page, today())).toHaveCount(0, { timeout: 3_000 });
        await expect.soft(page.getByTestId("account-report-series")).toHaveCount(0, { timeout: 3_000 });
        // The message is the screen's own, not a refusal from the server.
        await expect(page.getByTestId("account-report-error")).toHaveCount(0);
      });
    });
  }
});
