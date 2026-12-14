import type { Meta, StoryObj } from "@storybook/react-vite";

import { TodaysReport, addExpenses, asSelling1Owner, shown, theCase } from "./expenseColumnsKit";

// THE EXPENSES COLUMNS, PAYROLL, OTHER AND CAPITAL — the `frontend` givens of docs/acceptances/analytic/expense_metric.md:
// the Gaji and Lainnya types each shown in its own column (23–39), as `selling:owner` (the table draws the same for
// every role that reads it), each signed as Biaya's month card shows it — money in and Setoran modal minus. Toko
// Anggrek (15) is the seed's Selling 1 (expenseColumnsKit.tsx).
//
//   | story                      | expense_metric.md | the then                       | today's case                          |
//   | -------------------------- | ----------------- | ------------------------------ | ------------------------------------- |
//   | BasicSalaryShown           | 23                | basic salary shown             | basic salary Rp 4.000.000             |
//   | BonusShown                 | 25                | bonus shown                    | bonus Rp 1.000.000                    |
//   | ContributionsShown         | 27                | contributions shown            | contributions Rp 150.000              |
//   | OutsideDebtShown           | 29                | outside debt shown             | outside debt paid Rp 1.000.000        |
//   | PriveShown                 | 31                | prive shown                    | prive Rp 2.000.000                    |
//   | DepositShown               | 33                | deposit shown                  | deposit Rp 1.000.000 (reads minus)    |
//   | OtherMoneyOutShown         | 35                | other shown                    | other money out Rp 100.000            |
//   | OtherMoneyInShown          | 37                | other shown                    | other money in Rp 100.000 (minus)     |
//   | OutsideReceivableShown     | 39                | outside receivable shown       | outside receivable Rp 500.000 (minus) |

const meta = {
  title: "Pages/Every Team/Analytic/ExpenseColumns/PayrollOtherCapital",
  component: TodaysReport,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: asSelling1Owner,
} satisfies Meta<typeof TodaysReport>;

export default meta;
type Story = StoryObj<typeof meta>;

/** expense_metric.md 23 — basic salary Rp 4.000.000 today → basic salary shown. */
export const BasicSalaryShown: Story = {
  name: "23 · basic salary shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ payroll: 4_000_000, basic_salary: 4_000_000, total: 4_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "basic_salary", "Basic salary", 4_000_000);
  },
};

/** expense_metric.md 25 — bonus Rp 1.000.000 today → bonus shown. */
export const BonusShown: Story = {
  name: "25 · bonus shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ payroll: 1_000_000, bonus: 1_000_000, total: 1_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "bonus", "Bonus", 1_000_000);
  },
};

/** expense_metric.md 27 — contributions Rp 150.000 today (Iuran BPJS) → contributions shown. */
export const ContributionsShown: Story = {
  name: "27 · contributions shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ payroll: 150_000, contributions: 150_000, total: 150_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "contributions", "Contributions (BPJS)", 150_000);
  },
};

/** expense_metric.md 29 — outside debt paid Rp 1.000.000 today → outside debt shown. */
export const OutsideDebtShown: Story = {
  name: "29 · outside debt shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ other: 1_000_000, outside_debt_paid: 1_000_000, total: 1_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "outside_debt_paid", "Outside debt paid", 1_000_000);
  },
};

/** expense_metric.md 31 — prive Rp 2.000.000 today (capital out — the answer's capital_out, not shown) → prive shown. */
export const PriveShown: Story = {
  name: "31 · prive shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ capital_out: 2_000_000, prive: 2_000_000, total: 2_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "prive", "Prive · owner takes capital", 2_000_000);
  },
};

/** expense_metric.md 33 — deposit Rp 1.000.000 today (Setoran modal, capital in) → deposit shown, minus as on Biaya. */
export const DepositShown: Story = {
  name: "33 · deposit shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ capital_in: 1_000_000, capital_deposit: -1_000_000, total: -1_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "capital_deposit", "Deposit · owner adds capital", -1_000_000);
  },
};

/** expense_metric.md 35 — other money out Rp 100.000 today → other shown (its own column, Other money out). */
export const OtherMoneyOutShown: Story = {
  name: "35 · other money out shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ other: 100_000, other_out: 100_000, total: 100_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "other_out", "Other money out", 100_000);
  },
};

/** expense_metric.md 37 — other money in Rp 100.000 today → other shown (its own column, Other money in), minus. */
export const OtherMoneyInShown: Story = {
  name: "37 · other money in shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ money_in: 100_000, other_in: -100_000, total: -100_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "other_in", "Other money in", -100_000);
  },
};

/** expense_metric.md 39 — outside receivable received Rp 500.000 today → outside receivable shown, minus. */
export const OutsideReceivableShown: Story = {
  name: "39 · outside receivable shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ money_in: 500_000, outside_receivable_received: -500_000, total: -500_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "outside_receivable_received", "Outside receivable received", -500_000);
  },
};
