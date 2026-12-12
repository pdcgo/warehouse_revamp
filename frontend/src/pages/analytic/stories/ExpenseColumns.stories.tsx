import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";

import { EXPENSE_KIND_FIELDS } from "../../../features/analytic/catalogue";
import { TODAY, TodaysReport, addExpenses, asSelling1Owner, shown, theCase } from "./expenseColumnsKit";

// THE EXPENSES COLUMNS, SPENDING — the `frontend` givens of docs/acceptances/analytic/expense_metric.md: each kind in its
// own column (2), and the Iklan and Operasional types each shown in its own column (7–21), as `selling:owner` (the
// table draws the same for every role that reads it). Toko Anggrek (15) is the seed's Selling 1 (expenseColumnsKit.tsx).
//
//   | story                      | expense_metric.md | the then                       | today's case                    |
//   | -------------------------- | ----------------- | ------------------------------ | ------------------------------- |
//   | EachKindInItsOwnColumn     | 2                 | each kind in its own column    | ads · payroll · operational · other |
//   | AdjustmentShown            | 7                 | adjustment shown               | adjustment Rp 50.000            |
//   | BankFeeShown               | 9                 | bank fee shown                 | bank fee Rp 6.500               |
//   | ContentShown               | 11                | content shown                  | content Rp 500.000              |
//   | ToolsShown                 | 13                | tools shown                    | tools Rp 2.000.000              |
//   | EquipmentShown             | 15                | equipment shown                | equipment Rp 1.500.000          |
//   | ElectricityShown           | 17                | electricity shown              | electricity Rp 300.000          |
//   | KitchenShown               | 19                | kitchen shown                  | kitchen Rp 200.000              |
//   | InternetShown              | 21                | internet shown                 | internet Rp 350.000             |

const meta = {
  title: "Pages/Every Team/Analytic/ExpenseColumns/Spending",
  component: TodaysReport,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: asSelling1Owner,
} satisfies Meta<typeof TodaysReport>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The kinds' column headings, in order — Expenses' first four columns. */
const KIND_WORDS = ["Ads", "Payroll", "Operational", "Other"];

/**
 * expense_metric.md 2 — selling:owner wants to see statistics (group: daily · add type: expenses · ads Rp 2.000.000 ·
 * payroll Rp 5.000.000 · operational Rp 1.000.000 · other Rp 500.000 today), add analytic metric → each kind in its own
 * column: Ads, Payroll, Operational and Other head four columns, side by side, each holding its own figure today.
 */
export const EachKindInItsOwnColumn: Story = {
  name: "2 · each kind in its own column",
  render: () => <TodaysReport />,
  beforeEach: [
    theCase({ ads: 2_000_000, ads_marketplace: 2_000_000, total: 2_000_000 }),
    theCase({ payroll: 5_000_000, basic_salary: 5_000_000, total: 5_000_000 }),
    theCase({ operational: 1_000_000, electricity: 1_000_000, total: 1_000_000 }),
    theCase({ other: 500_000, other_out: 500_000, total: 500_000 }),
  ],
  play: async ({ canvasElement }) => {
    const canvas = await addExpenses(canvasElement);

    const amounts = [2_000_000, 5_000_000, 1_000_000, 500_000];
    for (const [i, field] of EXPENSE_KIND_FIELDS.entries()) await shown(canvas, field, KIND_WORDS[i]!, amounts[i]!);

    // Four columns of their own, side by side after the period and under *Expenses* — never one figure for all.
    const headings = within(canvas.getByTestId("analytic-table"))
      .getAllByRole("columnheader")
      .map((h) => (h.textContent ?? "").replace(/\s+/g, " ").trim());
    await expect(headings.slice(0, 2)).toEqual(["Period", "Expenses"]);
    await expect(headings.slice(2, 6)).toEqual(KIND_WORDS);
    await expect(canvas.getAllByTestId(new RegExp(`^analytic-cell-${TODAY}-(ads|payroll|operational|other)$`))).toHaveLength(4);
  },
};

/** expense_metric.md 7 — adjustment Rp 50.000 today (Selisih · transaksi tak tercatat, an Operasional type) → adjustment shown. */
export const AdjustmentShown: Story = {
  name: "7 · adjustment shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 50_000, discrepancy: 50_000, total: 50_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "discrepancy", "Discrepancy · unrecorded transaction", 50_000);
  },
};

/** expense_metric.md 9 — bank fee Rp 6.500 today → bank fee shown. */
export const BankFeeShown: Story = {
  name: "9 · bank fee shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 6_500, bank_fee: 6_500, total: 6_500 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "bank_fee", "Bank fee", 6_500);
  },
};

/** expense_metric.md 11 — content Rp 500.000 today (Konten · endorse, an Iklan type) → content shown. */
export const ContentShown: Story = {
  name: "11 · content shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ ads: 500_000, content_endorse: 500_000, total: 500_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "content_endorse", "Content · endorsement", 500_000);
  },
};

/** expense_metric.md 13 — tools Rp 2.000.000 today → tools shown. */
export const ToolsShown: Story = {
  name: "13 · tools shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 2_000_000, tools: 2_000_000, total: 2_000_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "tools", "Tools", 2_000_000);
  },
};

/** expense_metric.md 15 — equipment Rp 1.500.000 today → equipment shown. */
export const EquipmentShown: Story = {
  name: "15 · equipment shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 1_500_000, equipment: 1_500_000, total: 1_500_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "equipment", "Equipment", 1_500_000);
  },
};

/** expense_metric.md 17 — electricity Rp 300.000 today (Listrik · air) → electricity shown. */
export const ElectricityShown: Story = {
  name: "17 · electricity shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 300_000, electricity: 300_000, total: 300_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "electricity", "Electricity · water", 300_000);
  },
};

/** expense_metric.md 19 — kitchen Rp 200.000 today (Dapur · makan tim) → kitchen shown. */
export const KitchenShown: Story = {
  name: "19 · kitchen shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 200_000, kitchen: 200_000, total: 200_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "kitchen", "Kitchen · team meals", 200_000);
  },
};

/** expense_metric.md 21 — internet Rp 350.000 today (Internet · paket data) → internet shown. */
export const InternetShown: Story = {
  name: "21 · internet shown",
  render: () => <TodaysReport />,
  beforeEach: [theCase({ operational: 350_000, internet: 350_000, total: 350_000 })],
  play: async ({ canvasElement }) => {
    await shown(await addExpenses(canvasElement), "internet", "Internet · data package", 350_000);
  },
};
