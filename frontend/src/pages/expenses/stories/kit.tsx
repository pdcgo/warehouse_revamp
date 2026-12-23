import type { ReactNode } from "react";
import { Box, Flex } from "@chakra-ui/react";
import { Outlet } from "react-router-dom";
import { expect, screen, waitFor, within } from "storybook/test";

import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import {
  BCA_OPERASIONAL,
  CURRENT_MONTH,
  EXPENSE_TEAM,
  type ExpenseFixture,
  LAST_MONTH,
  SHOPEEPAY_MELATI,
} from "../../../../.storybook/expenseFixtures";
import { type ExpenseListSent, addExpensesForStory, expenseListRequests } from "../../../../.storybook/expenseStub";
import { typedExpenses } from "../../../features/expense/expenseTypesStoryKit";
import { typeByKey } from "../../../features/expense/expenseTypes";
import { ExpenseKind } from "../../../gen/warehouse/expense/v1/expense_pb";
import { Sidebar } from "../../../layouts/desktop/Sidebar";
import { userEvent } from "../../../lib/userEventStory";
import { ExpensesPage } from "../index";

// BIAYA'S STORY KIT (the-expenses-list-takes-the-list-shape, live) — the routes, the book and the checks the page's
// story parts share (stories-are-grouped-by-the-part-of-the-screen). The page reads the expense stub
// (.storybook/expenseStub.ts), which plays ExpenseList's rules: every filter, the totals over every filter but Jenis,
// none on `skipTotals` — and RECORDS every request, so a story pins what the page sent.
//
// THE BOOK (`withTheBook`, the clock held on the 20th of this month by onTheKitsToday): Toko Melati (12) holds
// expenseFixtures.ts' rows (this month #501–#506, last month #480 #481) and the typed month (#511–#526,
// expenseTypesStoryKit.tsx) — 22 rows this month, so the list has a second page — plus three typed rows last month
// (#470–#472). `withTheWarehouseBook` gives Gudang Pusat (11) Gaji › Gaji pokok #901, Operasional › Listrik #902, an
// automatic stock loss #903 and #904 Operasional › Sewa last month.

export const WAREHOUSE = 11n;
const KAS_GUDANG = 1306n;

const day = (month: string, d: number) => `${month}-${String(d).padStart(2, "0")}`;

function typed(id: bigint, teamId: bigint, key: string, amount: number, occurredAt: string, note: string, accountId: bigint, extra: Partial<ExpenseFixture> = {}): ExpenseFixture {
  const def = typeByKey(key)!;

  return {
    id,
    teamId,
    shopId: 0n,
    kind: def.group,
    type: def.id,
    amount,
    occurredAt,
    note,
    createdBy: teamId === WAREHOUSE ? 71n : 61n,
    createdAtUnix: 1_781_000_000n + id,
    adjustsExpenseId: 0n,
    financeAccountId: accountId,
    ...extra,
  };
}

/** Toko Melati's whole book on the stub — the typed month (22 rows this month) and three typed rows last month. */
export function withTheBook() {
  addExpensesForStory([
    ...typedExpenses(),
    typed(470n, EXPENSE_TEAM, "basicSalary", 6_000_000, day(LAST_MONTH, 25), "Gaji pokok — 3 people", BCA_OPERASIONAL),
    typed(471n, EXPENSE_TEAM, "rent", 2_500_000, day(LAST_MONTH, 1), "Shop-house rent", BCA_OPERASIONAL),
    typed(472n, EXPENSE_TEAM, "adsMarketplace", 400_000, day(LAST_MONTH, 18), "Shopee ads — 11.11", SHOPEEPAY_MELATI, { shopId: 22n }),
  ]);
}

/** Gudang Pusat's book — a warehouse: two typed rows, its automatic stock loss, and last month's rent. */
export function withTheWarehouseBook() {
  addExpensesForStory([
    typed(901n, WAREHOUSE, "basicSalary", 3_000_000, day(CURRENT_MONTH, 5), "Gaji pokok — loading dock", KAS_GUDANG),
    typed(902n, WAREHOUSE, "electricity", 450_000, day(CURRENT_MONTH, 6), "PLN token", KAS_GUDANG),
    {
      id: 903n,
      teamId: WAREHOUSE,
      shopId: 0n,
      kind: ExpenseKind.STOCK_LOSS,
      amount: 87_500,
      occurredAt: day(CURRENT_MONTH, 7),
      note: "Opname: 5 × Serum 30ml short",
      createdBy: 71n,
      createdAtUnix: 1_781_000_903n,
      adjustsExpenseId: 0n,
      financeAccountId: 0n,
    },
    typed(904n, WAREHOUSE, "rent", 1_200_000, day(LAST_MONTH, 2), "Dock rent", KAS_GUDANG),
  ]);
}

/** Biaya at `entry`, with the address shown (`location-search`) — the page alone, as the old stories drew it. */
export const routedAt = (entry: string) =>
  routedPage(
    [
      {
        path: "/expenses",
        element: (
          <>
            <ExpensesPage />
            <LocationProbe />
          </>
        ),
      },
    ],
    entry,
  );

// THE APP'S DESKTOP FRAME — DesktopLayout's, its real sidebar (the screenshots at 1440 beside it).
function Frame() {
  return (
    <Flex minH="100dvh">
      <Sidebar />
      <Flex direction="column" flex="1" minW="0">
        <Box as="main" flex="1" overflowX="clip" p="page">
          <Outlet />
        </Box>
      </Flex>
    </Flex>
  );
}

function PhoneGutter({ children }: { children: ReactNode }) {
  return <Box p="card">{children}</Box>;
}

/** Biaya inside the app's frame, opened at `entry` (`/expenses?…`). */
export const inTheFrame = (entry: string) =>
  routedPage(
    [
      {
        path: "/",
        element: <Frame />,
        children: [
          {
            path: "expenses",
            element: (
              <>
                <ExpensesPage />
                <LocationProbe hidden />
              </>
            ),
          },
        ],
      },
    ],
    entry,
  );

/** The same on a phone — the page alone in the shell's gutter (the phone shell draws no sidebar). */
export const onAPhone = (entry: string) =>
  routedPage(
    [
      {
        path: "/expenses",
        element: (
          <PhoneGutter>
            <ExpensesPage />
            <LocationProbe hidden />
          </PhoneGutter>
        ),
      },
    ],
    entry,
  );

/** The list has drawn its row `first`. */
export async function loaded(canvasElement: HTMLElement, first = "expense-row-502") {
  const canvas = within(canvasElement);
  await canvas.findByTestId(first, {}, { timeout: 6000 });

  return canvas;
}

/** The ids of the table's rows, in order. */
export const rowIds = (canvasElement: HTMLElement) =>
  [...canvasElement.querySelectorAll('[data-testid^="expense-row-"]')].map((el) => el.getAttribute("data-testid")!.slice("expense-row-".length));

/** A card's figure. */
export const cardValue = (canvasElement: HTMLElement, key: string) => within(canvasElement).getByTestId(`expenses-card-${key}-value`);

/**
 * OPEN A GROUP'S RINCIAN — the word at the end of the card's label row (a-breakdown-opens-from-rincian): a dialog on a
 * desktop, a sheet on a phone, holding the group's lines with the month card's own test ids. It portals and animates in.
 */
export async function openRincian(canvasElement: HTMLElement, key: string) {
  await userEvent.click(within(canvasElement).getByTestId(`expenses-card-${key}-detail`));
  const dialog = await screen.findByTestId("expenses-breakdown");
  await waitFor(() => expect(dialog).toBeVisible());

  return within(dialog);
}

/** Shut the open Rincian. */
export async function closeRincian() {
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("expenses-breakdown")).toBeNull());
}

/** Pick an option of Jenis — it portals and animates in. */
export async function pickJenis(canvasElement: HTMLElement, optionId: string) {
  await userEvent.click(within(canvasElement).getByTestId("expenses-filter-kind"));
  const option = await screen.findByTestId(optionId);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** The page's ExpenseList reads so far (Ekspor's walk included). */
export const listReads = (): readonly ExpenseListSent[] => expenseListRequests();
/** The last ExpenseList read. */
export const lastRead = (): ExpenseListSent => {
  const reads = expenseListRequests();

  return reads[reads.length - 1]!;
};
