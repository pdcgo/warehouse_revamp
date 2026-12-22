import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../.storybook/pageStory";
import { asAdminTeam, asRole } from "../../../.storybook/sessionScenario";
import { CURRENT_MONTH, EXPENSE_TEAM, QUIET_TEAM } from "../../../.storybook/expenseFixtures";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { formatDayShort, todayWibDateInput } from "../../lib/datetime";
import { monthRange, thisMonth } from "../../lib/period";
import { PHONE_VIEWPORTS } from "../../features/warehouseTransfer/storyPhone";
import { cardValue, lastRead, loaded, routedAt } from "./stories/kit";
import { aWordIsOneRead } from "../../components/chrome/settledSearchStory";
import { expenseClient } from "../../api/clients";

// EXPENSES (BIAYA) — the money a team spent that no order caused (#170), in the LIST SHAPE (the-expenses-list-takes-the-
// list-shape, accepted 2026-12-15): the card strip, the filter bar in the address, the table, the growing pager; Ekspor
// and Catat Biaya in the header. expenseStub.ts plays the server's rules (expense_service/expense_v1); the e2e
// (e2e/financial_account/expense_selling_wants_to_see_a_months_spending.spec.ts) pins the same life against a real database.
// The page's other rules are its parts (stories-are-grouped-by-the-part-of-the-screen): stories/Strip, Filters, Export,
// Phone, Actions, Rows, RowMenu, ExpenseTypes, RecordTypes, Warehouse, RootTeam, RootTeamPick.
//
// Toko Melati (12), signed in as its Owner — this month (expenseFixtures.ts):
//
//   #502  Payroll      Rp 4.000.000   day 05
//   #506    adjustment −Rp 200.000    day 04   ← cancels #505
//   #505  Other        Rp   200.000   day 04   counts for Rp 0 now
//   #504    adjustment +Rp 50.000     day 03   ← corrects #503
//   #503  Operational  Rp   800.000   day 03   counts for Rp 850.000 now
//   #501  Ads          Rp 1.500.000   day 02
//   totals: Ads 1.500.000 · Payroll 4.000.000 · Operational 850.000 → Rp 6.350.000
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | Default                                | opens on this month; newest day first; the strip's figures are the        |
//   |                                        | period's, by group; a day reads short, "5 Nov" — never "2026-11-05"        |
//   | Mobile                                 | a phone's own drawing: one-row header, Record an icon, a block per expense |
//   | ThisMonthIsJakartas                    | "this month" is the WIB month, at a pinned clock across a month and a year |
//   | AnEmptyMonth                           | a team that recorded nothing: the table, the hint, every card Rp 0         |
//   | AMonitorReadsOnly                      | the admin team's monitor reads the period and changes nothing              |
//   | CustomerServiceIsRefused               | money out is not CS's business — the server refuses, the page says so;     |
//   |                                        | no Record, no strip, no table under the refusal                            |
//   | TheListNamesThePayingAccount           | each row names the account that paid; an adjustment its expense's          |
//   | AnOldExpenseHasNoAccount               | an expense made before Paid from says "No account"; its older shop stays   |

const Routed = routedAt("/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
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

// A PHONE GETS ITS OWN DRAWING, not the desktop's columns squeezed:
//   - the header is ONE row — the title, the team, and each action its icon (the-phone-header-is-one-row,
//     a-phone-header-action-is-an-icon); the search and Filter under it, with 📊 beside Filter;
//   - each expense is a BLOCK (a-phone-reads-each-line-as-a-block): the kind and the amount, the day, the note, the
//     corrected net under the amount, the ⋯ at its edge; an adjustment is the same block muted, with no ⋯.
const PHONE = { viewport: { value: "phone390" } };

/** An element's rendered line count, from its height and line-height — 1 means it did not wrap. */
function lines(el: HTMLElement): number {
  const style = getComputedStyle(el);
  const lh = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.5;
  return Math.round(el.getBoundingClientRect().height / lh);
}

// DEFAULT — THIS MONTH: the period opens on this month (the order list's date range, owner A). Newest day first, an
// adjustment just above the expense it corrects; the strip's figures are the whole period's, per group, and Other's
// 200.000 and its cancel net to nothing.
export const Default: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect({ from: lastRead().from, to: lastRead().to }).toEqual(monthRange(CURRENT_MONTH));
    await expect(canvas.getByTestId("expenses-filter-period")).toBeVisible();
    await expect(canvas.getByText("Toko Melati")).toBeInTheDocument();
    await expect(rowOrder(canvas)).toEqual([
      "expense-row-502",
      "expense-row-506",
      "expense-row-505",
      "expense-row-504",
      "expense-row-503",
      "expense-row-501",
    ]);

    const ads = within(canvas.getByTestId("expense-row-501"));
    await expect(ads.getByText("Ads")).toBeInTheDocument();
    await expect(ads.getByText("Shopee ads — week 1")).toBeInTheDocument();
    await expect(ads.getByTestId("expense-amount-501")).toHaveTextContent("Rp 1.500.000");
    // Untouched, it is one line — no "now".
    await expect(ads.queryByTestId("expense-net-501")).toBeNull();
    await expect(within(canvas.getByTestId("expense-row-502")).getByText("Payroll")).toBeInTheDocument();

    await expect(cardValue(canvasElement, "ads")).toHaveTextContent("Rp 1.500.000");
    await expect(canvas.getByTestId("expenses-card-payroll-value")).toHaveTextContent("Rp 4.000.000");
    await expect(canvas.getByTestId("expenses-card-operational-value")).toHaveTextContent("Rp 850.000");
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.350.000");

    // A DAY READS SHORT (a-table-date-is-short-and-every-time-is-wib): "5 Nov", the year only past 6 months —
    // never the RPC's "2026-11-05".
    await expect(canvas.getByTestId("expense-date-502")).toHaveTextContent(/^5 [A-Z][a-z]{2,3}$/);
    await expect(canvas.getByTestId("expense-date-502")).toHaveTextContent(formatDayShort(`${CURRENT_MONTH}-05`));
    await expect(canvas.getByTestId("expenses-table")).not.toHaveTextContent(CURRENT_MONTH);

    // An Owner records.
    await expect(canvas.getByTestId("open-record-cost")).toHaveTextContent("Record Expense");
    await expect(canvas.queryByTestId("expenses-empty")).toBeNull();
  },
};

export const Mobile: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // One header row: the title and the Record icon share it.
    const title = canvas.getByRole("heading", { name: "Expenses" });
    const record = canvas.getByTestId("open-record-cost");
    await expect(record).toHaveAccessibleName("Record Expense");
    await expect(record).not.toHaveTextContent("Record Expense");
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    await expect(Math.abs(centre(title) - centre(record))).toBeLessThan(8);

    // The search and Filter sit under it, 📊 beside them — the strip shut on entering (the-statistics-are-shut-and-read-
    // when-opened; its own stories: stories/Phone).
    const search = canvas.getByTestId("expenses-filter-search");
    await expect(search).toBeVisible();
    await expect(search.getBoundingClientRect().top).toBeGreaterThan(record.getBoundingClientRect().bottom);
    await expect(canvas.getByTestId("expenses-stats-toggle")).toHaveAttribute("aria-expanded", "false");
    await expect(canvas.queryByTestId("expenses-strip")).toBeNull();
    await expect(rowOrder(canvas)).toHaveLength(6);

    // A block, not a table row — and its amount never wraps "Rp" off its figure, nor its day.
    const payroll = canvas.getByTestId("expense-row-502");
    await expect(payroll.tagName).not.toBe("TR");
    await expect(canvas.queryByRole("table")).toBeNull();
    await expect(lines(canvas.getByTestId("expense-amount-502"))).toBe(1);
    await expect(lines(canvas.getByTestId("expense-date-502"))).toBe(1);
    await expect(canvas.getByTestId("expense-date-502")).toHaveTextContent(formatDayShort(`${CURRENT_MONTH}-05`));
    await expect(within(payroll).getByText("Payroll")).toBeInTheDocument();

    // The corrected expense says what it counts for under its amount; its correction is muted, badged, with no ⋯.
    await expect(canvas.getByTestId("expense-net-503")).toHaveTextContent("now Rp 850.000");
    await expect(canvas.getByTestId("expense-adjustment-504")).toBeVisible();
    await expect(canvas.queryByTestId("expense-actions-504")).toBeNull();
    await expect(canvas.getByTestId("expense-actions-503")).toBeVisible();

    // Nothing runs off the side of the phone.
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

// THIS MONTH IS JAKARTA'S (a-table-date-is-short-and-every-time-is-wib): the month the page opens on is the business's,
// the same clock the Record dialog pre-fills its day from — never the browser's. Pinned at the boundaries, where a
// browser on UTC would still read last month for the first seven hours.
export const ThisMonthIsJakartas: Story = {
  play: async ({ canvasElement }) => {
    // 1 Dec 00:30 WIB is still 30 Nov 17:30 in UTC — and already December here.
    await expect(thisMonth(new Date("2026-11-30T17:30:00Z"))).toBe("2026-12");
    // A second before midnight WIB it is still November.
    await expect(thisMonth(new Date("2026-11-30T16:59:59Z"))).toBe("2026-11");
    // New Year: 1 Jan 2027 06:59 WIB is 2026 in UTC.
    await expect(thisMonth(new Date("2026-12-31T23:59:00Z"))).toBe("2027-01");

    // The page opens on it, and it is the month of the day the Record dialog pre-fills.
    await loaded(canvasElement);
    const read = { from: lastRead().from, to: lastRead().to };
    await expect(read).toEqual(monthRange(todayWibDateInput().slice(0, 7)));
    await expect(read).toEqual(monthRange(thisMonth()));
  },
};

// A team that has recorded nothing — the screen as the e2e first opens it: this month, the table, the empty hint, and
// every card at Rp 0 (a kind with nothing is absent from the totals, and reads as 0 on a card).
export const AnEmptyMonth: Story = {
  beforeEach: asTeam(QUIET_TEAM),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("expenses-empty", {}, { timeout: 4000 })).toHaveTextContent(
      "No expenses in this period.",
    );
    await expect(canvas.getByTestId("expenses-table")).toBeVisible();
    await expect({ from: lastRead().from, to: lastRead().to }).toEqual(monthRange(CURRENT_MONTH));
    await expect(canvas.getByText("Toko Kenanga")).toBeInTheDocument();
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 0");
    for (const key of ["ads", "payroll", "operational"]) {
      await expect(cardValue(canvasElement, key)).toHaveTextContent("Rp 0");
    }
    await expect(rowOrder(canvas)).toEqual([]);
  },
};

// THE ADMIN TEAM MONITORS READ-ONLY (the-admin-team-monitors-read-only): the month, its rows and totals — and no Record,
// no row actions.
export const AMonitorReadsOnly: Story = {
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.350.000");
    await expect(canvas.queryByTestId("open-record-cost")).toBeNull();
    await expect(canvasElement.querySelectorAll('[data-testid^="expense-actions-"]')).toHaveLength(0);
  },
};

// Money out is not customer service's business — the list is refused by the server (ExpenseList's policy carries no
// SELLING_CS), and the page shows the refusal rather than an empty month. No expense RPC takes CS (expense.proto), so
// it is offered no Record either — and no empty table or pager sits under the refusal to read as a month with nothing.
export const CustomerServiceIsRefused: Story = {
  beforeEach: asRole(Role.SELLING_CS),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("expenses-error", {}, { timeout: 4000 })).toHaveTextContent(
      "expenses are read by the team's Owner and Admin",
    );
    await expect(canvas.queryByTestId("expenses-empty")).toBeNull();
    await expect(canvas.queryByTestId("expenses-strip")).toBeNull();
    await expect(canvas.queryByTestId("open-record-cost")).toBeNull();
    await expect(canvas.queryByTestId("expenses-table")).toBeNull();
    await expect(canvasElement.querySelectorAll('[data-testid^="expense-actions-"]')).toHaveLength(0);
  },
};

// THE LIST NAMES THE PAYING ACCOUNT (an-expense-must-name-the-account-that-paid): its own column, by name — the accounts'
// read, not the id. An adjustment names its expense's account, where it posts (a-correction-follows-the-expenses-account).
export const TheListNamesThePayingAccount: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("expenses-table")).getByRole("columnheader", { name: /Paid from/ })).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("expense-account-501")).toHaveTextContent("BCA Operasional"));
    await expect(canvas.getByTestId("expense-account-503")).toHaveTextContent("ShopeePay Melati");
    await expect(canvas.getByTestId("expense-account-504")).toHaveTextContent("ShopeePay Melati");
    await expect(canvas.getByTestId("expense-account-505")).toHaveTextContent("BCA Operasional");
    await expect(canvas.getByTestId("expense-account-506")).toHaveTextContent("BCA Operasional");
    // An Ads row names its shop under the kind.
    await waitFor(() => expect(canvas.getByTestId("expense-shop-501")).toHaveTextContent("Melati Official"));
  },
};

// AN OLD EXPENSE — #502, recorded before Paid from — names no account and says so, muted; nothing is guessed for it.
// It also names a shop on a Payroll, from before a shop was for ads only, and keeps showing it.
export const AnOldExpenseHasNoAccount: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("expense-account-502")).toHaveTextContent("No account");
    await expect(canvas.getByTestId("expense-account-502")).toHaveAttribute("data-account-id", "0");
    await waitFor(() => expect(canvas.getByTestId("expense-shop-502")).toHaveTextContent("Melati Store"));
    await expect(canvas.getByTestId("expense-amount-502")).toHaveTextContent("Rp 4.000.000");
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "expenses-filter-search",
      strip: "expenses-filter-bar",
      word: "payr",
      reads: [[expenseClient, "expenseList"]],
    });
  },
};
