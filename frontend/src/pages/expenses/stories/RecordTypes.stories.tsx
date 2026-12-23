import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { BCA_OPERASIONAL, EXPENSE_TEAM } from "../../../../.storybook/expenseFixtures";
import { expenseScenario } from "../../../../.storybook/expenseStub";
import { pickOption } from "../../../components/chrome/layerStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { MONTH, onTheKitsToday, withTypedExpenses } from "../../../features/expense/expenseTypesStoryKit";
import { PHONE_VIEWPORTS } from "../../../features/warehouseTransfer/storyPhone";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";

// THE RECORD DIALOG WITH THE TYPES — backlog #99 P1, live against the real stubs (the-expense-types-prototype-is-accepted,
// expense-types-sit-under-groups, an-expense-must-name-the-account-that-paid): THE RECORD DIALOG, opened from Pengeluaran (so the month behind it moves
// when a row is saved). The picker lists the types under their group's heading; the amount stays positive and the type
// says the direction — a badge under the picker, *Masuk ke* for the account on money in; Prive and Setoran modal say
// they are the account's capital row, the same record as Setor / Tarik Modal, and pick among every account.
//
//   | story                 | what it pins                                                                          |
//   | --------------------- | ------------------------------------------------------------------------------------- |
//   | PickerIsGrouped       | four headings, each type under its group — #175's five among them, in the picker's    |
//   |                       | order; money in and capital carry their marks                                         |
//   | PickerInIndonesian    | the five's and Listrik · air's Indonesian words in the picker (id)                    |
//   | PhonePicker           | the same picker on a 390 px phone                                                     |
//   | MoneyIn               | Piutang luar diterima: the In badge and its line, the account field *Received into*   |
//   | PriveIsCapital        | Prive: the capital line, *Taken from*, and every account offered (BCA Gaji too)        |
//   | RecordADeposit        | a Setoran modal saved: its row with Capital and In, Capital and the month total lower  |
//   | OnlyMarketplaceAdsNamesAShop | Konten · endorse sits under Iklan and names no shop; Iklan marketplace offers one, |
//   |                       | optional (since 2026-11-30) — never listed as missing                                 |
//   | AnOrdinaryCostIsPaidFrom | Listrik: *Paid from*, every active account (BCA Gaji too), no capital line; to Prive  |
//   |                       | and the pick stays — one list for every type (any-active-account-pays)                |

const Routed = routedPage([{ path: "/expenses", element: <ExpensesPage /> }], "/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/RecordTypes",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    const realClock = onTheKitsToday();
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
    withTypedExpenses();

    return realClock;
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rp = (n: number) => formatRupiah(n);

async function openRecord(canvasElement: HTMLElement, first = "expenses-table") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 4000 });
  await userEvent.click(canvas.getByTestId("open-record-cost"));
  await screen.findByTestId("submit-cost");
  return canvas;
}

async function openPicker() {
  await userEvent.click(screen.getByTestId("expense-type-select"));
  await waitFor(() => expect(screen.getByTestId("expense-type-select-electricity")).toBeVisible());
}

// A type is picked once the open list takes a click (pickOption): until the list's own layer arms it inherits the
// record dialog's `pointer-events: none` — on EVERY opening of the list, a second pick in the same dialog too — and the
// next field is typed into once the closed list has handed the focus back to its trigger (#427).
async function pickType(key: string) {
  await openPicker();
  await pickOption(screen.getByTestId("expense-type-select"), screen.getByTestId(`expense-type-select-${key}`));
  await waitFor(() => expect(screen.getByTestId("expense-direction")).toBeInTheDocument());
}

/** The account field's label — the Field.Label holding the paid-from picker. */
const accountLabel = () => screen.getByTestId("expense-paid-from").closest("[data-scope=field]")!.querySelector("label")!;

// THE PICKER — the four groups, each type under its own; money in says *In*, the owner's capital says *Capital*.
export const PickerIsGrouped: Story = {
  name: "Picker · grouped",
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await openPicker();

    // By the DOM, not by role: the open dialog hides everything outside it from the accessibility tree, the portalled
    // list included.
    const items = (group: ExpenseKind) =>
      Array.from(screen.getByTestId(`expense-type-select-group-${group}`).querySelectorAll<HTMLElement>("[role=option]")).map(
        (o) => o.dataset.testid?.replace("expense-type-select-", ""),
      );
    await expect(items(ExpenseKind.ADS)).toEqual(["adsMarketplace", "contentEndorse"]);
    // five-types-for-a-warehouses-costs (backlog #175): Upah harian · lembur beside Gaji pokok; Sewa tempat first under
    // Operasional, Bahan packing, Transport and Perbaikan after Perlengkapan — the older types keep their order.
    await expect(items(ExpenseKind.PAYROLL)).toEqual(["basicSalary", "dailyWages", "bonus", "contributions"]);
    await expect(items(ExpenseKind.OPERATIONAL)).toEqual([
      "rent",
      "electricity",
      "internet",
      "kitchen",
      "tools",
      "equipment",
      "packingMaterial",
      "transport",
      "repairs",
      "bankFee",
      "discrepancy",
    ]);
    await expect(items(ExpenseKind.OTHER)).toEqual([
      "outsideDebtPaid",
      "outsideReceivableReceived",
      "prive",
      "capitalDeposit",
      "otherOut",
      "otherIn",
    ]);
    await expect(screen.getByTestId(`expense-type-select-group-${ExpenseKind.OPERATIONAL}`)).toHaveTextContent(/^Operational/);
    await expect(screen.getByTestId("expense-type-select-otherIn")).toHaveTextContent("In");
    await expect(screen.getByTestId("expense-type-select-prive")).toHaveTextContent("Capital");
    await expect(screen.getByTestId("expense-type-select-capitalDeposit")).toHaveTextContent("CapitalIn");
    await expect(screen.getByTestId("expense-type-select-electricity")).toHaveTextContent(/^Electricity · water$/);
    await expect(screen.getByTestId("expense-type-select-rent")).toHaveTextContent(/^Rent$/);
    await expect(screen.getByTestId("expense-type-select-packingMaterial")).toHaveTextContent(/^Packing material$/);
    await expect(screen.getByTestId("expense-type-select-transport")).toHaveTextContent(/^Transport · fuel · parking$/);
    await expect(screen.getByTestId("expense-type-select-repairs")).toHaveTextContent(/^Repairs · maintenance$/);
    await expect(screen.getByTestId("expense-type-select-dailyWages")).toHaveTextContent(/^Daily wages · overtime$/);
  },
};

// IN INDONESIAN — the five read as the owner named them, and *Listrik* is *Listrik · air* (five-types-for-a-warehouses-
// costs); a picked one reads *Group › Type*.
export const PickerInIndonesian: Story = {
  name: "Picker · the five in Indonesian",
  globals: { locale: "id" },
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await openPicker();

    for (const [key, words] of [
      ["rent", "Sewa tempat"],
      ["packingMaterial", "Bahan packing"],
      ["transport", "Transport · bensin · parkir"],
      ["repairs", "Perbaikan · perawatan"],
      ["dailyWages", "Upah harian · lembur"],
      ["electricity", "Listrik · air"],
    ]) {
      await expect(screen.getByTestId(`expense-type-select-${key}`)).toHaveTextContent(new RegExp(`^${words}$`));
    }

    await pickOption(screen.getByTestId("expense-type-select"), screen.getByTestId("expense-type-select-dailyWages"));
    await waitFor(() => expect(screen.getByTestId("expense-type-select")).toHaveTextContent("Gaji › Upah harian · lembur"));
  },
};

// ON A PHONE — the same picker, each option a thumb's height.
export const PhonePicker: Story = {
  name: "Phone · picker",
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await expect(window.innerWidth).toBe(390);
    await openPicker();
  },
};

// MONEY IN — the amount stays positive; the badge says *Money in*, the account field *Received into*.
export const MoneyIn: Story = {
  name: "Money in · received into",
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await pickType("outsideReceivableReceived");

    await expect(screen.getByTestId("expense-type-select")).toHaveTextContent("Other › Outside receivable received");
    const direction = screen.getByTestId("expense-direction");
    await expect(direction).toHaveAttribute("data-direction", "in");
    await expect(direction).toHaveTextContent("Money in");
    await expect(direction).toHaveTextContent("lowers the month's total");
    await expect(accountLabel()).toHaveTextContent("Received into");
    await expect(screen.queryByTestId("expense-capital-line")).toBeNull();
  },
};

// PRIVE — the account's capital row, the same record as Tarik Modal; taken from ANY of the team's accounts.
export const PriveIsCapital: Story = {
  name: "Prive · the account's capital",
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await pickType("prive");

    await expect(screen.getByTestId("expense-direction")).toHaveAttribute("data-direction", "out");
    await expect(screen.getByTestId("expense-capital-line")).toHaveTextContent("the same record as Withdraw Capital");
    await expect(accountLabel()).toHaveTextContent("Taken from");

    // Every active account of the team — as Setor / Tarik Modal on the account page, and as every other type.
    await userEvent.click(screen.getByTestId("expense-paid-from"));
    const gaji = await screen.findByTestId("expense-paid-from-option-1302");
    await waitFor(() => expect(gaji).toBeVisible());
    await userEvent.click(gaji);
    await waitFor(() => expect(screen.getByTestId("expense-paid-from")).toHaveValue("BCA Gaji"));
  },
};

// A SETORAN MODAL SAVED — its row reads Other › Deposit with Capital and In; Capital and the month total go down by it.
export const RecordADeposit: Story = {
  name: "Record · a deposit lowers the total",
  play: async ({ canvasElement }) => {
    const canvas = await openRecord(canvasElement);
    await pickType("capitalDeposit");

    await userEvent.type(screen.getByTestId("expense-amount"), "500000", { delay: 20 });
    await userEvent.click(screen.getByTestId("expense-paid-from"));
    const option = await screen.findByTestId(`expense-paid-from-option-${BCA_OPERASIONAL}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);
    await waitFor(() => expect(screen.getByTestId("submit-cost")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-cost"));

    await toastSays("Expense recorded");
    await waitFor(() => expect(canvas.getByTestId("expense-type-600")).toHaveTextContent("Other › Deposit · owner adds capital"));
    await expect(canvas.getByTestId("expense-amount-600")).toHaveTextContent(rp(500_000));
    await expect(canvas.getByTestId("expense-mark-600-capital")).toBeInTheDocument();
    await expect(canvas.getByTestId("expense-mark-600-in")).toBeInTheDocument();
    await expect(canvas.getByTestId("expenses-card-capital-value")).toHaveTextContent(rp(MONTH.capital - 500_000));
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(rp(MONTH.total - 500_000));
    // Spending does not move — capital is never an expense.
    await expect(canvas.getByTestId("expenses-card-spending-value")).toHaveTextContent(rp(MONTH.spending));
    // What the dialog SENT: the type, and its group as the kind.
    await expect(expenseScenario.lastCreate?.type).toBe(ExpenseType.CAPITAL_DEPOSIT);
    await expect(expenseScenario.lastCreate?.kind).toBe(ExpenseKind.OTHER);
    await expect(expenseScenario.lastCreate?.amount).toBe(500_000);
  },
};

// THE SHOP IS THE IKLAN MARKETPLACE TYPE'S — Konten · endorse sits under Iklan and names none (an-expense-names-a-shop-only-for-ads);
// on Iklan marketplace it is offered, OPTIONAL since the decision's 🔄 of 2026-11-30 — said on its label, never missing.
export const OnlyMarketplaceAdsNamesAShop: Story = {
  name: "Only marketplace ads names a shop",
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);

    await pickType("contentEndorse");
    await expect(screen.getByTestId("expense-type-select")).toHaveTextContent("Ads › Content · endorsement");
    await expect(screen.queryByTestId("expense-shop-field")).toBeNull();

    await pickType("adsMarketplace");
    await expect(screen.getByTestId("expense-shop-field")).toBeInTheDocument();
    await expect(screen.getByTestId("expense-shop-optional")).toHaveTextContent("Shop (optional)");
    await expect(screen.queryByTestId("expense-form-missing-shop")).toBeNull();
  },
};

// AN ORDINARY COST — *Paid from*, among EVERY active account (any-active-account-pays): BCA Gaji, which nobody marked, is
// offered beside BCA Operasional and picked; no capital line. Moving to Prive keeps the pick — every type picks from the
// same list now, so nothing is dropped.
export const AnOrdinaryCostIsPaidFrom: Story = {
  name: "An ordinary cost · paid from",
  play: async ({ canvasElement }) => {
    await openRecord(canvasElement);
    await pickType("electricity");

    await expect(screen.getByTestId("expense-direction")).toHaveAttribute("data-direction", "out");
    await expect(screen.queryByTestId("expense-capital-line")).toBeNull();
    await expect(accountLabel()).toHaveTextContent("Paid from");

    await userEvent.click(screen.getByTestId("expense-paid-from"));
    const gaji = await screen.findByTestId("expense-paid-from-option-1302");
    await waitFor(() => expect(gaji).toBeVisible());
    await expect(screen.getByTestId(`expense-paid-from-option-${BCA_OPERASIONAL}`)).toBeVisible();
    await userEvent.click(gaji);
    await waitFor(() => expect(screen.getByTestId("expense-paid-from")).toHaveValue("BCA Gaji"));

    await pickType("prive");
    await expect(accountLabel()).toHaveTextContent("Taken from");
    await expect(screen.getByTestId("expense-paid-from")).toHaveValue("BCA Gaji");
  },
};
