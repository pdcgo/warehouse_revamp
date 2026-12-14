import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inventoryMetricCalls } from "../../../../.storybook/inventoryAnalyticStub";
import { RESTOCK_ID, workedRestocks } from "../../../../.storybook/inventoryMetricsFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/inventory_metric.md — its `frontend` givens, both as `warehouse:owner`: the screen a
// warehouse reads drops the seller's money. Gudang Pusat (11) reads Restock by day over the worked October restocks
// (inventoryMetricsFixtures.ts `workedRestocks`, the accepted prototype's book): R5's 10 units raised on 7 October, R1
// accepted on 10 October with 1 broken and 2 missing. The server leaves every value unset for a warehouse
// (TestRestockMetric_TheWarehouseReadsUnitsOnlyAndAStrangerNothing, TestRestockBeforeAccept_AWarehouseReadsUnitsAndTheCODItPaid);
// the stub answers as it does.

const RestockByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=daily&m=${RESTOCK_ID}&r=2026-10-01..2026-10-20`,
);

const meta = {
  title: "Pages/Every Team/Analytic/Acceptance/Inventory metric",
  component: RestockByDay,
  parameters: { dataRouter: true, signedIn: true },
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
} satisfies Meta<typeof RestockByDay>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** "1.240" / "-10" → 1240 / −10 — a whole count as id-ID writes it, its sign kept. */
const num = (text: string | null) => (/[-−]/.test(text ?? "") ? -1 : 1) * Number((text ?? "").replace(/[^\d]/g, ""));

const cell = (canvas: Canvas, key: string, field: string) => num(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);

/** No tile, no column (sort heading) and no cell of `field` anywhere on the screen. */
async function notShown(canvas: Canvas, field: string) {
  await expect(canvas.queryByTestId(`analytic-headline-${field}`)).toBeNull();
  await expect(canvas.queryByTestId(`analytic-sort-${field}`)).toBeNull();
  await expect(canvas.queryAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${field}$`))).toHaveLength(0);
}

/**
 * inventory_metric 2 — `warehouse:owner` wants to see statistics (group: daily · add type: restock · restock accepted
 * today · good, broken and missing counted at the door), add analytic metric → value column not shown. The accept's
 * counts stay (R1, 10 October: 37 good, 1 broken, 2 missing); no value of any kind is a column or a tile.
 */
export const AWarehouseSeesNoValueColumn: Story = {
  name: "2 · A warehouse: value column not shown",
  render: () => <RestockByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(cell(canvas, "2026-10-10", "accepted_count")).toBe(37);
    await expect(cell(canvas, "2026-10-10", "broken_count")).toBe(1);
    await expect(cell(canvas, "2026-10-10", "missing_count")).toBe(2);
    for (const f of ["accepted_value", "ordered_value", "lost_value"]) await notShown(canvas, f);
  },
};

/**
 * inventory_metric 15 — `warehouse:owner` wants to see statistics (group: daily · add type: restock · restock of 10
 * units created), add analytic metric → ordered 10, value not shown. R5 is raised on 7 October with 10 units.
 */
export const AWarehouseSeesOrderedWithoutItsValue: Story = {
  name: "15 · A warehouse: ordered 10, value not shown",
  render: () => <RestockByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-sort-ordered_count")).toBeVisible();
    await expect(cell(canvas, "2026-10-07", "ordered_count")).toBe(10);
    await notShown(canvas, "ordered_value");
  },
};
