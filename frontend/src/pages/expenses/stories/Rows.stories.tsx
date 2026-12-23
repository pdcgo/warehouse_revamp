import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { fillIn } from "../../../components/inputs/fillInStory";
import { LocationProbe, asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import {
  BCA_OPERASIONAL,
  CURRENT_MONTH,
  EXPENSE_TEAM,
  FIRST_NEW_EXPENSE_ID,
  LAST_MONTH,
  type ExpenseFixture,
} from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory } from "../../../../.storybook/expenseStub";
import { pickOption } from "../../../components/chrome/layerStory";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { monthRange } from "../../../lib/period";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";
import { lastRead, openRincian } from "./kit";

// BIAYA'S ROWS AND MONTH CARD AS THE ACCEPTANCE READS THEM — docs/acceptances/financial_account/expense.md, its
// `frontend` thens (the-cheapest-test-proves-a-then): how the screen draws what the stub serves, as `selling:owner` (the
// screen draws the same for the admin). Toko Melati (12), signed in as its Owner (Ani Rahayu, the stub's own person);
// each story adds the given's rows to the expense stub on top of the month's fixtures.
//
//   | story                          | expense.md | the then it pins                                                     |
//   | ------------------------------ | ---------- | -------------------------------------------------------------------- |
//   | RecordedByIsShown              | 2          | expense shown with who recorded it                                   |
//   | TheShopSitsUnderTheKind        | 7          | shop shown under the kind                                            |
//   | ACorrectedExpenseReadsBoth     | 55         | Rp 500.000 and now Rp 400.000 · the adjustment muted, no actions     |
//   | EachTypesTotal                 | 56         | each type's total shown                                              |
//   | TheFilterOutlivesAReload       | 57         | filter kept after reload                                             |

const at = (path: string) =>
  routedPage(
    [
      {
        path: "/expenses",
        element: (
          <>
            <ExpensesPage />
            <LocationProbe hidden />
          </>
        ),
      },
    ],
    path,
  );

const Routed = at("/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Rows",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rp = (n: number) => formatRupiah(n);

const MELATI_OFFICIAL = 21n;
const ANI = 61n;

/** One of the given's rows, as the expense stub stores it — Toko Melati's, paid from BCA Operasional. */
const given = (r: Pick<ExpenseFixture, "id" | "kind" | "type" | "amount" | "occurredAt" | "note"> & Partial<ExpenseFixture>): ExpenseFixture => ({
  teamId: EXPENSE_TEAM,
  shopId: 0n,
  createdBy: ANI,
  createdAtUnix: BigInt(Math.floor(Date.now() / 1000)),
  adjustsExpenseId: 0n,
  financeAccountId: BCA_OPERASIONAL,
  ...r,
});

async function loaded(canvasElement: HTMLElement, first: string) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  return canvas;
}

/**
 * expense.md 2 — selling:owner wants to record a cost (payroll Rp 1.000.000 · Account 1 operational), record expense →
 * expense shown with who recorded it: the new row's *Recorded by* names the person signed in.
 */
export const RecordedByIsShown: Story = {
  name: "Record · the row says who recorded it",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-502");
    const id = FIRST_NEW_EXPENSE_ID.toString();

    await userEvent.click(canvas.getByTestId("open-record-cost"));
    await userEvent.click(await screen.findByTestId("expense-type-select"));
    const payroll = await screen.findByTestId("expense-type-select-basicSalary");
    await waitFor(() => expect(payroll).toBeVisible());
    // Picked once the type list takes a click (pickOption): until its layer arms it inherits the record dialog's
    // `pointer-events: none`, and the amount is typed once the closed list has handed the focus back (#427).
    await pickOption(screen.getByTestId("expense-type-select"), payroll);
    await fillIn(screen.getByTestId("expense-amount"), "1000000");
    await userEvent.click(screen.getByTestId("expense-paid-from"));
    const bca = await screen.findByTestId(`expense-paid-from-option-${BCA_OPERASIONAL}`);
    await waitFor(() => expect(bca).toBeVisible());
    await userEvent.click(bca);
    await userEvent.click(screen.getByTestId("submit-cost"));

    await canvas.findByTestId(`expense-row-${id}`, {}, { timeout: 4000 });
    await expect(canvas.getByTestId(`expense-amount-${id}`)).toHaveTextContent(rp(1_000_000));
    await waitFor(() => expect(canvas.getByTestId(`expense-by-${id}`)).toHaveTextContent("Ani Rahayu"));
  },
};

/**
 * expense.md 7 — selling:owner wants to record a cost (ads Rp 1.000.000 · Shop 1 · Account 1 operational), record
 * expense → shop shown under the kind: in the kind's own cell, below the kind.
 */
export const TheShopSitsUnderTheKind: Story = {
  name: "Row · the ads' shop under the kind",
  beforeEach: () => {
    addExpensesForStory([
      given({
        id: 9_701n,
        kind: ExpenseKind.ADS,
        type: ExpenseType.ADS_MARKETPLACE,
        amount: 1_000_000,
        occurredAt: `${CURRENT_MONTH}-01`,
        note: "ads",
        shopId: MELATI_OFFICIAL,
      }),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-9701");

    const shop = await canvas.findByTestId("expense-shop-9701");
    await expect(shop).toHaveTextContent("Melati Official");

    const kindCell = canvas.getByTestId("expense-row-9701").querySelectorAll("td")[1]!;
    await expect(kindCell.contains(shop)).toBe(true);
    const kind = kindCell.firstElementChild!;
    await expect(kind).not.toBe(shop);
    await expect(kind.compareDocumentPosition(shop) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  },
};

/**
 * expense.md 55 — selling:owner wants to see what was spent in a month (payroll Rp 500.000 reduced to Rp 400.000), open
 * menu Accounts ▸ Expenses → corrected expense shows Rp 500.000 and now Rp 400.000 · adjustment shown muted with no
 * actions.
 */
export const ACorrectedExpenseReadsBoth: Story = {
  name: "Row · a corrected expense and its muted adjustment",
  beforeEach: () => {
    addExpensesForStory([
      given({ id: 9_711n, kind: ExpenseKind.PAYROLL, type: ExpenseType.BASIC_SALARY, amount: 500_000, occurredAt: `${CURRENT_MONTH}-01`, note: "payroll" }),
      given({
        id: 9_712n,
        kind: ExpenseKind.PAYROLL,
        type: ExpenseType.BASIC_SALARY,
        amount: -100_000,
        occurredAt: `${CURRENT_MONTH}-01`,
        note: "reduced",
        adjustsExpenseId: 9_711n,
      }),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-9711");

    await expect(canvas.getByTestId("expense-amount-9711")).toHaveTextContent(rp(500_000));
    await expect(canvas.getByTestId("expense-net-9711")).toHaveTextContent(`now ${rp(400_000)}`);

    // Muted: the adjustment row reads in the muted tone (the shop line's, fg.muted), the expense's does not.
    const adjustment = canvas.getByTestId("expense-row-9712");
    const muted = getComputedStyle(await canvas.findByTestId("expense-shop-501")).color;
    await expect(getComputedStyle(adjustment).color).toBe(muted);
    await expect(getComputedStyle(canvas.getByTestId("expense-row-9711")).color).not.toBe(muted);

    // No actions: no ⋯ and no focus stop, while its expense keeps both.
    await expect(canvas.queryByTestId("expense-actions-9712")).toBeNull();
    await expect(adjustment.hasAttribute("tabindex")).toBe(false);
    await expect(canvas.getByTestId("expense-actions-9711")).toBeInTheDocument();
  },
};

/**
 * expense.md 56 — selling:owner wants to see what was spent in a month (electricity and internet), open menu Accounts ▸
 * Expenses → each type's total shown.
 */
export const EachTypesTotal: Story = {
  name: "Month · each type's total",
  beforeEach: () => {
    addExpensesForStory([
      given({ id: 9_721n, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.ELECTRICITY, amount: 200_000, occurredAt: `${CURRENT_MONTH}-01`, note: "PLN" }),
      given({ id: 9_722n, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.INTERNET, amount: 300_000, occurredAt: `${CURRENT_MONTH}-01`, note: "data package" }),
    ]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-9722");

    // The types are a group's Rincian now (a-breakdown-opens-from-rincian — the month card's lines, the same test ids).
    await waitFor(() => expect(canvas.getByTestId("expenses-card-operational-detail")).toBeVisible());
    const rincian = await openRincian(canvasElement, "operational");
    await expect(rincian.getByTestId("expenses-total-type-electricity")).toHaveTextContent(rp(200_000));
    await expect(rincian.getByTestId("expenses-total-type-electricity")).toHaveTextContent("Electricity · water");
    await expect(rincian.getByTestId("expenses-total-type-internet")).toHaveTextContent(rp(300_000));
    await expect(rincian.getByTestId("expenses-total-type-internet")).toHaveTextContent("Internet · data package");
  },
};

/**
 * expense.md 57 — selling:owner wants to find a kind of cost (filter month: last month · filter kind: internet), filter
 * expenses → filter kept after reload: the page opened again on its own link reads both filters back and lists last
 * month's internet only.
 */
export const TheFilterOutlivesAReload: Story = {
  name: "Filter · month and type kept after a reload",
  beforeEach: () => {
    addExpensesForStory([
      given({ id: 9_731n, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.INTERNET, amount: 300_000, occurredAt: `${LAST_MONTH}-10`, note: "data package" }),
      given({ id: 9_732n, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.INTERNET, amount: 100_000, occurredAt: `${CURRENT_MONTH}-01`, note: "data package" }),
      given({ id: 9_733n, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.ELECTRICITY, amount: 200_000, occurredAt: `${LAST_MONTH}-10`, note: "PLN" }),
    ]);
  },
  render: () => {
    const Reloaded = at(`/expenses?month=${LAST_MONTH}&kind=${ExpenseKind.OPERATIONAL}&type=${ExpenseType.INTERNET}`);
    return <Reloaded />;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-9731");

    await expect({ from: lastRead().from, to: lastRead().to }).toEqual(monthRange(LAST_MONTH));
    await expect(lastRead().type).toBe(ExpenseType.INTERNET);
    await expect(canvas.getByTestId("expenses-filter-kind")).toHaveTextContent("Operational › Internet · data package");
    await expect(canvas.queryByTestId("expense-row-9732")).toBeNull();
    await expect(canvas.queryByTestId("expense-row-9733")).toBeNull();
    // The cards count every filter but Jenis (the accept's row 5): the internet line is its Rincian's.
    const rincian = await openRincian(canvasElement, "operational");
    await expect(rincian.getByTestId("expenses-total-type-internet")).toHaveTextContent(rp(300_000));
  },
};
