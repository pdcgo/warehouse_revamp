import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { inventoryMetricCalls } from "../../../../.storybook/inventoryAnalyticStub";
import { RESTOCK_ID, workedRestocks } from "../../../../.storybook/inventoryMetricsFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { toaster } from "../../../components/feedback/Toaster";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/report.md — its `frontend` givens on the composer itself, as `selling:owner` (Toko Melati,
// 12) unless the given is `warehouse:owner` (Gudang Pusat, 11). Every served metric is answered by its Storybook stub
// over the analytic samples. Given 10 (a range over a year) is pinned by index.stories.tsx `ARangeOverAYearDrawsNoReport`;
// given 2 (the first open's hint) is a wording row — `analytic-opens-on-the-teams-default-report` opens a seller on
// Orders created by shop, pinned by remembered.stories.tsx `ASellerOpensOnOrdersByShop`.

const CREATED = "metrics/orders/created";
const ADS = "metrics/ads";
const EXPENSES = "metrics/expenses";

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const WEEK = "r=2026-10-01..2026-10-07";
const WEEK_DAYS = ["2026-10-07", "2026-10-06", "2026-10-05", "2026-10-04", "2026-10-03", "2026-10-02", "2026-10-01"];

const OrdersAndAdsByDay = at(`?g=daily&m=${CREATED},${ADS}&${WEEK}`);
const AdsByDayForSinar = at(`?g=daily&m=${ADS}&shop=16&r=2026-10-13..2026-10-20`);
const ExpensesByDay = at(`?g=daily&m=${EXPENSES}&r=2026-10-13..2026-10-20`);
const OrdersByDay = at(`?g=daily&m=${CREATED}&${WEEK}`);
const RestockBySeller = at(`?g=team&m=${RESTOCK_ID}&r=2026-10-01..2026-10-20`);

const meta = {
  title: "Pages/Every Team/Analytic/Acceptance/Report",
  component: OrdersAndAdsByDay,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [asTeam(12n)],
} satisfies Meta<typeof OrdersAndAdsByDay>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

const rowKeys = (canvas: Canvas) =>
  canvas.getAllByTestId(/^analytic-row-/).map((row: HTMLElement) => row.dataset.testid!.replace("analytic-row-", ""));

/** Pick an option in one of the page's inline selects — the list animates in before it takes a click. */
async function pick(canvas: Canvas, testId: string, value: string) {
  await userEvent.click(canvas.getByTestId(testId));
  const option = await canvas.findByTestId(`${testId}-option-${value}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

/** A toast reading `text`, visible — on `screen`, since the toaster portals. */
async function toastSays(text: RegExp) {
  await waitFor(() => expect(screen.getByText(text)).toBeVisible(), { timeout: 5000 });
}

/**
 * report 4 — `selling:owner` wants to see statistics (group: daily · add type: orders created, ads expense), add
 * analytic metric → one row per day (the week's seven days, each once, newest first) · as-of date and time shown.
 */
export const OneRowPerDayAndTheAsOf: Story = {
  name: "4 · One row per day, as-of shown",
  render: () => <OrdersAndAdsByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual(WEEK_DAYS);
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.getByTestId("analytic-chip-metrics-ads")).toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("analytic-as-of")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("analytic-as-of")).toHaveTextContent(/\d{1,2}[:.]\d{2}/);
    await expect(canvas.getByTestId("analytic-as-of")).toHaveTextContent(/\d/);
  },
};

/**
 * report 5 — `selling:owner` wants to see statistics (group: daily · type: ads expense · filter shop: one shop · add
 * type: expenses), add analytic metric → shop filter removed · message says expenses cannot be filtered by shop.
 */
export const AddingExpensesRemovesTheShopFilterAndSaysWhy: Story = {
  name: "5 · Expenses remove the shop filter, and say why",
  beforeEach: () => {
    toaster.remove();
  },
  render: () => <AdsByDayForSinar />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-filter-shop")).toBeVisible();

    await userEvent.click(canvas.getByTestId("analytic-add-metric"));
    const menu = within(await canvas.findByTestId("analytic-metric-menu"));
    await userEvent.click(menu.getByTestId("analytic-category-expense"));
    await userEvent.click(menu.getByTestId("analytic-metric-metrics-expenses"));

    await waitFor(() => expect(canvas.queryByTestId("analytic-filter-shop")).toBeNull());
    await expect(canvas.getByTestId("analytic-chip-metrics-expenses")).toBeVisible();
    await toastSays(/^Shop filter removed$/);
    await toastSays(/^Expenses cannot be filtered by shop\.$/i);
  },
};

/**
 * report 6 — `selling:owner` wants to see statistics (group: daily · type: expenses · change to group: shop), change
 * analytic group → expenses removed · message says it cannot be grouped by shop.
 */
export const AShopGroupRemovesExpensesAndSaysWhy: Story = {
  name: "6 · A shop group removes Expenses, and says why",
  beforeEach: () => {
    toaster.remove();
  },
  render: () => <ExpensesByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-chip-metrics-expenses")).toBeVisible();

    await pick(canvas, "analytic-group", "shop");

    await waitFor(() => expect(canvas.queryByTestId("analytic-chip-metrics-expenses")).toBeNull());
    await toastSays(/^Expenses removed$/);
    await toastSays(/^Cannot be grouped by shops?\.$/i);
  },
};

const ticks = (el: HTMLElement) =>
  [...el.querySelectorAll(".recharts-xAxis-tick-labels .recharts-cartesian-axis-tick-value")].map((t) => t.textContent ?? "");

/**
 * report 8 — `selling:owner` wants to see statistics (group: daily · type: orders created), view analytic as graph →
 * the same rows drawn as a graph: one point per table row on the count graph, the days along the bottom from the
 * table's oldest row to its newest.
 */
export const TheSameRowsAsAGraph: Story = {
  name: "8 · The same rows drawn as a graph",
  render: () => <OrdersByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const rows = canvas.getAllByTestId(/^analytic-row-/);
    await expect(rows).toHaveLength(7);
    const labels = rows.map((row: HTMLElement) => row.querySelector("td")?.textContent ?? "");

    await userEvent.click(canvas.getByTestId("analytic-view-graph"));
    await waitFor(() => expect(canvas.queryByTestId("analytic-table")).toBeNull());

    const graph = await canvas.findByTestId("analytic-graph-count", {}, { timeout: 4000 });
    await waitFor(
      () => {
        expect(graph.querySelectorAll(".recharts-line-curve")).toHaveLength(1);
        expect(graph.querySelectorAll(".recharts-line-dot")).toHaveLength(rows.length);
        expect(ticks(graph).length).toBeGreaterThan(0);
      },
      { timeout: 4000 },
    );
    const x = ticks(graph);
    await expect(x[0]).toBe(labels[labels.length - 1]);
    await expect(x[x.length - 1]).toBe(labels[0]);
  },
};

/**
 * report 11 — `warehouse:owner` wants to see statistics (group: seller · add type: restock), add analytic metric →
 * seller's money columns not shown: Gudang Pusat reads the restocks of Toko Melati, the seller it keeps stock for, in
 * units — no ordered, lost or accepted value as a column, a tile or a cell.
 */
export const AWarehouseBySellerSeesNoMoney: Story = {
  name: "11 · A warehouse by seller: money not shown",
  beforeEach: [
    asTeam(11n),
    () => {
      workedRestocks.on = true;
      inventoryMetricCalls.length = 0;

      return () => {
        workedRestocks.on = false;
      };
    },
  ],
  render: () => <RestockBySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-row-12")).toHaveTextContent("Toko Melati"));
    for (const f of ["ordered_count", "accepted_count", "broken_count", "missing_count"]) {
      await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
    }
    for (const f of ["ordered_value", "lost_value", "accepted_value"]) {
      await expect(canvas.queryByTestId(`analytic-headline-${f}`)).toBeNull();
      await expect(canvas.queryByTestId(`analytic-sort-${f}`)).toBeNull();
      await expect(canvas.queryAllByTestId(new RegExp(`^analytic-cell-\\d+-${f}$`))).toHaveLength(0);
    }
  },
};
