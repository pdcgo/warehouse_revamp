import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { CURRENT_MONTH, type ExpenseFixture, FIRST_NEW_EXPENSE_ID } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory, expenseScenario } from "../../../../.storybook/expenseStub";
import { pickOption } from "../../../components/chrome/layerStory";
import { PHONE_VIEWPORTS, fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";
import { closeRincian, openRincian } from "./kit";

// A WAREHOUSE'S BIAYA (a-warehouse-records-its-expenses, backlog #174) — the same screen a selling team has, opened by
// Gudang Pusat (11, a warehouse) against the real expense stub: its managers record, adjust and cancel; its Record offers
// Gaji, Operasional and Lainnya only — no Iklan group (so never a shop field), no Prive / Setoran modal; its automatic
// stock-loss row lists as inventory posts it, with no Adjust / Cancel; its staff are refused, as a selling CS is.
//
//   Gudang Pusat (11), this month — what these stories add to the stub:
//     #901  Gaji › Gaji pokok      Rp 3.000.000   day 05   paid from Kas Gudang (1306)
//     #902  Operasional › Listrik  Rp   450.000   day 06   paid from Kas Gudang (1306)
//     #903  Stok hilang/rusak      Rp    87.500   day 07   inventory's — no type, no account
//     month total Rp 3.537.500
//
//   | story                    | what it pins                                                                             |
//   | ------------------------ | ---------------------------------------------------------------------------------------- |
//   | Month                    | the list, the month card, Record offered; the stock-loss row has no ⋯, a typed one has;  |
//   |                          | no row draws a shop line                                                                 |
//   | RecordOffersNoIklan      | the picker: Gaji, Operasional, Lainnya — no Iklan heading or type, no Prive / Setoran;   |
//   |                          | #175's five under Gaji / Operasional in the picker's order; Listrik · air saved from Kas |
//   |                          | Gudang (BCA Gudang, never marked, offered beside it) with shop 0                         |
//   | CardHasNoIklanOrModal    | the month card: Gaji, Operasional, Lainnya and Stok hilang — no Iklan group and no Modal |
//   |                          | at Rp 0 (a group and a figure it can never use); Biaya · Uang masuk · Total bulan ini     |
//   | FilterHasNoIklanOrCapital | the filter: Gaji, Operasional, Lainnya (with #175's five) and Stok hilang — no Iklan     |
//   |                          | group or type, no Prive / Setoran modal                                                  |
//   | TheFiveUnderTheirGroups  | #175's five recorded this month: each a line under its group, the groups' figures, the   |
//   |                          | rows' Group › Type                                                                       |
//   | AStrayFigureStillShows   | an Iklan and a Prive row on a warehouse (never recordable now): the group and Modal are  |
//   |                          | drawn after all, so the groups still add up to the month's total                         |
//   | AdjustACost              | a warehouse's manager corrects its own typed row — the totals follow                     |
//   | StaffIsRefused           | warehouse staff: the server's refusal, no Record, no table                                |
//   | Phone                    | the phone blocks: Record as an icon, the stock-loss block without ⋯; the folded card     |
//   |                          | has no Iklan group and no Modal                                                          |

const WAREHOUSE = 11n;
const KAS_GUDANG = 1306n;

const SALARY = 901n;
const ELECTRICITY = 902n;
const STOCK_LOSS = 903n;

const day = (d: number) => `${CURRENT_MONTH}-${String(d).padStart(2, "0")}`;

function row(extra: Partial<ExpenseFixture> & Pick<ExpenseFixture, "id" | "kind" | "amount" | "occurredAt" | "note">): ExpenseFixture {
  return {
    teamId: WAREHOUSE,
    shopId: 0n,
    createdBy: 71n,
    createdAtUnix: 1_781_000_000n + extra.id,
    adjustsExpenseId: 0n,
    financeAccountId: KAS_GUDANG,
    ...extra,
  };
}

function withWarehouseMonth() {
  addExpensesForStory([
    row({ id: SALARY, kind: ExpenseKind.PAYROLL, type: ExpenseType.BASIC_SALARY, amount: 3_000_000, occurredAt: day(5), note: "Gaji 3 packers" }),
    row({ id: ELECTRICITY, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.ELECTRICITY, amount: 450_000, occurredAt: day(6), note: "Token listrik gudang" }),
    // Inventory's own row — a write-off, priced at the batch's unit cost: no type, no account (it moves no cash).
    row({ id: STOCK_LOSS, kind: ExpenseKind.STOCK_LOSS, amount: 87_500, occurredAt: day(7), note: "Stock written off — 5 × Sabun Melati", financeAccountId: 0n }),
  ]);
}

const Routed = routedPage([{ path: "/expenses", element: <ExpensesPage /> }], "/expenses");

const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Warehouse",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: () => {
    asTeam(WAREHOUSE)();
    asRole(Role.WAREHOUSE_OWNER)();
    withWarehouseMonth();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`expense-row-${STOCK_LOSS}`, {}, { timeout: 4000 });
  return canvas;
}

/** Operasional's types in the picker's order — #175's four placed among them. */
const OPERATIONAL_KEYS = [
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
];

async function openPicker() {
  await userEvent.click(screen.getByTestId("expense-type-select"));
  await waitFor(() => expect(screen.getByTestId("expense-type-select-electricity")).toBeVisible());
}

// THE MONTH — the same screen a selling team reads: the card, the list, Record; the stock-loss row lists as it posted
// (no type, no account, no ⋯); nothing names a shop.
export const Month: Story = {
  name: "Warehouse · its month",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByText("Gudang Pusat")).toBeInTheDocument();
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_537_500));
    await expect(canvas.getByTestId("open-record-cost")).toBeInTheDocument();

    await expect(canvas.getByTestId(`expense-type-${SALARY}`)).toHaveTextContent("Payroll › Basic salary");
    await expect(canvas.getByTestId(`expense-type-${STOCK_LOSS}`)).toHaveTextContent("Stock loss");
    await expect(canvas.getByTestId(`expense-account-${STOCK_LOSS}`)).toHaveTextContent("No account");

    // A typed row carries Adjust / Cancel; the write-off is inventory's and carries none.
    await expect(canvas.getByTestId(`expense-actions-${ELECTRICITY}`)).toBeInTheDocument();
    await expect(canvas.queryByTestId(`expense-actions-${STOCK_LOSS}`)).toBeNull();

    // A warehouse has no shops: no row draws a shop line.
    await expect(canvasElement.querySelectorAll('[data-testid^="expense-shop-"]')).toHaveLength(0);
  },
};

// RECORD — Gaji, Operasional and Lainnya: no Iklan heading and none of its types, no Prive and no Setoran modal (the
// server refuses them for a warehouse). Listrik is saved from Kas Gudang — picked among both the warehouse's active
// accounts (any-active-account-pays: BCA Gudang, never marked, is offered too) — with no shop, and lands on the list.
export const RecordOffersNoIklan: Story = {
  name: "Warehouse · record without Iklan or capital",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-record-cost"));
    await screen.findByTestId("submit-cost");
    await openPicker();

    for (const group of [ExpenseKind.PAYROLL, ExpenseKind.OPERATIONAL, ExpenseKind.OTHER]) {
      await expect(screen.getByTestId(`expense-type-select-group-${group}`)).toBeInTheDocument();
    }
    await expect(screen.queryByTestId(`expense-type-select-group-${ExpenseKind.ADS}`)).toBeNull();
    for (const key of ["adsMarketplace", "contentEndorse", "prive", "capitalDeposit"]) {
      await expect(screen.queryByTestId(`expense-type-select-${key}`)).toBeNull();
    }
    // Gaji and Operasional in the picker's order, #175's five among them (five-types-for-a-warehouses-costs); Lainnya
    // without the capital pair.
    const items = (group: ExpenseKind) =>
      Array.from(screen.getByTestId(`expense-type-select-group-${group}`).querySelectorAll<HTMLElement>("[role=option]")).map(
        (o) => o.dataset.testid?.replace("expense-type-select-", ""),
      );
    await expect(items(ExpenseKind.PAYROLL)).toEqual(["basicSalary", "dailyWages", "bonus", "contributions"]);
    await expect(items(ExpenseKind.OPERATIONAL)).toEqual(OPERATIONAL_KEYS);
    await expect(items(ExpenseKind.OTHER)).toEqual(["outsideDebtPaid", "outsideReceivableReceived", "otherOut", "otherIn"]);
    await expect(screen.getByTestId("expense-type-select-rent")).toHaveTextContent(/^Rent$/);
    await expect(screen.getByTestId("expense-type-select-dailyWages")).toHaveTextContent(/^Daily wages · overtime$/);

    // Picked once the type list takes a click (pickOption): until its layer arms it inherits the record dialog's
    // `pointer-events: none`, and the amount is typed once the closed list has handed the focus back (#422).
    await pickOption(screen.getByTestId("expense-type-select"), screen.getByTestId("expense-type-select-electricity"));
    await waitFor(() => expect(screen.getByTestId("expense-direction")).toBeInTheDocument());
    await expect(screen.queryByTestId("expense-shop-field")).toBeNull();

    await userEvent.type(screen.getByTestId("expense-amount"), "320000", { delay: 20 });
    await userEvent.click(screen.getByTestId("expense-paid-from"));
    const kas = await screen.findByTestId(`expense-paid-from-option-${KAS_GUDANG}`);
    await waitFor(() => expect(kas).toBeVisible());
    await expect(screen.getByTestId("expense-paid-from-option-1307")).toBeVisible();
    await userEvent.click(kas);
    await waitFor(() => expect(screen.getByTestId("expense-paid-from")).toHaveValue("Kas Gudang"));
    await waitFor(() => expect(screen.getByTestId("submit-cost")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-cost"));

    await waitFor(() => expect(expenseScenario.lastCreate?.type).toBe(ExpenseType.ELECTRICITY));
    await expect(expenseScenario.lastCreate?.teamId).toBe(WAREHOUSE);
    await expect(expenseScenario.lastCreate?.shopId).toBe(0n);
    await expect(expenseScenario.lastCreate?.financeAccountId).toBe(KAS_GUDANG);
    await expect(await canvas.findByTestId(`expense-row-${FIRST_NEW_EXPENSE_ID}`, {}, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_857_500)));
  },
};

// ADJUST — a warehouse's manager corrects its own row like a selling team's: the correction is a row of its own, and the
// month card follows.
export const AdjustACost: Story = {
  name: "Warehouse · adjust a cost",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId(`expense-actions-${ELECTRICITY}`));
    const cancel = await screen.findByTestId(`expense-cancel-${ELECTRICITY}`);
    await waitFor(() => expect(cancel).toBeVisible());
    await userEvent.click(cancel);
    const confirm = await screen.findByRole("alertdialog");
    await userEvent.click(within(confirm).getByRole("button", { name: "Cancel Expense" }));

    await waitFor(() => expect(expenseScenario.lastAdjust?.expenseId).toBe(ELECTRICITY));
    await expect(expenseScenario.lastAdjust?.amount).toBe(-450_000);
    await expect(expenseScenario.lastAdjust?.teamId).toBe(WAREHOUSE);
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_087_500)));
  },
};

// WAREHOUSE STAFF — money out is the managers': the server refuses the read, the page says so, and offers nothing.
export const StaffIsRefused: Story = {
  name: "Warehouse · staff is refused",
  beforeEach: asRole(Role.WAREHOUSE_STAFF),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("expenses-error", {}, { timeout: 4000 })).toHaveTextContent(
      "expenses are read by the team's Owner and Admin",
    );
    await expect(canvas.queryByTestId("open-record-cost")).toBeNull();
    await expect(canvas.queryByTestId("expenses-table")).toBeNull();
  },
};

// A PHONE — Record as its icon; the stock-loss block carries no ⋯, a typed block does.
export const Phone: Story = {
  name: "Warehouse · phone 390",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);

    await expect(canvas.getByTestId("open-record-cost")).toHaveAccessibleName("Record Expense");
    await expect(canvas.getByTestId(`expense-actions-${SALARY}`)).toBeInTheDocument();
    await expect(canvas.queryByTestId(`expense-actions-${STOCK_LOSS}`)).toBeNull();
    // The strip behind 📊: no Iklan card, no Modal among its figures.
    await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
    await waitFor(() => expect(canvas.getByTestId("expenses-card-payroll")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("expenses-card-ads")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-capital-value")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};

// THE MONTH CARD — the groups a warehouse uses (Gaji, Operasional, Lainnya) and its stock loss; no Iklan group and no
// Modal at Rp 0: recordableTypes, the record dialog's own source, reaches neither. The top line keeps Biaya, Uang masuk
// and the month's total.
export const CardHasNoIklanOrModal: Story = {
  name: "Warehouse · card without Iklan or Modal",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const key of ["payroll", "operational", "other", "stock-loss"]) {
      await expect(canvas.getByTestId(`expenses-card-${key}`)).toBeInTheDocument();
    }
    await expect(canvas.queryByTestId("expenses-card-ads")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-ads-value")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-capital-value")).toBeNull();
    await expect(canvas.getByTestId("expenses-card-spending-value")).toHaveTextContent(formatRupiah(3_537_500));
    await expect(canvas.getByTestId("expenses-card-money-in-value")).toBeInTheDocument();
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_537_500));
    // Its figures share the row: the Total, Biaya and Uang masuk — three, not four.
    await expect(canvas.getByTestId("expenses-strip-figures").children).toHaveLength(3);
    // No Toko filter: a warehouse has no shops.
    await expect(canvas.queryByTestId("expenses-filter-shop")).toBeNull();
  },
};

// THE FILTER — the same groups: All Gaji, All Operasional and All Lainnya with their types (#175's five among them) and
// Stok hilang/rusak; no Iklan group, none of its types, no Prive and no Setoran modal.
export const FilterHasNoIklanOrCapital: Story = {
  name: "Warehouse · filter without Iklan or capital",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("expenses-filter-kind"));
    const any = await screen.findByTestId("expenses-filter-kind-any");
    await waitFor(() => expect(any).toBeVisible());

    const options = (group: ExpenseKind) =>
      Array.from(screen.getByTestId(`expenses-filter-kind-group-${group}`).querySelectorAll<HTMLElement>("[role=option]")).map(
        (o) => o.dataset.testid?.replace("expenses-filter-kind-", ""),
      );
    await expect(options(ExpenseKind.PAYROLL)).toEqual([
      `${ExpenseKind.PAYROLL}`,
      "type-basicSalary",
      "type-dailyWages",
      "type-bonus",
      "type-contributions",
    ]);
    await expect(options(ExpenseKind.OPERATIONAL)).toEqual([`${ExpenseKind.OPERATIONAL}`, ...OPERATIONAL_KEYS.map((k) => `type-${k}`)]);
    await expect(options(ExpenseKind.OTHER)).toEqual([
      `${ExpenseKind.OTHER}`,
      "type-outsideDebtPaid",
      "type-outsideReceivableReceived",
      "type-otherOut",
      "type-otherIn",
    ]);
    await expect(screen.queryByTestId(`expenses-filter-kind-group-${ExpenseKind.ADS}`)).toBeNull();
    await expect(screen.queryByTestId(`expenses-filter-kind-${ExpenseKind.ADS}`)).toBeNull();
    for (const key of ["adsMarketplace", "contentEndorse", "prive", "capitalDeposit"]) {
      await expect(screen.queryByTestId(`expenses-filter-kind-type-${key}`)).toBeNull();
    }
    await expect(screen.getByTestId(`expenses-filter-kind-${ExpenseKind.STOCK_LOSS}`)).toBeInTheDocument();
  },
};

// THE FIVE UNDER THEIR GROUPS (five-types-for-a-warehouses-costs) — this month Gudang Pusat also pays its rent, packing
// material, a courier run, a rack repair and two days' casual labour: each a line under its group in the picker's
// order, the groups' figures the server's, each row *Group › Type*.
const RENT = 904n;
const PACKING = 905n;
const TRANSPORT = 906n;
const REPAIRS = 907n;
const DAILY_WAGES = 908n;

function withTheFive() {
  addExpensesForStory([
    row({ id: RENT, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.RENT, amount: 2_500_000, occurredAt: day(1), note: "Sewa gudang" }),
    row({ id: PACKING, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.PACKING_MATERIAL, amount: 320_000, occurredAt: day(3), note: "Kardus, lakban" }),
    row({ id: TRANSPORT, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.TRANSPORT, amount: 75_000, occurredAt: day(4), note: "Bensin ke JNE" }),
    row({ id: REPAIRS, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.REPAIRS, amount: 180_000, occurredAt: day(8), note: "Las rak" }),
    row({ id: DAILY_WAGES, kind: ExpenseKind.PAYROLL, type: ExpenseType.DAILY_WAGES, amount: 900_000, occurredAt: day(9), note: "2 hari kuli" }),
  ]);
}

export const TheFiveUnderTheirGroups: Story = {
  name: "Warehouse · the five under their groups",
  beforeEach: withTheFive,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Each group's types are its Rincian (a-breakdown-opens-from-rincian) — the month card's lines, in the picker's order.
    const lines = () =>
      Array.from(screen.getByTestId("expenses-breakdown").querySelectorAll<HTMLElement>('[data-testid^="expenses-total-type-"]')).map(
        (l) => l.dataset.testid?.replace("expenses-total-type-", ""),
      );
    const operational = await openRincian(canvasElement, "operational");
    await expect(lines()).toEqual(["rent", "electricity", "packingMaterial", "transport", "repairs"]);
    await expect(operational.getByTestId("expenses-total-type-rent")).toHaveTextContent(`Rent${formatRupiah(2_500_000)}`);
    await expect(operational.getByTestId("expenses-total-type-electricity")).toHaveTextContent(`Electricity · water${formatRupiah(450_000)}`);
    await expect(operational.getByTestId("expenses-total-type-packingMaterial")).toHaveTextContent(`Packing material${formatRupiah(320_000)}`);
    await expect(operational.getByTestId("expenses-total-type-transport")).toHaveTextContent(`Transport · fuel · parking${formatRupiah(75_000)}`);
    await expect(operational.getByTestId("expenses-total-type-repairs")).toHaveTextContent(`Repairs · maintenance${formatRupiah(180_000)}`);
    await closeRincian();
    const payroll = await openRincian(canvasElement, "payroll");
    await expect(lines()).toEqual(["basicSalary", "dailyWages"]);
    await expect(payroll.getByTestId("expenses-total-type-dailyWages")).toHaveTextContent(`Daily wages · overtime${formatRupiah(900_000)}`);
    await closeRincian();

    await expect(canvas.getByTestId("expenses-card-operational-value")).toHaveTextContent(
      formatRupiah(450_000 + 2_500_000 + 320_000 + 75_000 + 180_000),
    );
    await expect(canvas.getByTestId("expenses-card-payroll-value")).toHaveTextContent(formatRupiah(3_000_000 + 900_000));
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_537_500 + 3_975_000));

    await expect(canvas.getByTestId(`expense-type-${RENT}`)).toHaveTextContent("Operational › Rent");
    await expect(canvas.getByTestId(`expense-type-${DAILY_WAGES}`)).toHaveTextContent("Payroll › Daily wages · overtime");
  },
};

// A STRAY FIGURE STILL SHOWS — a warehouse can no longer record Iklan or capital, but should a row of either exist (one
// typed before the rule), the card draws its group and Modal after all: no money is hidden, and the groups still add up
// to the month's total.
const STRAY_ADS = 909n;
const STRAY_PRIVE = 910n;

export const AStrayFigureStillShows: Story = {
  name: "Warehouse · a stray Iklan or Modal figure still shows",
  beforeEach: () =>
    addExpensesForStory([
      row({ id: STRAY_ADS, kind: ExpenseKind.ADS, type: ExpenseType.CONTENT_ENDORSE, amount: 100_000, occurredAt: day(2), note: "Endorse" }),
      row({ id: STRAY_PRIVE, kind: ExpenseKind.OTHER, type: ExpenseType.PRIVE, amount: 50_000, occurredAt: day(2), note: "Prive" }),
    ]),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("expenses-card-ads-value")).toHaveTextContent(formatRupiah(100_000));
    await expect(canvas.getByTestId("expenses-card-capital-value")).toHaveTextContent(formatRupiah(50_000));
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(3_537_500 + 150_000));
  },
};
