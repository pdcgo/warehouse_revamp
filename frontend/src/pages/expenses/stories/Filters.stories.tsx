import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { account } from "../../../../.storybook/financialAccountFixtures";
import { CURRENT_MONTH, EMPTY_MONTH, EXPENSE_TEAM, LAST_MONTH, SHOPEEPAY_MELATI } from "../../../../.storybook/expenseFixtures";
import { onTheKitsToday } from "../../../features/expense/expenseTypesStoryKit";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { formatRupiah } from "../../../lib/money";
import { monthRange } from "../../../lib/period";
import { userEvent } from "../../../lib/userEventStory";
import { cardValue, lastRead, loaded, pickJenis, routedAt, rowIds, withTheBook } from "./kit";

// BIAYA'S FILTER BAR (the page's part *Filters*; the-expenses-list-takes-the-list-shape, the accept's rows 6–15): the
// search · the period (the order list's date range, opening on this month) · Jenis · Dibayar dari · Toko · Reset — each
// in the address, each sent to ExpenseList as its own field, any change back to page 1. The cards count every filter
// but Jenis (row 5). An old `?month=` link (Laporan Keuangan's *Buka Biaya*) opens that month.
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | AnotherMonth                           | the period is the address's; last month shows only its own; an empty one   |
//   |                                        | none                                                                       |
//   | FilterByKind                           | Jenis narrows the ROWS and lives in the address; the cards keep every      |
//   |                                        | group's figure (they count every filter but Jenis)                         |
//   | TheBarReadsInOrder                     | search · period · Jenis · Dibayar dari · Toko · Reset; no Ekspor in it    |
//   | EachFilterSendsItsField                | the address's filters each reach ExpenseList as their own field           |
//   | PickingAnAccountSendsIt                | Dibayar dari picked from its list (archived accounts offered, marked): the |
//   |                                        | read names the account, page 1                                             |
//   | TypingASearchSendsIt                   | words typed in the search reach the read, and the address                  |
//   | ACorrectionComesWithItsExpense         | Dibayar dari + a note search: the expense found with its correction, the   |
//   |                                        | cards follow                                                               |
//   | ResetPutsItBack                        | Reset: every filter and the period back at once; off again                 |
//   | AnOldMonthLinkOpensThatMonth           | `?month=` opens that month; a period picked after drops it from the address |
//   | PickingAPeriod                         | a quick range from the picker: `?range=` in the address, Reset on          |
//   | AnEmptyPeriodSaysSo                    | nothing in the period: its own words, every card Rp 0, the pager stays     |
//   | NothingMatchesSaysSo                   | a filter matching nothing: the filter's words, not the period's            |

// The team's archived account (financialAccountFixtures: BNI Lama, closed at zero).
const BNI_LAMA = account("BNI Lama").id;

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);
const rp = (n: number) => formatRupiah(n);

const Routed = routedAt("/expenses");
const AtFilters = routedAt(`/expenses?account=${SHOPEEPAY_MELATI}&q=electricity`);
const AtEveryFilter = routedAt(
  `/expenses?account=${SHOPEEPAY_MELATI}&q=ads&shop=22&kind=${ExpenseKind.ADS}&type=${ExpenseType.ADS_MARKETPLACE}`,
);
const AtLastMonth = routedAt(`/expenses?month=${LAST_MONTH}`);
const AtAnEmptyRange = routedAt("/expenses?range=2020-01-01..2020-01-31");
const AtNothingMatching = routedAt("/expenses?q=no-such-words");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Filters",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const rowOrder = (canvas: ReturnType<typeof within>) =>
  within(canvas.getByTestId("expenses-table"))
    .queryAllByTestId(/^expense-row-\d+$/)
    .map((el) => el.dataset.testid);

// THE BAR READS IN ORDER (the accept's row 6): the search fills it, then the period, Jenis, Dibayar dari, Toko and Reset
// — Reset there from the start, off while nothing narrows; no Ekspor in it (the header's).
export const TheBarReadsInOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const bar = canvas.getByTestId("expenses-filter-bar");
    const order = ["expenses-filter-search", "expenses-filter-period", "expenses-filter-kind", "expenses-filter-account", "expenses-filter-shop", "expenses-filter-bar-clear"];
    const nodes = order.map((id) => within(bar).getByTestId(id));
    for (let i = 1; i < nodes.length; i++) {
      await expect(nodes[i - 1]!.compareDocumentPosition(nodes[i]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await expect(within(bar).getByTestId("expenses-filter-bar-clear")).toBeDisabled();
    await expect(within(bar).queryByTestId("expenses-export")).toBeNull();
  },
};

// EACH FILTER SENDS ITS FIELD — the address's account, words, shop, group and type, each in ExpenseList's filter; the
// period this month's; page 1.
export const EachFilterSendsItsField: Story = {
  render: () => <AtEveryFilter />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeEnabled(), { timeout: 5000 });
    await waitFor(() => expect(lastRead().search).toBe("ads"));

    const read = lastRead();
    await expect(read.financeAccountId).toBe(SHOPEEPAY_MELATI);
    await expect(read.shopId).toBe(22n);
    await expect(read.kind).toBe(ExpenseKind.ADS);
    await expect(read.type).toBe(ExpenseType.ADS_MARKETPLACE);
    await expect({ from: read.from, to: read.to }).toEqual(monthRange(CURRENT_MONTH));
    await expect(read.page).toBe(1);
    // A desktop asks for the strip's figures with every read.
    await expect(read.skipTotals).toBe(false);
  },
};

// DIBAYAR DARI picked from its list — the team's accounts, the ARCHIVED ones too, marked (the accept's README row 11:
// an old expense may be paid from one): the read names the account, the address keeps it.
export const PickingAnAccountSendsIt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("expenses-filter-account"));
    const option = await screen.findByTestId(`expenses-filter-account-option-${SHOPEEPAY_MELATI}`);
    await waitFor(() => expect(option).toBeVisible());
    // BNI Lama is archived (closed at zero in August) — offered here, marked; never in a form's Paid from.
    await waitFor(() => expect(screen.getByTestId(`expenses-filter-account-option-${BNI_LAMA}`)).toBeVisible());
    await expect(screen.getByTestId(`expenses-filter-account-archived-${BNI_LAMA}`)).toBeVisible();
    await expect(screen.queryByTestId(`expenses-filter-account-archived-${SHOPEEPAY_MELATI}`)).toBeNull();
    await userEvent.click(option);

    await waitFor(() => expect(lastRead().financeAccountId).toBe(SHOPEEPAY_MELATI));
    await expect(lastRead().page).toBe(1);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`account=${SHOPEEPAY_MELATI}`));
    // #503 and its correction #504 were paid from ShopeePay Melati.
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["504", "503"]));
  },
};

// THE SEARCH — words typed (pasted whole: the box answers a beat behind) reach the read and the address.
export const TypingASearchSendsIt: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("expenses-filter-search"));
    await userEvent.paste("lunch");
    await waitFor(() => expect(lastRead().search).toBe("lunch"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("q=lunch"));
    // #505 Team lunch and the cancel #506 that corrects it — found together.
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["506", "505"]));
  },
};

// FILTERS APPLIED — paid from ShopeePay Melati, *electricity* in the note: the expense comes with its correction (whose
// own note says nothing of electricity), and the cards follow — they count every filter but Jenis.
export const ACorrectionComesWithItsExpense: Story = {
  render: () => <AtFilters />,
  beforeEach: () => {
    const realClock = onTheKitsToday();
    withTheBook();

    return realClock;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    // #515 the token, #503 Electricity and its correction #504.
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["515", "504", "503"]), { timeout: 5000 });
    await waitFor(() => expect(cardValue(canvasElement, "operational")).toHaveTextContent(rp(850_000 + 255_000)));
    await expect(cardValue(canvasElement, "payroll")).toHaveTextContent(rp(0));
    await expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeEnabled();
  },
};

// RESET — everything back at once: the month, every row, Reset off, a bare address.
export const ResetPutsItBack: Story = {
  render: () => <AtFilters />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(2), { timeout: 5000 });
    await userEvent.click(canvas.getByTestId("expenses-filter-bar-clear"));
    await waitFor(() => expect(rowIds(canvasElement)).toHaveLength(6));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(/^$/));
    await expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeDisabled();
    await expect(lastRead().financeAccountId).toBe(0n);
    await expect(lastRead().search).toBe("");
  },
};

// AN OLD LINK — `?month=` (Laporan Keuangan's *Buka Biaya*) opens that month in the range; a period picked afterwards
// writes `?range=` and drops the month, so the address never holds two periods that disagree.
export const AnOldMonthLinkOpensThatMonth: Story = {
  render: () => <AtLastMonth />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-481");
    await expect(rowOrder(canvas)).toEqual(["expense-row-480", "expense-row-481"]);
    await expect({ from: lastRead().from, to: lastRead().to }).toEqual(monthRange(LAST_MONTH));

    await userEvent.click(canvas.getByTestId("expenses-filter-period"));
    const quick = await screen.findByTestId("expenses-filter-period-quick-7");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("range=7d"));
    await expect(canvas.getByTestId("location-search")).not.toHaveTextContent("month=");
  },
};

// PICKING A PERIOD — *7 hari terakhir* from the picker: page 1, the window in the address, Reset on.
export const PickingAPeriod: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await userEvent.click(canvas.getByTestId("expenses-filter-period"));
    const quick = await screen.findByTestId("expenses-filter-period-quick-7");
    await waitFor(() => expect(quick).toBeVisible());
    await userEvent.click(quick);
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("range=7d"));
    await expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeEnabled();
    await expect(lastRead().page).toBe(1);
  },
};

// AN EMPTY PERIOD — January 2020: the period's empty words, every card Rp 0, the pager still there.
export const AnEmptyPeriodSaysSo: Story = {
  render: () => <AtAnEmptyRange />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("expenses-empty", {}, { timeout: 5000 })).toHaveTextContent(tr("expenses.shape.empty"));
    await waitFor(() => expect(cardValue(canvasElement, "total")).toHaveTextContent(rp(0)));
    await expect(rowIds(canvasElement)).toHaveLength(0);
    await expect(canvas.getByTestId("expenses-pager")).toBeVisible();
  },
};

// NOTHING MATCHES — a search that finds nothing says it is the FILTER, not the period.
export const NothingMatchesSaysSo: Story = {
  render: () => <AtNothingMatching />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByTestId("expenses-empty", {}, { timeout: 5000 })).toHaveTextContent(
      tr("expenses.shape.emptyFiltered"),
    );
    await expect(canvas.getByTestId("expenses-filter-bar-clear")).toBeEnabled();
  },
};

// AN EMPTY MONTH IN THE ADDRESS, as before: a month with nothing recorded shows nothing (EMPTY_MONTH).
const AtTheEmptyMonth = routedAt(`/expenses?month=${EMPTY_MONTH}`);

// THE PERIOD IS THE ADDRESS'S (a-lists-filters-live-in-the-url) — an old `?month=` link here. Last month shows only its
// own two rows and figures.
export const AnotherMonth: Story = {
  render: () => <AtLastMonth />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-481");

    await expect(rowOrder(canvas)).toEqual(["expense-row-480", "expense-row-481"]);
    await waitFor(() => expect(cardValue(canvasElement, "total")).toHaveTextContent("Rp 4.250.000"));
    await expect(cardValue(canvasElement, "ads")).toHaveTextContent("Rp 0");
    await expect(canvas.getByTestId("location-search")).toHaveTextContent(`month=${LAST_MONTH}`);
  },
};

// …and a month nothing was recorded in shows none — which is what makes the period real rather than decorative.
export const AnotherMonthEmpty: Story = {
  render: () => <AtTheEmptyMonth />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("expenses-empty")).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(cardValue(canvasElement, "total")).toHaveTextContent("Rp 0"));
    await expect({ from: lastRead().from, to: lastRead().to }).toEqual(monthRange(EMPTY_MONTH));
  },
};

// Jenis narrows the ROWS — an adjustment carries its expense's kind, so the Operational correction comes with it — and
// lives in the address. The cards no longer follow it: they count every filter but Jenis (the-expenses-list-takes-the-
// list-shape, the accept's row 5; the month card's "the kind narrows the totals" is withdrawn with the card).
export const FilterByKind: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pickJenis(canvasElement, `expenses-filter-kind-${ExpenseKind.OPERATIONAL}`);

    await waitFor(() => expect(rowOrder(canvas)).toEqual(["expense-row-504", "expense-row-503"]));
    await expect(lastRead().kind).toBe(ExpenseKind.OPERATIONAL);
    // The cards count every filter but Jenis (the accept's row 5) — every group keeps its figure while one is chosen.
    await expect(cardValue(canvasElement, "total")).toHaveTextContent("Rp 6.350.000");
    await expect(cardValue(canvasElement, "payroll")).toHaveTextContent("Rp 4.000.000");
    await expect(cardValue(canvasElement, "operational")).toHaveTextContent("Rp 850.000");
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent(`kind=${ExpenseKind.OPERATIONAL}`));
  },
};
