import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { addMetric, asRoot, rupiah, signInAs, slugOf, today } from "../shared/metric_ground";

// ── add analytic metric, the expense kinds — the e2e check behind docs/acceptances/analytic/expense_metric.md given 1 ──
//
// add analytic metric's e2e check for *Expenses* (metrics/expenses: one column per typed kind and their total) on
// Analytic › Expense, run as ONE role — selling:owner (the owner's decision e2e-tests-one-role: who may read what is
// proven by the Go tests). An acceptance has no test file of its own (docs/acceptances/guide.md): one test.describe per
// given + when (named as the given, its case in parentheses VERBATIM) and one test.step("then: …") per then, stored
// verbatim (acceptance_mark.py matches the literal text).
//
// Given 1 (e2e), as selling:owner → total Rp 8.500.000. Given 2 (frontend, the same case → each kind in its own
// column) is checked as a step of the same test.
// Selling 1 = the E2E "Expense Kinds 1" team; its ads are spent on its shop "E2E Expense Kinds Shop 1A".
//
// Removed — each proven by a cheaper test (all ✅):
// - given 1's selling:admin and selling:cs tests (role reach is the Go tests').
// - given 3, ads for 2 shops → backend/services/expense_service/expense_v1/expense_metric_acceptance_test.go ›
//   TestExpenseMetricAcceptance_3_EachShopsAdsExpense (+ …_GoOnly2_AdsByShopRanksBothShops).
// - given 4, an expense of 31 Oct reduced on 5 Nov → …_4_CorrectionCountedOnTheDayItIsMade (and the e2e
//   expense_metric_selling_wants_to_see_a_correction_on_its_day.spec.ts).
// - given 5, stock written off today → …_5_StockLossNotCounted. Its step `regression: the write-off is a real
//   STOCK_LOSS expense of W4's, and W4's Expenses do not count it` is pinned by backend/cmd/app_development/
//   expense_poster_test.go › TestExpensePoster_FilesAStockWriteOffUnderItsOwnKind and expense_v1/metric_data_test.go ›
//   TestMetricData_AStockLossIsNeverCounted.
// - given 6, the warehouse fee (2 orders · 1 cancelled; selling:all · warehouse:all) →
//   backend/services/selling_service/selling_v1/expense_metric_acceptance_test.go ›
//   TestExpenseMetricAcceptance_6_OneFeeTransactionWithItsAmount (+ order_analytic_warehouse_fee_test.go ›
//   TestWarehouseFeeMetric_TheWarehouseSeesTheAmountAFourthTeamNothing, TestWarehouseFeeFold_ACancelTakesItBackOnItsOwnDay).
//
// Business rules (docs/business/analytic/rpc_provide_decision.md):
// - expense-has-ads-and-expenses — Expenses (`ads` · `payroll` · `operational` · `other`, each group's spending, and
//   `total`, *Total expenses*), under Expense beside Ads expense and Warehouse fee.
// - expense-figures-are-read-from-its-own-records — written in the expense's own transaction: no fold to wait for.
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team (Selling 1) with its owner, one
// operational account (opened 6 days ago) and a Shopee shop; today: Ads (marketplace ads on the shop) Rp 2.000.000 ·
// Payroll (basic salary) Rp 5.000.000 · Operational (electricity) Rp 1.000.000 · Other (other money out) Rp 500.000.
// Nothing is written after the seed.
//
// THE WHEN, as the person does it: Analytic over the last 7 days, daily, then Add Metric › Expense › Expenses, Done.
// The thens read today's row.

const DIGITS = Date.now().toString().slice(-6);
// This spec's own letter: usernames, names and account numbers carry it, so no other spec collides.
const SUFFIX = `${DIGITS}k`;
const PASSWORD = "e2e-expense-kinds-pass-1";
const EXPENSES = "metrics/expenses";

const OWNER = { given: "selling:owner", role: "ROLE_SELLING_OWNER", key: "sown" } as const;

// The given's case, VERBATIM (· is U+00B7), and its thens (thenColumns is given 2's, the frontend then on the same case).
const G1 = {
  case: "group: daily · add type: expenses · ads Rp 2.000.000 · payroll Rp 5.000.000 · operational Rp 1.000.000 · other Rp 500.000 today",
  thenColumns: "then: each kind in its own column",
  thenTotal: "then: total Rp 8.500.000",
};

// Given 1's four typed kinds: the group's field, its column's words, the type recorded and the amount.
const KINDS = [
  { field: "ads", label: "Ads", type: "EXPENSE_TYPE_ADS_MARKETPLACE", amount: 2_000_000 },
  { field: "payroll", label: "Payroll", type: "EXPENSE_TYPE_BASIC_SALARY", amount: 5_000_000 },
  { field: "operational", label: "Operational", type: "EXPENSE_TYPE_ELECTRICITY", amount: 1_000_000 },
  { field: "other", label: "Other", type: "EXPENSE_TYPE_OTHER_OUT", amount: 500_000 },
] as const;
const G1_TOTAL = 8_500_000;

/** A Jakarta day `ago` days before today. */
const day = (ago: number) =>
  new Date(Date.now() - ago * 86_400_000).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
// A figure as Analytic writes it: a negative carries the typographic minus before Rp.
const money = (n: number) => (n < 0 ? `−${rupiah(-n)}` : rupiah(n));

const username = (key: string) => `e2exk1${key}${SUFFIX}`;

const ground = {
  team: "", // Selling 1
  account: "",
  shop: "", // the shop its ads are spent on
};

async function expense(kind: string, type: string, amount: number, occurredAt: string, shopId?: string) {
  await asRoot("expense.v1.ExpenseService/ExpenseCreate", {
    teamId: ground.team,
    kind: `EXPENSE_KIND_${kind.toUpperCase()}`,
    type,
    amount,
    occurredAt,
    ...(shopId ? { shopId } : {}),
    note: `E2E expense kinds ${SUFFIX}`,
    financeAccountId: ground.account,
  });
}

async function seed() {
  // Selling 1 — its owner, one operational account opened 6 days ago, a Shopee shop (root on it).
  ground.team = String(
    (
      await asRoot("team.v1.TeamService/TeamCreate", {
        name: `E2E Expense Kinds 1 ${SUFFIX}`,
        teamCode: `XK1S${DIGITS}`,
        type: "TEAM_TYPE_SELLING",
        ownerUserId: ROOT_USER_ID,
      })
    ).team.id,
  );
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: username(OWNER.key),
    password: PASSWORD,
    name: `Expense Kinds 1 ${OWNER.key} ${SUFFIX}`,
    role: OWNER.role,
  });
  ground.account = String(
    (
      await asRoot("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
        teamId: ground.team,
        type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
        provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
        name: `E2E XK 1 ${SUFFIX}`,
        holderName: "E2E",
        accountNumber: `E2E-XK-1-${SUFFIX}`,
        openingBalance: 50_000_000,
        openingOn: day(6),
      })
    ).account.id,
  );
  ground.shop = String(
    (
      await asRoot("selling.v1.ShopService/ShopCreate", {
        teamId: ground.team,
        name: `E2E Expense Kinds Shop 1A ${SUFFIX}`,
        shopCode: `XK1A${DIGITS}`,
        marketplace: "MARKETPLACE_SHOPEE",
      })
    ).shop.id,
  );
  await asRoot("selling.v1.ShopService/ShopUserAdd", { teamId: ground.team, shopId: ground.shop, userId: ROOT_USER_ID });

  // GIVEN 1 — four typed kinds today.
  for (const k of KINDS) {
    await expense(k.field, k.type, k.amount, today(), k.field === "ads" ? ground.shop : undefined);
  }
}

/** Signed in as the owner on Selling 1's Analytic, daily over the last 7 days, then THE WHEN: Add Metric › Expense › Expenses. */
async function when(page: Page) {
  await signInAs(page, username(OWNER.key), PASSWORD, ground.team);
  await page.goto("/analytic?g=daily&r=7d");
  await expect(page.getByTestId("current-user")).toHaveText(username(OWNER.key));
  await addMetric(page, "expense", EXPENSES);
}

test.describe.configure({ timeout: 90_000 });

test.beforeAll(async () => {
  test.setTimeout(300_000);
  await seed();
});

test.describe(`${OWNER.given} wants to see statistics (${G1.case})`, () => {
  test(`${OWNER.given} add analytic metric`, async ({ page }) => {
    const d = today();
    await when(page);

    await test.step(G1.thenColumns, async () => {
      // Each typed kind is its own column, headed by its words, and today's cell reads that kind's amount alone — every
      // column under the one *Expenses* heading (the-analytic-table-heads-each-metric-over-its-fields, #417).
      await expect.soft(page.getByTestId(`analytic-head-metric-${slugOf(EXPENSES)}`)).toHaveText("Expenses");
      for (const k of KINDS) {
        await expect.soft(page.getByTestId(`analytic-sort-${k.field}`)).toHaveText(k.label);
        await expect.soft(page.getByTestId(`analytic-cell-${d}-${k.field}`)).toHaveText(money(k.amount));
      }
    });

    await test.step(G1.thenTotal, async () => {
      await expect.soft(page.getByTestId(`analytic-cell-${d}-total`)).toHaveText(money(G1_TOTAL));
      // Under *Expenses* the total reads only "Total" (#417).
      await expect.soft(page.getByTestId("analytic-sort-total")).toHaveText("Total");
      // Nothing else in the window: the headline is today's total.
      await expect.soft(page.getByTestId("analytic-headline-total-value")).toHaveText(money(G1_TOTAL));
    });
  });
});
