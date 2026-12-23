import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { BCA_OPERASIONAL, CURRENT_MONTH, EXPENSE_TEAM, type ExpenseFixture } from "../../../../.storybook/expenseFixtures";
import { addExpensesForStory, expenseScenario } from "../../../../.storybook/expenseStub";
import { toaster } from "../../../components/feedback/Toaster";
import { toastSays } from "../../../components/feedback/toastStory";
import { onTheKitsToday } from "../../../features/expense/expenseTypesStoryKit";
import { ExpenseKind, ExpenseType } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { type XlsxSheet, xlsxFile } from "../../../lib/xlsxFile";
import { EXPORT_PAGE_SIZE } from "../queries";
import { cardValue, lastRead, listReads, loaded, routedAt, withTheBook } from "./kit";

// BIAYA'S EKSPOR (the page's part *Export*; the-expenses-list-takes-the-list-shape — the accept's picture 11 and README
// row 17; a-report-export-is-the-whole-view-as-a-file): in the HEADER beside Catat Biaya, worded *Ekspor* as the order
// lists and Restok; every row the filters select (Jenis too), EVERY page read by the browser — ExpenseList walked page by
// page, 50 at a time, no totals asked — the names for every row, one Excel file, a toast with the count.
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | EksporSitsInTheHeader                  | beside Catat Biaya, above the strip — not in the filter bar               |
//   | EksporReadsEveryPage                   | 66 rows: pages 1 and 2 of 50, no totals asked; every row in the file,      |
//   |                                        | named; the toast counts them                                               |
//   | TheFileIsTheList                       | the columns; money in minus; a correction its own row naming its expense; |
//   |                                        | the amounts sum to the Total card                                          |
//   | EksporTakesEveryFilter                 | Jenis and the search reach the walk; the file holds only what they select |
//   | AFailedReadIsSaid                      | a page refused mid-walk: an error toast in the server's words, no file     |

const tr = (key: string, options?: Record<string, unknown>) => i18n.t(key, options);

const Routed = routedAt("/expenses");

/** The file the last Ekspor wrote. */
const theFile = () =>
  (xlsxFile.write as unknown as { mock: { calls: [XlsxSheet][] } }).mock.calls.at(-1)![0] as unknown as {
    columns: { heading: string }[];
    rows: (string | number | null)[][];
  };

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Export",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
    toaster.remove();
    const save = spyOn(xlsxFile, "save").mockImplementation(() => {});
    const write = spyOn(xlsxFile, "write");

    return () => {
      save.mockRestore();
      write.mockRestore();
    };
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

/** Sixty more Operasional › Listrik rows this month — with the six already there, 66: two pages of the walk. */
function sixtyMore() {
  const rows: ExpenseFixture[] = Array.from({ length: 60 }, (_, i) => ({
    id: BigInt(7_001 + i),
    teamId: EXPENSE_TEAM,
    shopId: 0n,
    kind: ExpenseKind.OPERATIONAL,
    type: ExpenseType.ELECTRICITY,
    amount: 10_000,
    occurredAt: `${CURRENT_MONTH}-${String(6 + (i % 10)).padStart(2, "0")}`,
    note: `Token ${i + 1}`,
    createdBy: 61n,
    createdAtUnix: 1_781_000_000n + BigInt(i),
    adjustsExpenseId: 0n,
    financeAccountId: BCA_OPERASIONAL,
  }));
  addExpensesForStory(rows);
}

// EKSPOR SITS IN THE HEADER (picture 11), beside Catat Biaya and above the strip — the bar ends at Reset.
export const EksporSitsInTheHeader: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const exporter = canvas.getByTestId("expenses-export");
    await expect(exporter).toHaveTextContent("Export");
    await expect(within(canvas.getByTestId("expenses-filter-bar")).queryByTestId("expenses-export")).toBeNull();
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total")).toBeVisible());
    await expect(exporter.getBoundingClientRect().bottom).toBeLessThanOrEqual(canvas.getByTestId("expenses-card-total").getBoundingClientRect().top);
    const record = canvas.getByTestId("open-record-cost").getBoundingClientRect();
    await expect(Math.abs(exporter.getBoundingClientRect().top - record.top)).toBeLessThan(4);
    await expect(exporter.getBoundingClientRect().right).toBeLessThanOrEqual(record.left);
  },
};

// EKSPOR READS EVERY PAGE — 66 rows: the walk asks pages 1 and 2, fifty each, no totals; the file holds all 66 — a row
// the screen's page never showed named too (#501, the month's oldest: its account and its shop).
export const EksporReadsEveryPage: Story = {
  beforeEach: sixtyMore,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-7060");
    const before = listReads().length;

    await userEvent.click(canvas.getByTestId("expenses-export"));
    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1), { timeout: 5000 });

    const walk = listReads().slice(before);
    await expect(walk.map((r) => r.page)).toEqual([1, 2]);
    for (const read of walk) {
      await expect(read.limit).toBe(EXPORT_PAGE_SIZE);
      await expect(read.skipTotals).toBe(true);
    }
    const file = theFile();
    await expect(file.rows).toHaveLength(66);
    const row501 = file.rows.find((r) => r[0] === 501)!;
    await expect(row501[4]).toBe("Melati Official");
    await expect(row501[5]).toBe("BCA Operasional");
    await expect((xlsxFile.save as unknown as { mock: { calls: [Blob, string][] } }).mock.calls[0]![1]).toMatch(
      new RegExp(`^biaya-${CURRENT_MONTH}-01-${CURRENT_MONTH}-\\d\\d\\.xlsx$`),
    );
    await toastSays(tr("expenses.shape.exported", { count: 66 }));
  },
};

// THE FILE IS THE LIST — the typed month's 22 rows: the columns, money in minus (#522 Piutang luar diterima), a correction
// its own signed row naming its expense (#504 → #503), and the amounts summing to the Total card.
export const TheFileIsTheList: Story = {
  beforeEach: () => {
    const realClock = onTheKitsToday();
    withTheBook();

    return realClock;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-523");
    await waitFor(() => expect(cardValue(canvasElement, "total")).toBeVisible());
    await userEvent.click(canvas.getByTestId("expenses-export"));
    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1), { timeout: 5000 });

    const file = theFile();
    await expect(file.columns.map((c) => c.heading)).toEqual(
      ["id", "date", "group", "type", "shop", "paidFrom", "note", "recordedBy", "amount", "corrects"].map((k) => tr(`expenses.shape.file.${k}`)),
    );
    await expect(file.rows).toHaveLength(22);
    const amount = (id: number) => file.rows.find((r) => r[0] === id)![8];
    await expect(amount(522)).toBe(-350_000);
    await expect(amount(504)).toBe(50_000);
    await expect(file.rows.find((r) => r[0] === 504)![9]).toBe(503);
    const sum = file.rows.reduce((s, r) => s + (r[8] as number), 0);
    await expect(cardValue(canvasElement, "total")).toHaveTextContent(new Intl.NumberFormat("id-ID").format(sum));
  },
};

// EKSPOR TAKES EVERY FILTER — Jenis too (the cards ignore it; the file does not): Gaji and the words *wages*.
export const EksporTakesEveryFilter: Story = {
  render: () => {
    const At = routedAt(`/expenses?kind=${ExpenseKind.PAYROLL}&q=wages`);
    return <At />;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(lastRead().search).toBe("wages"));
    const before = listReads().length;

    await userEvent.click(canvas.getByTestId("expenses-export"));
    await waitFor(() => expect(xlsxFile.save).toHaveBeenCalledTimes(1), { timeout: 5000 });

    const walk = listReads().slice(before);
    await expect(walk).toHaveLength(1);
    await expect(walk[0]!.kind).toBe(ExpenseKind.PAYROLL);
    await expect(walk[0]!.search).toBe("wages");
    await expect(theFile().rows.map((r) => r[0])).toEqual([502]);
  },
};

// A FAILED READ IS SAID — page 2 refused mid-walk: the server's words in an error toast, no file, the button back.
export const AFailedReadIsSaid: Story = {
  beforeEach: () => {
    sixtyMore();
    expenseScenario.faultListPage = 2;
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement, "expense-row-7060");
    await userEvent.click(canvas.getByTestId("expenses-export"));

    await toastSays(tr("expenses.shape.exportFailed"));
    await expect(xlsxFile.save).not.toHaveBeenCalled();
    await waitFor(() => expect(canvas.getByTestId("expenses-export")).toBeEnabled());
  },
};
