import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";
import { ROOT_USER_ID } from "../global-setup";
import { asRoot, call, login, rupiah, signInAs, today } from "../shared/metric_ground";
import { SUFFIX } from "../shared/restock_helpers";
import { expenseCardValue, inExpenseDetails } from "../shared/expense_strip";

// ── record expense, the five types for a warehouse's costs — a SELLING team's side (backlog #175) ─────────────────────
//
// Regression coverage of what backlog #175 built; no acceptance row names the five yet, so every check is a step named
// `regression: …` (docs/acceptances/guide.md). The warehouse team's own Biaya (its cards and filter without Iklan / Modal)
// is another spec's.
//
// Business rule (docs/business/financial_account/context_decision.md):
// - five-types-for-a-warehouses-costs — five types join the ONE shared list, for every team (a selling team's picker
//   has them too): under Operasional *Sewa tempat* (RENT 19), *Bahan packing* (PACKING_MATERIAL 20), *Transport ·
//   bensin · parkir* (TRANSPORT 21), *Perbaikan · perawatan* (REPAIRS 22); under Gaji *Upah harian · lembur*
//   (DAILY_WAGES 23) — money out, no shop, not capital, posted to the account as `expense`. *Listrik* reads *Listrik ·
//   air* (en *Electricity · water*). The picker places them among the older types, which keep their order — Gaji: Gaji
//   pokok, Upah harian · lembur, Bonus, Iuran; Operasional: Sewa tempat, Listrik · air, Internet, Dapur, Alat,
//   Perlengkapan, Bahan packing, Transport, Perbaikan, Biaya bank, Selisih. Everything that lists the types takes them
//   from that one table: Biaya's cards (each group's types behind its card's Rincian › since #460,
//   the-expenses-list-takes-the-list-shape), the rows' *Grup › Jenis*, and Analytic's Expenses — five fields appended
//   (ExpensesMetric 27–31: rent, packing_material, transport, repairs, daily_wages), shown under their groups in Biaya's
//   order, so it offers 28 figures (23 before).
// The UI under test is English: the labels are en.json's expenses.types.type.*; the test ids are the type's key
// (`expense-type-select-<key>`, `expenses-total-type-<key>`) and its Analytic field in snake case
// (`analytic-cell-<day>-<field>`, `analytic-sort-<field>`).
//
// GROUND (beforeAll, as root, through the API from the test runner): a selling team of its own (root its owner), its
// owner user, one operational account opened today at Rp 10.000.000 — so every figure read is exactly this spec's.
// THE WHEN, as the owner does it: Biaya › Record, the picker read, Daily wages · overtime recorded through the dialog;
// the other four (Rent, Packing material, Transport, Repairs) recorded by ExpenseCreate under the OWNER's own token, each
// its own amount, today. Then Biaya's cards and their Rincian, the account, and Analytic › Expenses by day are read.

test.use({ timezoneId: "Asia/Jakarta" }); // the runner's browser is UTC; Biaya's period and the dialog's day are Jakarta's
test.describe.configure({ timeout: 180_000 });

const PASSWORD = "e2e-warehouse-costs-pass-1";
const OPENING = 10_000_000;
// A username is lowercase letters and digits only.
const USERNAME = `e2ety5own${SUFFIX}`;
const ACCOUNT_NAME = `E2E TY5 BCA ${SUFFIX}`;
const CREATE = "expense.v1.ExpenseService/ExpenseCreate";
const ANALYTIC = "/analytic?g=daily&m=metrics/expenses&r=7d";

// ExpenseKind's numbers — the picker's group ids (`expense-type-select-group-<n>`). A card's key is the group's WORD
// since #460 (`expenses-card-<kind>` — the `kind` of each type below).
const KIND = { payroll: 2, operational: 3 } as const;

// The picker's groups, in the order #175 set (en.json's words, the type's key).
const PAYROLL_PICKER = [
  ["basicSalary", "Basic salary"],
  ["dailyWages", "Daily wages · overtime"],
  ["bonus", "Bonus"],
  ["contributions", "Contributions (BPJS)"],
] as const;
const OPERATIONAL_PICKER = [
  ["rent", "Rent"],
  ["electricity", "Electricity · water"],
  ["internet", "Internet · data package"],
  ["kitchen", "Kitchen · team meals"],
  ["tools", "Tools"],
  ["equipment", "Equipment"],
  ["packingMaterial", "Packing material"],
  ["transport", "Transport · fuel · parking"],
  ["repairs", "Repairs · maintenance"],
  ["bankFee", "Bank fee"],
  ["discrepancy", "Discrepancy · unrecorded transaction"],
] as const;

// The five, each its own amount. Daily wages goes through the dialog; the four through the API.
const WAGES = {
  key: "dailyWages",
  field: "daily_wages",
  type: "EXPENSE_TYPE_DAILY_WAGES",
  kind: "payroll",
  label: "Daily wages · overtime",
  amount: 600_000,
} as const;
const FOUR = [
  { key: "rent", field: "rent", type: "EXPENSE_TYPE_RENT", kind: "operational", label: "Rent", amount: 3_000_000 },
  {
    key: "packingMaterial",
    field: "packing_material",
    type: "EXPENSE_TYPE_PACKING_MATERIAL",
    kind: "operational",
    label: "Packing material",
    amount: 450_000,
  },
  {
    key: "transport",
    field: "transport",
    type: "EXPENSE_TYPE_TRANSPORT",
    kind: "operational",
    label: "Transport · fuel · parking",
    amount: 125_000,
  },
  {
    key: "repairs",
    field: "repairs",
    type: "EXPENSE_TYPE_REPAIRS",
    kind: "operational",
    label: "Repairs · maintenance",
    amount: 780_000,
  },
] as const;
const FIVE = [WAGES, ...FOUR];
const OPERATIONAL_SUM = FOUR.reduce((s, f) => s + f.amount, 0); // Rp 4.355.000
const SUM = WAGES.amount + OPERATIONAL_SUM; // Rp 4.955.000

// Analytic › Expenses' figures as the screen shows them: the four groups and the total, then one per type in Biaya's
// order (catalogue.ts expensesShownFields — the three #99 summaries are not offered): 28.
const EXPENSES_FIELDS = [
  "ads",
  "payroll",
  "operational",
  "other",
  "total",
  "ads_marketplace",
  "content_endorse",
  "basic_salary",
  "daily_wages",
  "bonus",
  "contributions",
  "rent",
  "electricity",
  "internet",
  "kitchen",
  "tools",
  "equipment",
  "packing_material",
  "transport",
  "repairs",
  "bank_fee",
  "discrepancy",
  "outside_debt_paid",
  "outside_receivable_received",
  "prive",
  "capital_deposit",
  "other_out",
  "other_in",
];

const ground = { team: "", account: "" };

test.beforeAll(async () => {
  test.setTimeout(120_000);
  ground.team = (
    await asRoot<{ team: { id: string } }>("team.v1.TeamService/TeamCreate", {
      type: "TEAM_TYPE_SELLING",
      name: `E2E Types5 Seller ${SUFFIX}`,
      teamCode: `TY${SUFFIX}`,
      ownerUserId: ROOT_USER_ID,
    })
  ).team.id;
  await asRoot("user.v1.UserService/CreateUser", {
    teamId: ground.team,
    username: USERNAME,
    password: PASSWORD,
    name: `Types5 Owner ${SUFFIX}`,
    role: "ROLE_SELLING_OWNER",
  });
  // ⚠ Before the Biaya page opens: Paid from reads the operational accounts once. One account, so it picks itself.
  ground.account = (
    await asRoot<{ account: { id: string } }>("financial_account.v1.FinancialAccountService/FinancialAccountCreate", {
      teamId: ground.team,
      type: "FINANCIAL_ACCOUNT_TYPE_BANK_ACCOUNT",
      provider: "FINANCIAL_ACCOUNT_PROVIDER_BCA",
      name: ACCOUNT_NAME,
      holderName: "E2E",
      accountNumber: `E2E-TY5-${SUFFIX}`,
      openingBalance: OPENING,
      openingOn: today(),
    })
  ).account.id;
});

// The owner, signed in with its own token, on its team's Biaya — nothing recorded yet.
async function openBiaya(page: Page) {
  await signInAs(page, USERNAME, PASSWORD, ground.team);
  await page.goto("/expenses");
  await expect(page.getByTestId("current-user")).toHaveText(USERNAME);
  await expect(page.getByTestId("expenses-table")).toBeVisible();
}

/** The test ids under `group`'s element that start with `prefix`, in the page's order. */
async function idsIn(page: Page, group: string, prefix: string): Promise<string[]> {
  return page
    .getByTestId(group)
    .locator(`[data-testid^="${prefix}"]`)
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? ""));
}

test.describe("selling:owner wants to record a warehouse's costs (rent, packing material, transport, repairs, daily wages)", () => {
  test("selling:owner record expense — the type picker", async ({ page }) => {
    await openBiaya(page);
    await page.getByTestId("open-record-cost").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.getByTestId("expense-type-select").click();

    await test.step(
      "regression: the picker lists Payroll as Basic salary, Daily wages · overtime, Bonus, Contributions",
      async () => {
        const group = `expense-type-select-group-${KIND.payroll}`;
        await expect(page.getByTestId(group)).toBeVisible();
        await expect(page.getByTestId(group).locator('[data-testid^="expense-type-select-"]')).toHaveCount(PAYROLL_PICKER.length);
        expect.soft(await idsIn(page, group, "expense-type-select-")).toEqual(PAYROLL_PICKER.map(([k]) => `expense-type-select-${k}`));
        for (const [key, label] of PAYROLL_PICKER) {
          await expect.soft(page.getByTestId(group).getByTestId(`expense-type-select-${key}`)).toHaveText(label);
        }
      },
    );

    await test.step(
      "regression: the picker lists Operational as Rent, Electricity · water, Internet, Kitchen, Tools, Equipment, Packing material, Transport, Repairs, Bank fee, Discrepancy",
      async () => {
        const group = `expense-type-select-group-${KIND.operational}`;
        await expect(page.getByTestId(group)).toBeVisible();
        await expect(page.getByTestId(group).locator('[data-testid^="expense-type-select-"]')).toHaveCount(
          OPERATIONAL_PICKER.length,
        );
        expect
          .soft(await idsIn(page, group, "expense-type-select-"))
          .toEqual(OPERATIONAL_PICKER.map(([k]) => `expense-type-select-${k}`));
        for (const [key, label] of OPERATIONAL_PICKER) {
          await expect.soft(page.getByTestId(group).getByTestId(`expense-type-select-${key}`)).toHaveText(label);
        }
      },
    );

    await test.step("regression: the five are plain money out — no Masuk or Modal mark in the picker", async () => {
      for (const f of FIVE) {
        const option = page.getByTestId(`expense-type-select-${f.key}`);
        await expect.soft(option).toHaveText(f.label); // the label alone: no mark's words beside it
      }
      await page.getByTestId(`expense-type-select-${WAGES.key}`).click();
      await expect.soft(page.getByTestId("expense-type-select")).toHaveText(`Payroll › ${WAGES.label}`);
      await expect.soft(page.getByTestId("expense-direction")).toHaveAttribute("data-direction", "out");
      await expect.soft(page.getByTestId("expense-capital-line")).toHaveCount(0);
    });
  });

  test("selling:owner record expense — the five, on Biaya, the account and Analytic", async ({ page }) => {
    await openBiaya(page);
    await expect(page.getByTestId("expenses-empty")).toBeVisible();
    await expect(expenseCardValue(page, "total")).toHaveText("Rp 0");

    // WHEN — Daily wages · overtime, through the dialog.
    await page.getByTestId("open-record-cost").click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.getByTestId("expense-type-select").click();
    await page.getByTestId(`expense-type-select-${WAGES.key}`).click();
    await expect(page.getByTestId("expense-type-select")).toHaveText(`Payroll › ${WAGES.label}`);
    await page.getByTestId("expense-amount").fill(String(WAGES.amount));
    await page.getByTestId("expense-note").fill(`E2E TY5 daily wages ${SUFFIX}`);
    // The team's one operational account, picked by itself.
    // a-picker-option-leads-with-its-kind: the account picker is a search field now — the pick is its value
    await expect(page.getByTestId("expense-paid-from")).toHaveValue(ACCOUNT_NAME);
    await expect(page.getByTestId("submit-cost")).toBeEnabled();
    const [answer] = await Promise.all([
      page.waitForResponse((res) => res.url().endsWith(`/warehouse.${CREATE}`)),
      page.getByTestId("submit-cost").click(),
    ]);
    expect(answer.status(), "ExpenseCreate").toBe(200);
    const recorded = ((await answer.json()) as { expense: { id: string; type?: string; kind?: string } }).expense;
    await expect(dialog).toBeHidden();
    const ids: Record<string, string> = { [WAGES.key]: recorded.id };

    await test.step("regression: Daily wages · overtime is recorded as DAILY_WAGES under Payroll, and Payroll reads it", async () => {
      expect.soft(recorded.type).toBe(WAGES.type);
      expect.soft(recorded.kind).toBe("EXPENSE_KIND_PAYROLL");
      await expect.soft(page.getByTestId(`expense-type-${recorded.id}`)).toHaveText(`Payroll › ${WAGES.label}`);
      await expect.soft(expenseCardValue(page, WAGES.kind)).toHaveText(rupiah(WAGES.amount));
      await expect.soft(expenseCardValue(page, "total")).toHaveText(rupiah(WAGES.amount));
      // Its line sits behind the Payroll card's Rincian › (a-breakdown-opens-from-rincian, #460).
      await inExpenseDetails(page, WAGES.kind, async (dialog) => {
        const line = dialog.getByTestId(`expenses-total-type-${WAGES.key}`);
        await expect.soft(line).toContainText(WAGES.label);
        await expect.soft(line.locator("xpath=./p")).toHaveText(rupiah(WAGES.amount));
      });
    });

    // WHEN — the other four, by ExpenseCreate under the owner's own token, each its own amount, today.
    const token = await login(USERNAME, PASSWORD);
    for (const f of FOUR) {
      ids[f.key] = (
        await call<{ expense: { id: string } }>(token, CREATE, {
          teamId: ground.team,
          kind: "EXPENSE_KIND_OPERATIONAL",
          type: f.type,
          amount: f.amount,
          occurredAt: today(),
          note: `E2E TY5 ${f.key} ${SUFFIX}`,
          financeAccountId: ground.account,
        })
      ).expense.id;
    }
    await page.reload();
    await expect(expenseCardValue(page, "total")).toHaveText(rupiah(SUM));

    await test.step(
      "regression: Biaya's Rincian shows each of the five its own figure, and the Operational, Payroll and Total cards add them",
      async () => {
        // Each group's types sit behind its card's Rincian › (a-breakdown-opens-from-rincian, #460) — one dialog at a time.
        for (const group of ["operational", "payroll"] as const) {
          const five = FIVE.filter((f) => f.kind === group);
          await inExpenseDetails(page, group, async (dialog) => {
            for (const f of five) {
              const line = dialog.getByTestId(`expenses-total-type-${f.key}`);
              await expect.soft(line, f.key).toContainText(f.label);
              await expect.soft(line.locator("xpath=./p"), f.key).toHaveText(rupiah(f.amount));
            }
            // Under each group only the types with a figure, in the picker's order.
            expect
              .soft(await idsIn(page, "expenses-breakdown", "expenses-total-type-"), group)
              .toEqual(five.map((f) => `expenses-total-type-${f.key}`));
          });
        }
        await expect.soft(expenseCardValue(page, "operational")).toHaveText(rupiah(OPERATIONAL_SUM));
        await expect.soft(expenseCardValue(page, "payroll")).toHaveText(rupiah(WAGES.amount));
        // All five are spending (money out, not capital): the Spending card and the Total card are their sum.
        await expect.soft(expenseCardValue(page, "spending")).toHaveText(rupiah(SUM));
        await expect.soft(expenseCardValue(page, "total")).toHaveText(rupiah(SUM));
        // Each row reads Group › Type.
        for (const f of FOUR) {
          await expect.soft(page.getByTestId(`expense-type-${ids[f.key]}`)).toHaveText(`Operational › ${f.label}`);
        }
      },
    );

    await test.step("regression: the account decreases by the five's sum", async () => {
      // The post travels through the events (expense_service publishes, financial_account_service posts): re-read.
      await expect
        .soft(async () => {
          await page.goto(`/financial-accounts/${ground.account}`);
          await expect(page.getByTestId("account-detail-balance")).toHaveText(rupiah(OPENING - SUM), { timeout: 3_000 });
        })
        .toPass({ timeout: 45_000 });
      // One `expense` row per type, naming its expense.
      for (const f of FIVE) {
        await expect
          .soft(page.getByTestId("account-log-table").getByRole("row").filter({ hasText: new RegExp(`Expense E-${ids[f.key]}(?!\\d)`) }), f.key)
          .toHaveCount(1);
      }
    });

    // Analytic › Expenses by day, the last 7 days — the figures are written in the expense's own transaction.
    const day = today();
    const total = page.getByTestId(`analytic-cell-${day}-total`);
    await expect(async () => {
      await page.goto(ANALYTIC);
      await expect(total).toHaveText(rupiah(SUM), { timeout: 5_000 });
    }).toPass({ timeout: 45_000 });

    await test.step("regression: Analytic › Expenses today reads each of the five in its own column, and total their sum", async () => {
      for (const f of FIVE) {
        await expect.soft(page.getByTestId(`analytic-cell-${day}-${f.field}`), f.field).toHaveText(rupiah(f.amount));
        await expect.soft(page.getByTestId(`analytic-sort-${f.field}`), f.field).toHaveText(f.label);
        // The team is new: the 7 days' headline is today's figure.
        await expect.soft(page.getByTestId(`analytic-headline-${f.field}-value`), f.field).toHaveText(rupiah(f.amount));
      }
      await expect.soft(page.getByTestId(`analytic-cell-${day}-payroll`)).toHaveText(rupiah(WAGES.amount));
      await expect.soft(page.getByTestId(`analytic-cell-${day}-operational`)).toHaveText(rupiah(OPERATIONAL_SUM));
      await expect.soft(total).toHaveText(rupiah(SUM));
    });

    await test.step("regression: Expenses offers 28 figures, the five among the type columns in Biaya's order", async () => {
      // Today's row, cell by cell, in the table's order — and the headings, the same order.
      const prefix = `analytic-cell-${day}-`;
      const cells = (await idsIn(page, `analytic-row-${day}`, prefix)).map((id) => id.slice(prefix.length));
      expect.soft(cells).toEqual(EXPENSES_FIELDS);
      const headings = (
        await page
          .getByTestId("analytic-table")
          .locator('thead [data-testid^="analytic-sort-"]')
          .evaluateAll((els) => els.map((e) => e.getAttribute("data-testid") ?? ""))
      )
        .filter((id) => id !== "analytic-sort-key")
        .map((id) => id.slice("analytic-sort-".length));
      expect.soft(headings).toEqual(EXPENSES_FIELDS);
    });
  });
});
