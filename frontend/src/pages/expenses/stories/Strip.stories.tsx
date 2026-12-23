import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { CURRENT_MONTH, EXPENSE_TEAM, SHOPEEPAY_MELATI } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory } from "../../../../.storybook/expenseStub";
import { MONTH, onTheKitsToday, withTypedExpenses } from "../../../features/expense/expenseTypesStoryKit";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import {
  WAREHOUSE,
  cardValue,
  closeRincian,
  inTheFrame,
  lastRead,
  listReads,
  loaded,
  openRincian,
  pickJenis,
  routedAt,
  rowIds,
  withTheBook,
  withTheWarehouseBook,
} from "./kit";

// BIAYA'S CARD STRIP (the page's part *Strip*; the-expenses-list-takes-the-list-shape, the accept's rows 2–5 and its two
// fixes): **Total · Biaya · Uang masuk · Modal**, then one card per group the team may use — the server's figures over
// every filter but Jenis. THE CARDS ARE READ-ONLY (picture 12, *a card is not a control*): Jenis is the one door to a
// group. A group's types are its **Rincian ›** (a-breakdown-opens-from-rincian) — the lines the month card drew under it,
// with their test ids — which is what keeps acceptance 56 (*each type's total shown*) true.
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | SellingTeamCards                       | a selling team: the four figures, then Iklan · Gaji · Operasional ·        |
//   |                                        | Lainnya, each its server figure; *Tanpa jenis* the quiet line; desktop    |
//   |                                        | reads ask for the totals                                                   |
//   | TheCardsAreReadOnly                    | a click on a group card changes nothing — rows, address, reads             |
//   | RincianShowsEachTypesTotal             | acceptance 56: electricity and internet → Operasional's Rincian, each     |
//   |                                        | type's figure, its *Tanpa jenis* part, the group's figure                  |
//   | RincianSignsMoneyIn                    | money in is minus in its Rincian, capital marked                           |
//   | NoRincianWithNoLines                   | a group whose types all net to nothing carries no Rincian                  |
//   | TheCardsIgnoreJenis                    | Jenis narrows the rows, not the cards                                      |
//   | TheCardsFollowEveryOtherFilter         | the account that paid moves the cards                                      |
//   | AWarehousesStrip                       | a warehouse: no Iklan, no Modal, no Toko; its stock loss a card            |
//   | BesideTheSidebar                       | the whole screen beside the open sidebar at the app's width                |

const Routed = routedAt("/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Strip",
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

/** The typed month on the stub, with the clock held on the kit's day. */
const theTypedMonth = () => {
  const realClock = onTheKitsToday();
  withTypedExpenses();

  return realClock;
};

// A SELLING TEAM'S CARDS — the typed month: the four figures, each group its figure, a group's rows from before the types
// its quiet line (*No type*). A desktop asks for the strip's figures with its read.
export const SellingTeamCards: Story = {
  beforeEach: theTypedMonth,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(cardValue(canvasElement, "total")).toHaveTextContent(rp(MONTH.total));
    await expect(cardValue(canvasElement, "spending")).toHaveTextContent(rp(MONTH.spending));
    await expect(cardValue(canvasElement, "money-in")).toHaveTextContent(rp(-MONTH.moneyIn));
    await expect(cardValue(canvasElement, "capital")).toHaveTextContent(rp(MONTH.capital));
    await expect(cardValue(canvasElement, "ads")).toHaveTextContent(rp(MONTH.ads));
    await expect(cardValue(canvasElement, "payroll")).toHaveTextContent(rp(MONTH.payroll));
    await expect(cardValue(canvasElement, "operational")).toHaveTextContent(rp(MONTH.operational));
    await expect(cardValue(canvasElement, "other")).toHaveTextContent(rp(MONTH.other));
    await expect(canvas.getByTestId("expenses-card-payroll")).toHaveTextContent(`No type ${rp(4_000_000)}`);
    await expect(lastRead().skipTotals).toBe(false);
  },
};

// THE CARDS ARE READ-ONLY (the accept, picture 12): a click on a group card narrows nothing — the same rows, the same
// address, no new read. Only its *Details* word is pressed.
export const TheCardsAreReadOnly: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rows = rowIds(canvasElement);
    const reads = listReads().length;
    const address = canvas.getByTestId("location-search").textContent;

    const card = canvas.getByTestId("expenses-card-payroll");
    await expect(card.tagName).toBe("DIV");
    await expect(card).not.toHaveAttribute("aria-pressed");
    await userEvent.click(card);

    await expect(screen.queryByTestId("expenses-breakdown")).toBeNull();
    await expect(rowIds(canvasElement)).toEqual(rows);
    await expect(canvas.getByTestId("location-search").textContent).toBe(address);
    await expect(listReads().length).toBe(reads);
    await expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeDisabled();
  },
};

// ACCEPTANCE 56 (docs/acceptances/financial_account/expense.md): electricity and internet recorded → Biaya → each type's
// total shown — in Operasional's Rincian, beside the group's rows from before the types, and the group's figure.
export const RincianShowsEachTypesTotal: Story = {
  beforeEach: () => {
    addExpensesForStory([given(9_721n, ExpenseType.ELECTRICITY, 200_000, "PLN"), given(9_722n, ExpenseType.INTERNET, 300_000, "data package")]);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-9722");
    await waitFor(() => expect(canvas.getByTestId("expenses-card-operational-detail")).toBeVisible());

    const rincian = await openRincian(canvasElement, "operational");
    await expect(rincian.getByTestId("expenses-total-type-electricity")).toHaveTextContent(`Electricity · water${rp(200_000)}`);
    await expect(rincian.getByTestId("expenses-total-type-internet")).toHaveTextContent(`Internet · data package${rp(300_000)}`);
    // #503 and its correction, from before the types.
    await expect(rincian.getByTestId(`expenses-total-type-none-${ExpenseKind.OPERATIONAL}`)).toHaveTextContent(`No type${rp(850_000)}`);
    await expect(rincian.getByTestId("expenses-breakdown-total")).toHaveTextContent(rp(1_350_000));
    await expect(screen.getByTestId("expenses-breakdown")).toHaveTextContent("Operational");
    await closeRincian();
  },
};

/** A typed row on Toko Melati, this month's 1st. */
function given(id: bigint, type: ExpenseType, amount: number, note: string) {
  return {
    id,
    teamId: EXPENSE_TEAM,
    shopId: 0n,
    kind: ExpenseKind.OPERATIONAL,
    type,
    amount,
    occurredAt: `${CURRENT_MONTH}-01`,
    note,
    createdBy: 61n,
    createdAtUnix: 1_781_000_000n + id,
    adjustsExpenseId: 0n,
    financeAccountId: 0n,
  };
}

// MONEY IN IS MINUS in its group's Rincian, in the success tone; capital carries its mark (the month card's rule).
export const RincianSignsMoneyIn: Story = {
  beforeEach: theTypedMonth,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const other = await openRincian(canvasElement, "other");
    await expect(other.getByTestId("expenses-total-type-outsideReceivableReceived")).toHaveTextContent(rp(-350_000));
    await expect(other.getByTestId("expenses-total-type-prive")).toHaveTextContent(`Capital${rp(2_000_000)}`);
    await expect(other.getByTestId("expenses-breakdown-total")).toHaveTextContent(rp(MONTH.other));
  },
};

// NO LINES, NO RINCIAN — Lainnya's old row and its cancel net to nothing: no line, so no word to press.
export const NoRincianWithNoLines: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(cardValue(canvasElement, "other")).toHaveTextContent(rp(0));
    await expect(canvas.queryByTestId("expenses-card-other-detail")).toBeNull();
    await expect(canvas.getByTestId("expenses-card-payroll-detail")).toBeVisible();
  },
};

// JENIS NARROWS THE ROWS, NOT THE CARDS (the accept's row 5): Gaji picked — the table Gaji only, every card as before.
export const TheCardsIgnoreJenis: Story = {
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await pickJenis(canvasElement, `expenses-filter-kind-${ExpenseKind.PAYROLL}`);

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["502"]));
    await expect(cardValue(canvasElement, "total")).toHaveTextContent(rp(6_350_000));
    await expect(cardValue(canvasElement, "operational")).toHaveTextContent(rp(850_000));
    await expect(cardValue(canvasElement, "ads")).toHaveTextContent(rp(1_500_000));
  },
};

// EVERY OTHER FILTER MOVES THE CARDS — paid from ShopeePay Melati: only Operasional is left.
export const TheCardsFollowEveryOtherFilter: Story = {
  render: () => {
    const At = routedAt(`/expenses?account=${SHOPEEPAY_MELATI}`);
    return <At />;
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["504", "503"]), { timeout: 5000 });
    await expect(cardValue(canvasElement, "total")).toHaveTextContent(rp(850_000));
    await expect(cardValue(canvasElement, "payroll")).toHaveTextContent(rp(0));
    await expect(cardValue(canvasElement, "ads")).toHaveTextContent(rp(0));
  },
};

// A WAREHOUSE — Gaji, Operasional, Lainnya and its stock loss; no Iklan, no Modal, no Toko. Its strip's figures as its
// rows add up.
export const AWarehousesStrip: Story = {
  render: () => {
    const At = inTheFrame("/expenses");
    return <At />;
  },
  beforeEach: () => {
    asTeam(WAREHOUSE)();
    asRole(Role.WAREHOUSE_OWNER)();
    withTheWarehouseBook();
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-903");
    await expect(rowIds(canvasElement)).toEqual(["903", "902", "901"]);
    await expect(canvas.queryByTestId("expenses-card-ads")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-capital")).toBeNull();
    await expect(canvas.queryByTestId("expenses-filter-shop")).toBeNull();
    await expect(cardValue(canvasElement, "stock-loss")).toHaveTextContent(rp(87_500));
    await expect(cardValue(canvasElement, "total")).toHaveTextContent(rp(3_000_000 + 450_000 + 87_500));
    // Stock loss has no types: no Rincian.
    await expect(canvas.queryByTestId("expenses-card-stock-loss-detail")).toBeNull();
  },
};

// BESIDE THE SIDEBAR — the whole screen in the app's frame at its width (the accept's picture 01): a second page of the
// month, nothing runs past the page.
export const BesideTheSidebar: Story = {
  render: () => {
    const At = inTheFrame("/expenses");
    return <At />;
  },
  beforeEach: () => {
    const realClock = onTheKitsToday();
    withTheBook();

    return realClock;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(cardValue(canvasElement, "total")).toBeVisible(), { timeout: 6000 });
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(20));
    await expect(canvas.getByTestId("expenses-pager-next")).toBeVisible();
    const page = canvas.getByTestId("expenses-page");
    await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth);
  },
};
