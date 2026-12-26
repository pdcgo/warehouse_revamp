import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { EXPENSE_TEAM, QUIET_TEAM } from "../../../../.storybook/expenseFixtures";
import { openRowSheet } from "../../../components/chrome/rowMenuStory";
import { PHONE_VIEWPORTS, fitsTheScreen } from "../../../features/warehouseTransfer/storyPhone";
import { ExpenseKind } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatRupiah } from "../../../lib/money";
import { userEvent } from "../../../lib/userEventStory";
import { cardValue, lastRead, listReads, loaded, onAPhone, openRincian } from "./kit";

// BIAYA ON A PHONE (the page's part *Phone*) — the accept's phone (the-expenses-list-takes-the-list-shape, owner "A"
// 2026-12-15): the one-row header with Ekspor and + as icons; the search, Filter and 📊 in one row; the STRIP SHUT behind
// 📊 on every visit (a-statistics-button-ends-the-tab-row) and its figures NOT EVEN ASKED for until it is opened
// (the-statistics-are-shut-and-read-when-opened) — the list's read carries `skipTotals` while shut, the same read asks
// with its totals once open; each expense still a block.
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | TheFilterSheet                         | the period, Jenis, Dibayar dari, Toko in the sheet; Reset at its foot     |
//   | TheStripOnAPhone                       | opened, its cards two by two, Total beside Spending; nothing runs off     |
//   | TheStatisticsAreShutOnEntering         | 📊 shut, no strip; every read so far asked with skipTotals                 |
//   | OpenedTheStatisticsAreRead             | 📊 opened: ONE more read, with totals; the strip's shape, then its figures |
//   | AFilterWhileOpenRereadsWithTotals      | a search while open: the read carries the words AND asks for the totals    |
//   | ShutAgainNoTotalsAreAsked              | 📊 shut again: the next filter's read skips the totals                     |
//   | RincianIsASheet                        | a group's Rincian opens as a bottom sheet with its types                   |
//   | EksporIsAnIconInTheHeader              | Ekspor and + share the title's row, each an icon                           |
//   | PhoneRowActions                        | a phone block's ⋯ holds Adjust and Cancel                                  |
//   | PhoneEmptyMonth                        | a phone, a team that recorded nothing: the hint, every card Rp 0           |
//   | TheListNamesThePayingAccountOnAPhone   | each block names its account on the day's line                             |

const Routed = onAPhone("/expenses");
const PHONE = { viewport: { value: "phone390" } };

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Phone",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true, viewport: { options: PHONE_VIEWPORTS } },
  globals: PHONE,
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

/** Open the phone's 📊 and wait for its strip's figures. */
async function openTheStatistics(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
  await waitFor(() => expect(canvas.getByTestId("expenses-card-total")).toBeVisible(), { timeout: 5000 });
}

/** Open a row's menu and wait for it — a phone block's ⋯ opens a bottom sheet. */
async function openActions(canvas: ReturnType<typeof within>, id: string) {
  await openRowSheet(canvas.getByTestId(`expense-actions-${id}`), `expense-menu-${id}`);
  const adjust = await screen.findByTestId(`expense-adjust-${id}`);
  await waitFor(() => expect(adjust).toBeVisible());
}

// THE FILTER SHEET (a-phone-filters-from-a-sheet): the period, Jenis, Dibayar dari and Toko, each full width; Reset at its
// foot, off while nothing narrows. Ekspor is not in it — it is the header's (the accept's fix 2).
export const TheFilterSheet: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("expenses-filter-period")).toBeNull();

    await userEvent.click(canvas.getByTestId("expenses-filter-bar-open"));
    const sheet = await screen.findByTestId("expenses-filter-bar-sheet");
    await waitFor(() => expect(sheet).toBeVisible());
    for (const id of ["expenses-filter-period", "expenses-filter-kind", "expenses-filter-account", "expenses-filter-shop"]) {
      await expect(within(sheet).getByTestId(id)).toBeVisible();
    }
    await expect(within(sheet).queryByTestId("expenses-export")).toBeNull();
    await expect(within(sheet).getByTestId("expenses-filter-bar-clear")).toBeDisabled();
  },
};

// THE STRIP ON A PHONE, opened — an even number of cards, two by two (an-odd-strip-stands-its-lead-tall).
export const TheStripOnAPhone: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openTheStatistics(canvasElement);

    const total = canvas.getByTestId("expenses-card-total").getBoundingClientRect();
    const spending = canvas.getByTestId("expenses-card-spending").getBoundingClientRect();
    await expect(Math.abs(total.width - spending.width)).toBeLessThan(2);
    await expect(Math.abs(total.top - spending.top)).toBeLessThan(2);
    await fitsTheScreen(canvasElement);
  },
};

// THE STATISTICS ARE SHUT ON ENTERING (the-statistics-are-shut-and-read-when-opened): 📊 beside Filter, shut; no strip, no
// card; and the list's every read so far asked with `skipTotals` — nothing the strip would show was read.
export const TheStatisticsAreShutOnEntering: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const toggle = canvas.getByTestId("expenses-stats-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(within(canvas.getByTestId("expenses-filter-bar")).getByTestId("expenses-stats-toggle")).toBe(toggle);
    await expect(canvas.queryByTestId("expenses-strip")).toBeNull();
    await expect(canvas.queryByTestId("expenses-card-total")).toBeNull();
    await expect(listReads().length).toBeGreaterThan(0);
    for (const read of listReads()) await expect(read.skipTotals).toBe(true);
  },
};

// OPENED, THE STATISTICS ARE READ — the same read asked again WITH its totals: one more call, not a second read beside
// it. The strip shows its shape until they land, then the period's figures.
export const OpenedTheStatisticsAreRead: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const before = listReads().length;

    await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
    await expect(canvas.getByTestId("expenses-stats-toggle")).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total")).toBeVisible(), { timeout: 5000 });
    await expect(cardValue(canvasElement, "total")).toHaveTextContent(formatRupiah(6_350_000));
    await expect(listReads().length).toBe(before + 1);
    await expect(lastRead().skipTotals).toBe(false);
    // The rows stay as they were.
    await expect(canvas.getByTestId("expense-row-502")).toBeVisible();
  },
};

// A FILTER WHILE OPEN re-reads with the totals: the strip follows every filter.
export const AFilterWhileOpenRereadsWithTotals: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openTheStatistics(canvasElement);

    await userEvent.click(canvas.getByTestId("expenses-filter-search"));
    await userEvent.paste("electricity");
    await waitFor(() => expect(lastRead().search).toBe("electricity"));
    await expect(lastRead().skipTotals).toBe(false);
    // #503 Electricity and its correction #504: the strip counts the expense with its correction.
    await waitFor(() => expect(cardValue(canvasElement, "total")).toHaveTextContent(formatRupiah(850_000)));
  },
};

// SHUT AGAIN, the strip is gone, and the next filter's read skips the totals once more.
export const ShutAgainNoTotalsAreAsked: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await openTheStatistics(canvasElement);
    await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
    await waitFor(() => expect(canvas.queryByTestId("expenses-strip")).toBeNull());

    await userEvent.click(canvas.getByTestId("expenses-filter-search"));
    await userEvent.paste("lunch");
    await waitFor(() => expect(lastRead().search).toBe("lunch"));
    await expect(lastRead().skipTotals).toBe(true);
  },
};

// RINCIAN ON A PHONE is a bottom sheet (a-breakdown-opens-from-rincian): Operasional's lines — #503, from before the
// types, with its correction: its *No type* part, as the month card drew it.
export const RincianIsASheet: Story = {
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    await openTheStatistics(canvasElement);

    const sheet = await openRincian(canvasElement, "operational");
    await expect(sheet.getByTestId(`expenses-total-type-none-${ExpenseKind.OPERATIONAL}`)).toHaveTextContent(formatRupiah(850_000));
    await expect(sheet.getByTestId("expenses-breakdown-total")).toHaveTextContent(formatRupiah(850_000));
    // A sheet: it spans the screen's width at its foot.
    const rect = screen.getByTestId("expenses-breakdown").getBoundingClientRect();
    await expect(rect.width).toBeGreaterThan(window.innerWidth - 2);
  },
};

// EKSPOR IS AN ICON IN THE HEADER (a-phone-header-action-is-an-icon), beside + — both on the title's row; not in the sheet.
export const EksporIsAnIconInTheHeader: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const exporter = canvas.getByTestId("expenses-export");
    const record = canvas.getByTestId("open-record-cost");
    await expect(exporter).toHaveAccessibleName("Export");
    await expect(exporter).not.toHaveTextContent("Export");
    const centre = (el: HTMLElement) => {
      const r = el.getBoundingClientRect();
      return r.top + r.height / 2;
    };
    await expect(Math.abs(centre(exporter) - centre(canvas.getByRole("heading", { name: "Expenses" })))).toBeLessThan(8);
    await expect(Math.abs(centre(exporter) - centre(record))).toBeLessThan(2);
    await expect(within(canvas.getByTestId("expenses-filter-bar")).queryByTestId("expenses-export")).toBeNull();
    await fitsTheScreen(canvasElement);
  },
};

// A phone block's ⋯ holds the row's two actions, each with its name — and Cancel opens the same confirm.
export const PhoneRowActions: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openActions(canvas, "503");
    await expect(screen.getByTestId("expense-adjust-503")).toHaveTextContent("Adjust");
    await expect(screen.getByTestId("expense-cancel-503")).toHaveTextContent("Cancel Expense");
  },
};

// A phone, a team that recorded nothing: the one-row header, every total Rp 0, the hint — and no blocks.
export const PhoneEmptyMonth: Story = {
  globals: PHONE,
  beforeEach: asTeam(QUIET_TEAM),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("expenses-empty", {}, { timeout: 4000 })).toHaveTextContent(
      "No expenses in this period.",
    );
    await userEvent.click(canvas.getByTestId("expenses-stats-toggle"));
    await waitFor(() => expect(cardValue(canvasElement, "total")).toHaveTextContent("Rp 0"), { timeout: 5000 });
    await expect(canvas.getByTestId("open-record-cost")).toBeVisible();
    await expect(rowOrder(canvas)).toEqual([]);
  },
};

// The same on a phone: each block names its account on the day's line.
export const TheListNamesThePayingAccountOnAPhone: Story = {
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() =>
      expect(within(canvas.getByTestId("expense-row-501")).getByTestId("expense-account-501")).toHaveTextContent(
        "BCA Operasional",
      ),
    );
    await expect(within(canvas.getByTestId("expense-row-503")).getByTestId("expense-account-503")).toHaveTextContent(
      "ShopeePay Melati",
    );
    await expect(within(canvas.getByTestId("expense-row-502")).getByTestId("expense-account-502")).toHaveTextContent(
      "No account",
    );
    await waitFor(() => expect(canvas.getByTestId("expense-shop-501")).toHaveTextContent("Melati Official"));
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};
