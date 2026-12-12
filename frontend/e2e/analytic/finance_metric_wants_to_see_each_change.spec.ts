import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";

// ── add analytic metric, the finance metrics — the e2e check behind docs/acceptances/analytic/finance_metric.md ─────────
//
// The doc's one `e2e` given, as its one role (the owner's decision e2e-tests-one-role): given 1 — selling:owner wants to
// see statistics (group: daily · add type: account changes · opening Rp 1.000.000 · Rp 300.000 out today), add analytic
// metric → net change −Rp 300.000 · closing balance Rp 700.000, on *Account changes* (metrics/financial_accounts).
// An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per given + when (named as the
// given, its case in parentheses VERBATIM) and one test.step("then: …") per then, stored verbatim (acceptance_mark.py
// matches the literal text). A step that is no then is named `regression: …`.
// finance_metric_wants_to_see_account_changes.spec.ts is the metrics' own regression spec (the RPCs, the account filter,
// the report on the same reads).
//
// Removed — who-may-read-what is proven by the Go tests, and every given typed lower by its cheaper test (all ✅):
// - given 1's selling:admin, selling:cs, warehouse:owner, warehouse:admin and warehouse:staff tests (given 1 is
//   selling:owner only).
// - 2 expense, 3 ads expense (integration) → backend/cmd/app_development/finance_metric_acceptance_test.go ›
//   TestFinanceMetricAcceptance_2_AnExpenseOnTheAccount, …_3_AnAdsExpenseOnTheAccount.
// - 4 reconcile short, 10 account opened, 11 transfer, 14 capital (unittest) and 5 withdrawal imported, 6 restock paid,
//   7 shipping raised, 8 payment moved, 9 restock cancelled (integration) →
//   backend/services/financial_account_service/financial_account_v1/finance_metric_acceptance_test.go ›
//   TestFinanceMetricAcceptance_4_ReconcileShortIsAnAdjustment, _5_AnImportedWithdrawal, _6_ARestockPaid,
//   _7_AShippingRaiseOnTheEditDay, _8_APaymentMovedToAnotherAccount, _9_ACancelGivesItBackOnTheCancelDay,
//   _10_AnAccountOpened, _11_ATransferNetsToZero, _14_CapitalAdded.
// - 12 payment accepted (selling), 13 payment accepted (warehouse) (integration) →
//   backend/cmd/app_development/finance_metric_acceptance_test.go ›
//   TestFinanceMetricAcceptance_12_TheTeamPaymentLeavesThePayingAccount, …_13_TheTeamPaymentEntersTheReceivingAccount.
//   Given 13's step `regression: the warehouse reads only its own account — none of the payer's` went with it: pinned by
//   finance_metric_wants_to_see_account_changes.spec.ts › "A warehouse reads its own accounts, and another team's reads
//   nothing" and TestFinanceMetricAcceptance_13_TheTeamPaymentEntersTheReceivingAccount.
// - 15 change types this month (frontend) → frontend/src/pages/analytic/stories/FinanceMetric.stories.tsx ›
//   OneRowPerChangeTypeWithItsAmount.
//
// Business rules (docs/business/analytic/rpc_provide_decision.md):
// - financial-accounts-serve-their-changes-and-their-types — Account changes: `opening_balance` / `closing_balance` are
//   POSITIONS, one money field per change type, `change` the net.
// - the-balance-series-is-a-running-sum — a day opens where the one before closed.
// - Money in is positive, money out negative (the acceptance file's header): Analytic writes a negative with the
//   typographic minus before Rp (−Rp 300.000) and a positive bare (Rp 1.000.000).
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team of its own with its owner; its bank
// opens 10 days ago with Rp 1.000.000 (outside the 7-day window, so the window opens on its balance) and is set
// operational; today an expense of Rp 300.000 (electricity) is paid from it. The expense is posted by a LISTENER, waited
// for in beforeAll through MetricData, so the owner reads the settled figure.
// Mapping (the doc's given 1 names no account): Selling 1 = the E2E team "E2E Finance Metric S1 <SUFFIX>"; the account
// the test opens = its BCA bank "E2E FM 1 <SUFFIX>" (the seed's Account 1 kind).
//
// THE WHEN, as the person does it: Analytic over the last 7 days, grouped daily, then Add Metric › Finance › Account
// changes, Done.

const DIGITS = Date.now().toString().slice(-6);
// This spec's own letter: usernames, names and account numbers carry it, so no other spec collides.
const SUFFIX = `${DIGITS}m`;
const PASSWORD = "e2e-finance-metric-pass-1";
const CHANGES = "metrics/financial_accounts";

const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "so" } as const;

// The given's case, VERBATIM (· is U+00B7, − is U+2212), and its thens.
const G1 = {
  case: "group: daily · add type: account changes · opening Rp 1.000.000 · Rp 300.000 out today",
  thenNet: "then: net change −Rp 300.000",
  thenClosing: "then: closing balance Rp 700.000",
};

const OPENING = 1_000_000;
const OUT = 300_000;

/** A Jakarta day `ago` days before today. */
const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// A figure as Analytic writes it: a negative carries the typographic minus before Rp.
const money = (n: number) => (n < 0 ? `−${rupiah(-n)}` : rupiah(n));
// proto3 JSON leaves a zero out — read it as 0; an int64 arrives as a string.
const num = (v: unknown) => Number(v ?? 0);

const USERNAME = `e2efm1${OWNER.key}${SUFFIX}`;

const ground = { team: "", account: "" };

/** Given 1's selling team and its owner. */
async function team(): Promise<string> {
  const id = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Finance Metric S1 ${SUFFIX}`,
        teamCode: `N1S${DIGITS}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: id,
    username: USERNAME,
    password: PASSWORD,
    name: `Finance Metric 1 ${OWNER.key} ${SUFFIX}`,
    role: OWNER.role,
  });

  return id;
}

/** The team's BCA bank — the name says the given; active, so it pays (any-active-account-pays). */
async function account(teamId: string, opening: number, openingOn: string) {
  const id = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E FM 1 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-FM-1-${SUFFIX}`,
        openingBalance: opening,
        openingOn,
      })
    ).account.id,
  );

  return id;
}

/** Account changes by account, as root — each asked account's figures over [from, to]. */
async function byAccount(teamId: string, ids: string[], from = day(6), to = today()) {
  const res = await asRoot("financial_account.v1.FinancialAccountAnalyticService/MetricData", {
    teamId,
    groupBy: "GROUP_TYPE_ACCOUNT",
    filters: [{ dateRangeFilter: { dateMin: from, dateMax: to } }],
    keys: { ids: { ids } },
    metricIds: [CHANGES],
  });

  return (res.metricDatas?.[0]?.changesById?.items ?? {}) as Record<string, Record<string, unknown>>;
}

/** One field of one account this week, as root — for the wait on the listener's posting. */
const figure = async (teamId: string, accountId: string, field: string) => num((await byAccount(teamId, [accountId]))[accountId]?.[field]);

async function seed() {
  // GIVEN 1 — a selling team, its bank opening at Rp 1.000.000 and Rp 300.000 out today.
  ground.team = await team();
  ground.account = await account(ground.team, OPENING, day(10));
  await asRoot("expense.v1.ExpenseService/ExpenseCreate", {
    teamId: ground.team,
    kind: "EXPENSE_KIND_OPERATIONAL",
    type: "EXPENSE_TYPE_ELECTRICITY",
    amount: OUT,
    occurredAt: today(),
    note: `E2E finance metric ${SUFFIX}`,
    financeAccountId: ground.account,
  });

  // The money the listener posts, waited for: the owner then reads the settled figure.
  await expect
    .poll(() => figure(ground.team, ground.account, "expense"), { timeout: 60_000, message: "given 1 S expense posted" })
    .toBe(-OUT);
}

/** THE WHEN — Analytic grouped and ranged by `query`, then Add Metric › Finance › Account changes, Done. */
async function when(page: Page, query: string) {
  await page.goto(`/analytic?${query}`);
  await expect(page.getByTestId("current-user")).toHaveText(USERNAME);
  await addMetric(page, "finance", CHANGES);
}

const cell = (page: Page, key: string, field: string) => page.getByTestId(`analytic-cell-${key}-${field}`);

test.describe.configure({ timeout: 120_000 });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await seed();
});

// ── 1 · opening Rp 1.000.000 · Rp 300.000 out today, by day ──────────────────────────────────────────────────────────

test.describe(`${OWNER.given} wants to see statistics (${G1.case})`, () => {
  test(`${OWNER.given} add analytic metric`, async ({ page }) => {
    const d = today();
    await signInAs(page, USERNAME, PASSWORD, ground.team);
    await when(page, "g=daily&r=7d");

    await test.step("regression: today opens on the Rp 1.000.000 the day before closed on", async () => {
      await expect.soft(cell(page, d, "opening_balance")).toHaveText(money(OPENING));
      await expect.soft(cell(page, day(1), "closing_balance")).toHaveText(money(OPENING));
    });
    await test.step(G1.thenNet, async () => {
      await expect.soft(cell(page, d, "change")).toHaveText(money(-OUT));
      // Under *Account changes* the net change reads only "Net" (the-analytic-table-heads-each-metric-over-its-fields, #417).
      await expect.soft(page.getByTestId(`analytic-head-metric-${slugOf(CHANGES)}`)).toHaveText("Account changes");
      await expect.soft(page.getByTestId("analytic-sort-change")).toHaveText("Net");
    });
    await test.step(G1.thenClosing, async () => {
      await expect.soft(cell(page, d, "closing_balance")).toHaveText(money(OPENING - OUT));
      // The whole window closes there too: nothing else moved the team's money this week.
      await expect.soft(page.getByTestId("analytic-headline-closing_balance-value")).toHaveText(money(OPENING - OUT));
    });
  });
});
