import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/order_metric.md — its `frontend` given, as `warehouse:owner`. Gudang Pusat (11) reads
// Orders created by day over the orders it ships (orderAnalyticStub.ts over the analytic sample). The server leaves the
// money of a warehouse's read unset (TestOrderMetricData_EachReaderReadsItsOwn); the stub answers as it does.

const OrdersByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  "/analytic?g=daily&m=metrics/orders/created&r=2026-10-01..2026-10-07",
);

const meta = {
  title: "Pages/Every Team/Analytic/Acceptance/Order metric",
  component: OrdersByDay,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [asTeam(11n)],
} satisfies Meta<typeof OrdersByDay>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * order_metric 6 — `warehouse:owner` wants to see statistics (group: daily · add type: orders created · an order at
 * Warehouse 1), add analytic metric → totals not shown: the count is a column and a tile; Created total and Created MP
 * total are neither, nor any cell.
 */
export const AWarehouseSeesNoTotals: Story = {
  name: "6 · A warehouse: totals not shown",
  render: () => <OrdersByDay />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(7), { timeout: 6000 });

    await expect(canvas.getByTestId("analytic-sort-created_count")).toBeVisible();
    await expect(canvas.getByTestId("analytic-headline-created_count")).toBeVisible();
    await expect(canvas.getAllByTestId(/^analytic-cell-[\d-]+-created_count$/)).toHaveLength(7);
    for (const f of ["created_total", "mp_total"]) {
      await expect(canvas.queryByTestId(`analytic-headline-${f}`)).toBeNull();
      await expect(canvas.queryByTestId(`analytic-sort-${f}`)).toBeNull();
      await expect(canvas.queryAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${f}$`))).toHaveLength(0);
    }
  },
};
