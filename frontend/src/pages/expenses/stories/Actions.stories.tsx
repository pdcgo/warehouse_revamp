import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { expenseScenario, someoneElseAdjusts } from "../../../../.storybook/expenseStub";
import { BCA_OPERASIONAL, CURRENT_MONTH, EXPENSE_TEAM, FIRST_NEW_EXPENSE_ID } from "../../../../.storybook/expenseFixtures";
import { escapeFrom, pickOption } from "../../../components/chrome/layerStory";
import { openRowSheet } from "../../../components/chrome/rowMenuStory";
import { toastSays } from "../../../components/feedback/toastStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { ExpenseKind } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import { formatDayShort } from "../../../lib/datetime";
import { loaded, routedAt } from "./kit";

// BIAYA — ITS WRITES (the page's part *Actions*): Record, Adjust and Batalkan, and what the list and the strip read after
// each — the corrections are rows of their own (every-correction-is-a-signed-adjustment); a refusal refetches so the
// screen reads what the expense counts for NOW. Toko Melati's month as index.stories.tsx tells it.
//
//   | story                                  | the rule it pins                                                         |
//   | -------------------------------------- | ------------------------------------------------------------------------ |
//   | AnAdjustedExpense                      | the expense keeps its amount and says what it counts for; its correction   |
//   |                                        | is a muted signed row of its own, with no actions                          |
//   | ACancelledExpense                      | cancelled = counts for 0; Adjust is still offered, Cancel no longer        |
//   | RecordAnExpense                        | a recorded expense lands on the list and on the strip                      |
//   | AdjustAnExpense                        | a correction is a new row; the strip follows; the expense never changes    |
//   | CancelAnExpense                        | Batalkan confirms, then writes minus what is left; every row stays         |
//   | ACancelRefusedIsSaid                   | somebody corrected it first: the server's floor refuses, said in a toast;  |
//   |                                        | the list refetches, so it reads what the expense counts for NOW           |
//   | AnAdjustRefusedShowsTheFigureNow       | the same refusal from Adjust: the open dialog reads the refreshed figure   |
//   | CancelSaysWhereTheMoneyGoes            | the cancel confirm names the account that gets the money back — or that    |
//   |                                        | an old expense moves no balance                                            |

const Routed = routedAt("/expenses");

const meta = {
  title: "Pages/Every Team/Accounts/Expenses/Actions",
  component: Routed,
  parameters: { signedIn: true, dataRouter: true },
  beforeEach: () => {
    asTeam(EXPENSE_TEAM)();
    asRole(Role.SELLING_OWNER)();
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

const NEW_ID = FIRST_NEW_EXPENSE_ID.toString();

/** The row's menu is shut — gone from the DOM, or still mounted but hidden (it portals and animates out). */
async function menuClosed(id: string) {
  await waitFor(() => {
    const item = screen.queryByTestId(`expense-adjust-${id}`);
    if (item) expect(item).not.toBeVisible();
  });
}

/**
 * Open a row's menu and wait for it — the row's ⋯: a dropdown on a desktop, a bottom sheet on a phone (#208,
 * a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). It portals and animates in.
 */
async function openActions(canvas: ReturnType<typeof within>, id: string) {
  await openRowSheet(canvas.getByTestId(`expense-actions-${id}`), `expense-menu-${id}`);
  const adjust = await screen.findByTestId(`expense-adjust-${id}`);
  await waitFor(() => expect(adjust).toBeVisible());
}

// AN ADJUSTED EXPENSE (every-correction-is-a-signed-adjustment): #503 keeps the 800.000 somebody typed and says it counts
// for 850.000 now; the +50.000 is a row of its own on the same day, muted, badged, signed — and has no actions, because
// a mistaken correction is fixed by correcting the expense again.
export const AnAdjustedExpense: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const expense = within(canvas.getByTestId("expense-row-503"));
    await expect(expense.getByTestId("expense-amount-503")).toHaveTextContent("Rp 800.000");
    await expect(expense.getByTestId("expense-net-503")).toHaveTextContent("now Rp 850.000");
    await expect(expense.queryByTestId("expense-adjustment-503")).toBeNull();

    const correction = within(canvas.getByTestId("expense-row-504"));
    await expect(correction.getByTestId("expense-adjustment-504")).toHaveTextContent("Adjustment");
    await expect(correction.getByText("Operational")).toBeInTheDocument();
    await expect(correction.getByTestId("expense-amount-504")).toHaveTextContent("+Rp 50.000");
    await expect(correction.getByText("The invoice says 850.000")).toBeInTheDocument();
    await expect(correction.queryByTestId("expense-actions-504")).toBeNull();
    // …while its expense has one.
    await expect(canvas.getByTestId("expense-actions-503")).toBeVisible();
    // Same day as its expense (an-adjustment-counts-on-the-day-it-fixes).
    await expect(canvas.getByTestId("expense-date-504")).toHaveTextContent(formatDayShort(`${CURRENT_MONTH}-03`));
    await expect(canvas.getByTestId("expense-date-503")).toHaveTextContent(formatDayShort(`${CURRENT_MONTH}-03`));

    // The expense still offers both: correct it again, or cancel what is left.
    await openActions(canvas, "503");
    await expect(screen.getByTestId("expense-adjust-503")).toHaveTextContent("Adjust");
    await expect(screen.getByTestId("expense-cancel-503")).toHaveTextContent("Cancel Expense");
  },
};

// A CANCELLED EXPENSE is an expense whose corrections net it to 0 — both rows stay. Cancel is no longer offered (nothing
// is left to cancel); Adjust still is, so a cancel made by mistake is undone by correcting it back up.
export const ACancelledExpense: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("expense-amount-505")).toHaveTextContent("Rp 200.000");
    await expect(canvas.getByTestId("expense-net-505")).toHaveTextContent("now Rp 0");
    await expect(canvas.getByTestId("expense-adjustment-506")).toBeInTheDocument();
    await expect(canvas.getByTestId("expense-amount-506")).toHaveTextContent("−Rp 200.000");
    await expect(canvas.getByTestId("expense-row-506")).toHaveTextContent("Cancelled");

    await openActions(canvas, "505");
    await expect(screen.queryByTestId("expense-cancel-505")).toBeNull();
  },
};

// RECORD: the dialog's expense lands on this month's list and in its totals.
export const RecordAnExpense: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("open-record-cost"));
    const type = await screen.findByTestId("expense-type-select");
    await userEvent.click(type);
    // A select's list takes a click only once its layer armed — before, it inherits the dialog's `pointer-events: none` —
    // and the next field is typed into once the picked list has handed the focus back to its trigger (pickOption).
    await pickOption(type, await screen.findByTestId("expense-type-select-electricity"));
    // The amount and the note in one input event each (`fillIn`, #482): typed key by key in the dialog, they held this
    // story near its 15 s on a busy run.
    await fillIn(screen.getByTestId("expense-amount"), "300000");
    const paidFrom = screen.getByTestId("expense-paid-from");
    await userEvent.click(paidFrom);
    await pickOption(paidFrom, await screen.findByTestId(`expense-paid-from-option-${BCA_OPERASIONAL}`));
    await fillIn(screen.getByTestId("expense-note"), "Water bill");
    await userEvent.click(screen.getByTestId("submit-cost"));

    await toastSays("Expense recorded");
    const row = within(await canvas.findByTestId(`expense-row-${NEW_ID}`, {}, { timeout: 4000 }));
    await expect(row.getByText("Water bill")).toBeInTheDocument();
    await expect(row.getByTestId(`expense-amount-${NEW_ID}`)).toHaveTextContent("Rp 300.000");
    await expect(canvas.getByTestId("expenses-card-operational-value")).toHaveTextContent("Rp 1.150.000");
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.650.000");
    await expect(expenseScenario.lastCreate?.kind).toBe(ExpenseKind.OPERATIONAL);
    await expect(expenseScenario.lastCreate?.amount).toBe(300_000);
  },
};

// ADJUST: the correction is typed, not the new total — 50.000 less. The expense keeps its 800.000, a new adjustment row
// appears, and the totals follow.
export const AdjustAnExpense: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-adjust-503"));
    const dialog = within(await screen.findByTestId("adjust-expense-dialog"));
    await expect(dialog.getByTestId("adjust-expense-now")).toHaveTextContent("counts for Rp 850.000 now");
    await userEvent.type(dialog.getByTestId("adjust-amount"), "50000", { delay: null });
    await expect(dialog.getByTestId("adjust-after")).toHaveTextContent("Rp 800.000");
    await userEvent.type(dialog.getByTestId("adjust-note"), "Double-counted the fee", { delay: null });
    await userEvent.click(dialog.getByTestId("submit-adjust"));

    await toastSays("Adjustment recorded");
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.300.000"));
    await expect(canvas.getByTestId("expense-amount-503")).toHaveTextContent("Rp 800.000");
    await expect(canvas.queryByTestId("expense-net-503")).toBeNull(); // back to what it was typed as: one line
    await expect(canvas.getByTestId(`expense-amount-${NEW_ID}`)).toHaveTextContent("−Rp 50.000");
    await expect(canvas.getByTestId(`expense-adjustment-${NEW_ID}`)).toBeInTheDocument();
    await expect(expenseScenario.lastAdjust?.amount).toBe(-50_000);
  },
};

// CANCEL — Batalkan confirms first (it moves a profit figure), then writes minus the whole of what is left: 850.000, its
// net, not its original 800.000. Every row stays: the expense, its first correction, and the cancel.
export const CancelAnExpense: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-cancel-503"));
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("An adjustment of minus Rp 850.000 is recorded on the same day");
    // The menu closes as the confirm opens — it is not left behind the dialog.
    await menuClosed("503");
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Expense cancelled");
    await waitFor(() => expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 5.500.000"));
    await expect(canvas.getByTestId("expense-net-503")).toHaveTextContent("now Rp 0");
    await expect(canvas.getByTestId(`expense-amount-${NEW_ID}`)).toHaveTextContent("−Rp 850.000");
    await expect(canvas.getByTestId(`expense-row-${NEW_ID}`)).toHaveTextContent("Cancelled");
    await expect(canvas.getByTestId("expense-row-503")).toHaveTextContent("Electricity");
    await expect(canvasElement.querySelectorAll('[data-testid^="expense-adjustment-"]')).toHaveLength(3);
    await expect(expenseScenario.lastAdjust?.amount).toBe(-850_000);
  },
};

// SOMEBODY CORRECTED IT FIRST: the screen still reads 850.000, a colleague has meanwhile taken 100.000 off, and the
// cancel of −850.000 would take it below 0 — the server's floor refuses, and the page says so in a toast. The refusal
// REFETCHES the list (queries.ts): the stale 850.000 that caused it gives way to the 750.000 the server holds, the
// colleague's correction appears, and a second Cancel would now offer the right figure.
export const ACancelRefusedIsSaid: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-cancel-503"));
    const dialog = await screen.findByRole("alertdialog");
    someoneElseAdjusts(503n, -100_000);
    await userEvent.click(within(dialog).getByTestId("confirm-action"));

    await toastSays("Could not cancel the expense");
    // below_zero's sentence, with what the expense counts for now — never the server's English.
    await toastSays("This expense counts for Rp 750.000 now — a correction cannot take it below 0.");
    await expect(expenseScenario.lastAdjust?.amount).toBe(-850_000);
    await expect(canvas.queryByTestId(`expense-row-${(FIRST_NEW_EXPENSE_ID + 1n).toString()}`)).toBeNull();

    await waitFor(() => expect(canvas.getByTestId("expense-net-503")).toHaveTextContent("now Rp 750.000"));
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.250.000");
    await expect(canvas.getByTestId(`expense-amount-${NEW_ID}`)).toHaveTextContent("−Rp 100.000");

    // After the refused confirm the dialog is gone and the menu is shut — nothing left open behind it.
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await menuClosed("503");
    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-cancel-503"));
    const again = await screen.findByRole("alertdialog");
    await expect(again).toHaveTextContent("An adjustment of minus Rp 750.000");
  },
};

// THE SAME REFUSAL FROM ADJUST: the dialog stays open with the server's words, and the figure it shows is refreshed —
// the page hands it the row as the list holds it now, so "counts for" reads 750.000, and reducing by 850.000 is said to
// be below 0 here, before another round trip.
export const AnAdjustRefusedShowsTheFigureNow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-adjust-503"));
    const dialog = within(await screen.findByTestId("adjust-expense-dialog"));
    await userEvent.type(dialog.getByTestId("adjust-amount"), "850000", { delay: 40 });
    someoneElseAdjusts(503n, -100_000);
    await userEvent.click(dialog.getByTestId("submit-adjust"));

    await expect(await dialog.findByTestId("adjust-form-error")).toHaveTextContent(
      "This expense counts for Rp 750.000 now — a correction cannot take it below 0.",
    );
    await waitFor(() => expect(dialog.getByTestId("adjust-expense-now")).toHaveTextContent("counts for Rp 750.000 now"));
    await expect(dialog.getByTestId("adjust-below-zero")).toHaveTextContent("It counts for Rp 750.000 now");
    await expect(dialog.getByTestId("submit-adjust")).toBeDisabled();
    await expect(canvas.getByTestId("expenses-card-total-value")).toHaveTextContent("Rp 6.250.000");
  },
};

// CANCEL SAYS WHERE THE MONEY GOES (a-correction-follows-the-expenses-account): #503 was paid from ShopeePay Melati, so
// its Rp 850.000 goes back there. An old expense (#502) names no account: its cancel moves no balance, and says so.
export const CancelSaysWhereTheMoneyGoes: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("expense-account-503")).toHaveTextContent("ShopeePay Melati"));

    await openActions(canvas, "502");
    await userEvent.click(screen.getByTestId("expense-cancel-502"));
    const old = await screen.findByRole("alertdialog");
    await expect(old).toHaveTextContent("This expense names no account, so no balance moves.");
    await escapeFrom(old);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await menuClosed("502");

    await openActions(canvas, "503");
    await userEvent.click(screen.getByTestId("expense-cancel-503"));
    const dialog = await screen.findByRole("alertdialog");
    await expect(dialog).toHaveTextContent("Rp 850.000 goes back to ShopeePay Melati.");
  },
};
