import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asPlatformOnly } from "../../../../.storybook/sessionScenario";
import { CURRENT_MONTH, type ExpenseFixture, FIRST_NEW_EXPENSE_ID } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory, expenseScenario } from "../../../../.storybook/expenseStub";
import { openAccountForStory } from "../../../../.storybook/financialAccountStub";
import { pickOption } from "../../../components/chrome/layerStory";
import { PHONE_VIEWPORTS, fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import {
  FinancialAccountProvider,
  FinancialAccountStatus,
  FinancialAccountType,
} from "../../../gen/warehouse/financial_account/v1/financial_account_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";
import { openRincian } from "./kit";

// THE ROOT TEAM'S BIAYA (the-root-team-manages-its-own-and-every-teams-money — its own money, backlog #176): head
// office records its own costs on the same screen a warehouse has, opened by Root — a member of the root team only —
// standing in it, paid from the root team's own account. Its types are a warehouse's: Gaji, Operasional and
// Lainnya with the five of five-types-for-a-warehouses-costs — no Iklan group (so never a shop field) and no Prive /
// Setoran modal (its Setor / Tarik Modal stays on its account page); the month card and the filter draw neither. The
// Administrator, the root team's other role, records and corrects there too.
//
//   Root (1), this month — what these stories add to the stub:
//     #951  Operasional › Sewa tempat  Rp 4.500.000   day 01   paid from BCA Kantor Pusat (1340)
//     #952  Gaji › Gaji pokok          Rp 7.000.000   day 05   paid from BCA Kantor Pusat (1340)
//     month total Rp 11.500.000
//
//   | story                      | what it pins                                                                       |
//   | -------------------------- | ---------------------------------------------------------------------------------- |
//   | Month                      | the list under the root team's name, the month's total, Record offered; no shop    |
//   |                            | line                                                                               |
//   | RecordOffersNoIklan        | the picker: Gaji, Operasional, Lainnya — no Iklan heading or type, no Prive /      |
//   |                            | Setoran; a Sewa tempat saved on the root team from BCA Kantor Pusat with shop 0    |
//   | CardHasNoIklanOrModal      | the month card: Gaji, Operasional, Lainnya — no Iklan group, no Modal at Rp 0      |
//   | FilterHasNoIklanOrCapital  | the filter: no Iklan group or type, no Prive / Setoran modal                       |
//   | TheAdministratorCorrects   | the Administrator records too, and cancels a row — sent as the root team           |
//   | Phone                      | Record as an icon; the folded card has no Iklan group and no Modal                 |

const ROOT_TEAM = 1n;
const BCA_KANTOR_PUSAT = 1340n;

const RENT = 951n;
const SALARY = 952n;

const day = (d: number) => `${CURRENT_MONTH}-${String(d).padStart(2, "0")}`;

function row(extra: Partial<ExpenseFixture> & Pick<ExpenseFixture, "id" | "kind" | "amount" | "occurredAt" | "note">): ExpenseFixture {
  return {
    teamId: ROOT_TEAM,
    shopId: 0n,
    createdBy: 61n,
    createdAtUnix: 1_781_000_000n + extra.id,
    adjustsExpenseId: 0n,
    financeAccountId: BCA_KANTOR_PUSAT,
    ...extra,
  };
}

/** The root team's own bank — the one account its Biaya may pay from — and its month. */
function withHeadOfficeMonth() {
  openAccountForStory({
    id: BCA_KANTOR_PUSAT,
    teamId: ROOT_TEAM,
    type: FinancialAccountType.BANK_ACCOUNT,
    provider: FinancialAccountProvider.BCA,
    status: FinancialAccountStatus.ACTIVE,
    accountNumber: "8800000001",
    name: "BCA Kantor Pusat",
    holderName: "PT Kantor Pusat",
    description: "",
    shopIds: [],
  });
  addExpensesForStory([
    row({ id: RENT, kind: ExpenseKind.OPERATIONAL, type: ExpenseType.RENT, amount: 4_500_000, occurredAt: day(1), note: "Sewa kantor" }),
    row({ id: SALARY, kind: ExpenseKind.PAYROLL, type: ExpenseType.BASIC_SALARY, amount: 7_000_000, occurredAt: day(5), note: "Gaji staf pusat" }),
  ]);
}

/** Root or the Administrator, a member of the root team only, standing in it. */
function inTheRootTeam(role: Role) {
  return () => {
    asPlatformOnly(role, [])();
    asTeam(ROOT_TEAM)();
    withHeadOfficeMonth();
  };
}

const Routed = routedPage([{ path: "/expenses", element: <ExpensesPage /> }], "/expenses");

const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/RootTeam",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  beforeEach: inTheRootTeam(Role.ROOT),
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await canvas.findByTestId(`expense-row-${SALARY}`, {}, { timeout: 4000 });
  return canvas;
}

async function openPicker() {
  await userEvent.click(screen.getByTestId("expense-type-select"));
  await waitFor(() => expect(screen.getByTestId("expense-type-select-rent")).toBeVisible());
}

const NO_IKLAN_OR_CAPITAL = ["adsMarketplace", "contentEndorse", "prive", "capitalDeposit"];

// THE MONTH — head office's costs under the root team's name: the list, the month's total, Record; nothing names a shop.
export const Month: Story = {
  name: "Root team · its month",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByText("Root")).toBeInTheDocument();
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(11_500_000));
    await expect(canvas.getByTestId("open-record-cost")).toBeInTheDocument();
    await expect(canvas.getByTestId(`expense-type-${RENT}`)).toHaveTextContent("Operational › Rent");
    await waitFor(() => expect(canvas.getByTestId(`expense-account-${RENT}`)).toHaveTextContent("BCA Kantor Pusat"), { timeout: 5000 });
    await expect(canvasElement.querySelectorAll('[data-testid^="expense-shop-"]')).toHaveLength(0);
  },
};

// RECORD — a warehouse's types: Gaji, Operasional and Lainnya, no Iklan heading or type, no Prive and no Setoran modal
// (a selling team's alone; the server refuses them). Sewa tempat is saved on the root team from BCA Kantor Pusat — its
// one account, picked for it — with no shop, and lands on the list.
export const RecordOffersNoIklan: Story = {
  name: "Root team · record without Iklan or capital",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("open-record-cost"));
    await screen.findByTestId("submit-cost");
    await openPicker();

    for (const group of [ExpenseKind.PAYROLL, ExpenseKind.OPERATIONAL, ExpenseKind.OTHER]) {
      await expect(screen.getByTestId(`expense-type-select-group-${group}`)).toBeInTheDocument();
    }
    await expect(screen.queryByTestId(`expense-type-select-group-${ExpenseKind.ADS}`)).toBeNull();
    for (const key of NO_IKLAN_OR_CAPITAL) {
      await expect(screen.queryByTestId(`expense-type-select-${key}`)).toBeNull();
    }
    const items = (group: ExpenseKind) =>
      Array.from(screen.getByTestId(`expense-type-select-group-${group}`).querySelectorAll<HTMLElement>("[role=option]")).map(
        (o) => o.dataset.testid?.replace("expense-type-select-", ""),
      );
    await expect(items(ExpenseKind.OTHER)).toEqual(["outsideDebtPaid", "outsideReceivableReceived", "otherOut", "otherIn"]);

    // Picked once the type list takes a click (pickOption): until its layer arms it inherits the record dialog's
    // `pointer-events: none` (#422).
    await pickOption(screen.getByTestId("expense-type-select"), screen.getByTestId("expense-type-select-rent"));
    await waitFor(() => expect(screen.getByTestId("expense-direction")).toBeInTheDocument());
    await expect(screen.queryByTestId("expense-shop-field")).toBeNull();

    await userEvent.type(screen.getByTestId("expense-amount"), "1500000", { delay: 20 });
    await waitFor(() => expect(screen.getByTestId("expense-paid-from")).toHaveValue("BCA Kantor Pusat"));
    await waitFor(() => expect(screen.getByTestId("submit-cost")).toBeEnabled());
    await userEvent.click(screen.getByTestId("submit-cost"));

    await waitFor(() => expect(expenseScenario.lastCreate?.type).toBe(ExpenseType.RENT));
    await expect(expenseScenario.lastCreate?.teamId).toBe(ROOT_TEAM);
    await expect(expenseScenario.lastCreate?.shopId).toBe(0n);
    await expect(expenseScenario.lastCreate?.financeAccountId).toBe(BCA_KANTOR_PUSAT);
    await expect(await canvas.findByTestId(`expense-row-${FIRST_NEW_EXPENSE_ID}`, {}, { timeout: 4000 })).toBeInTheDocument();
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(13_000_000)));
  },
};

// THE MONTH CARD — the groups the root team uses; no Iklan group and no Modal at Rp 0, as a warehouse's. The top line
// keeps Biaya, Uang masuk and the month's total.
export const CardHasNoIklanOrModal: Story = {
  name: "Root team · card without Iklan or Modal",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const key of ["payroll", "operational", "other"]) {
      await expect(canvas.getByTestId(`expenses-card-${key}`)).toBeInTheDocument();
    }
    await expect(canvas.queryByTestId("expenses-card-ads")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-ads-value")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-capital-value")).toBeNull();
    // Total, Biaya and Uang masuk — three, not four; no Toko filter.
    await expect(canvas.getByTestId("expenses-strip-figures").children).toHaveLength(3);
    await expect(canvas.queryByTestId("expenses-filter-shop")).toBeNull();
    const operational = await openRincian(canvasElement, "operational");
    await expect(operational.getByTestId("expenses-total-type-rent")).toHaveTextContent(`Rent${formatRupiah(4_500_000)}`);
  },
};

// THE FILTER — All Gaji, All Operasional and All Lainnya with their types; no Iklan group, none of its types, no Prive
// and no Setoran modal.
export const FilterHasNoIklanOrCapital: Story = {
  name: "Root team · filter without Iklan or capital",
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("expenses-filter-kind"));
    const any = await screen.findByTestId("expenses-filter-kind-any");
    await waitFor(() => expect(any).toBeVisible());

    for (const group of [ExpenseKind.PAYROLL, ExpenseKind.OPERATIONAL, ExpenseKind.OTHER]) {
      await expect(screen.getByTestId(`expenses-filter-kind-group-${group}`)).toBeInTheDocument();
    }
    await expect(screen.getByTestId("expenses-filter-kind-type-rent")).toBeInTheDocument();
    await expect(screen.queryByTestId(`expenses-filter-kind-group-${ExpenseKind.ADS}`)).toBeNull();
    await expect(screen.queryByTestId(`expenses-filter-kind-${ExpenseKind.ADS}`)).toBeNull();
    for (const key of NO_IKLAN_OR_CAPITAL) {
      await expect(screen.queryByTestId(`expenses-filter-kind-type-${key}`)).toBeNull();
    }
  },
};

// THE ADMINISTRATOR — the root team's other role records there too, and cancels a row: the correction goes out as the
// root team.
export const TheAdministratorCorrects: Story = {
  name: "Root team · the Administrator cancels a cost",
  // The meta's root team and month stand; only the person changes.
  beforeEach: asPlatformOnly(Role.ADMINISTRATOR, []),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("open-record-cost")).toBeInTheDocument();

    await userEvent.click(canvas.getByTestId(`expense-actions-${RENT}`));
    const cancel = await screen.findByTestId(`expense-cancel-${RENT}`);
    await waitFor(() => expect(cancel).toBeVisible());
    await userEvent.click(cancel);
    const confirm = await screen.findByRole("alertdialog");
    await userEvent.click(within(confirm).getByRole("button", { name: "Cancel Expense" }));

    await waitFor(() => expect(expenseScenario.lastAdjust?.expenseId).toBe(RENT));
    await expect(expenseScenario.lastAdjust?.amount).toBe(-4_500_000);
    await expect(expenseScenario.lastAdjust?.teamId).toBe(ROOT_TEAM);
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent(formatRupiah(7_000_000)));
  },
};

// A PHONE — Record as its icon; the folded card has no Iklan group and no Modal.
export const Phone: Story = {
  name: "Root team · phone 390",
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(window.innerWidth).toBe(390);

    await expect(canvas.getByTestId("open-record-cost")).toHaveAccessibleName("Record Expense");
    await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
    await waitFor(() => expect(canvas.getByTestId("expenses-card-payroll")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("expenses-card-ads")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-capital-value")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};
