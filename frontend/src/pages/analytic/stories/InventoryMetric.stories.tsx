import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inventoryMetricCalls } from "../../../../.storybook/inventoryAnalyticStub";
import { RESTOCK_ID, RETURN_ID, TRANSFER_ID, workedRestocks } from "../../../../.storybook/inventoryMetricsFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { metricById } from "../../../features/analytic/catalogue";
import { GroupType } from "../../../gen/warehouse/analytic_base/v1/analytic_pb";
import { userEvent } from "../../../lib/userEventStory";
import { AnalyticPage } from "../index";

// docs/acceptances/analytic/inventory_metric.md — its `frontend` givens. 2 and 15 as `warehouse:owner`: the screen a
// warehouse reads drops the seller's money. 22 and 23 as `selling:owner`: Restock's columns are the owner's fourteen in
// his order (the-restock-metric-is-the-owners-fourteen-fields), and a saved link sorted by a lost field opens on the
// first field. Each reads Restock over the worked October restocks (inventoryMetricsFixtures.ts `workedRestocks`, the
// accepted prototype's book): R5's 10 units raised on 7 October, R1 accepted on 10 October with 1 broken and 2 missing.
// The server leaves every amount unset for a warehouse (TestRestockMetric_TheWarehouseReadsUnitsOnlyAndAStrangerNothing,
// TestRestockBeforeAccept_AWarehouseReadsUnitsAndTheCODItPaid); the stub answers as it does. 33 and 34 as
// `selling:owner`: Return Stock's columns are the owner's fourteen in his order and its groups his nine, no supplier
// (return-stock-is-the-owners-fourteen-fields), and a saved link grouping it by supplier opens on the first group it
// follows — over the stub's simulated returns (inventoryMetricsFixtures.ts). 43 and 44 as `selling:owner`: Warehouse
// Transfer's columns are the owner's sixteen in his order and its groups his seven, no supplier, no in transit
// (warehouse-transfer-is-the-owners-sixteen-fields), and a saved link grouping it by supplier, sorted by in transit,
// opens on the first group and the first field — over the stub's simulated transfers.

const RestockByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=daily&m=${RESTOCK_ID}&r=2026-10-01..2026-10-20`,
);

/** A link saved while Restock still had *Units lost on the way* — ranked by it, by product. */
const SavedLostSortedLink = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=product&m=${RESTOCK_ID}&r=2026-10-01..2026-10-20&s=${RESTOCK_ID}:lost_count:desc`,
);

const ReturnByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=daily&m=${RETURN_ID}&r=2026-10-01..2026-10-31`,
);

/** A link saved while Return Stock still grouped by supplier — Return Stock by supplier. */
const SavedSupplierGroupedReturnLink = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=supplier&m=${RETURN_ID}&r=2026-08-01..2026-10-31`,
);

const TransferByDay = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=daily&m=${TRANSFER_ID}&r=2026-10-01..2026-10-31`,
);

/** A link saved while Warehouse Transfer still grouped by supplier and had *Units in transit* — ranked by it. */
const SavedSupplierGroupedInTransitSortedTransferLink = routedPage(
  [{ path: "/analytic", element: <AnalyticPage /> }],
  `/analytic?g=supplier&m=${TRANSFER_ID}&r=2026-08-01..2026-10-31&s=${TRANSFER_ID}:in_transit_count:desc`,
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

const column = (canvas: Canvas, field: string): number[] =>
  canvas.getAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${field}$`)).map((c: HTMLElement) => num(c.textContent));

/** No tile, no column (sort heading) and no cell of `field` anywhere on the screen. */
async function notShown(canvas: Canvas, field: string) {
  await expect(canvas.queryByTestId(`analytic-headline-${field}`)).toBeNull();
  await expect(canvas.queryByTestId(`analytic-sort-${field}`)).toBeNull();
  await expect(canvas.queryAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${field}$`))).toHaveLength(0);
}

/** Restock's amounts — none is given to a warehouse (the COD it paid is not an amount of the goods). */
const AMOUNTS = ["ordered_value", "accepted_value", "missing_value", "broken_value", "cancel_value"];

/**
 * The table's field headings, in the order they stand — their sort test ids (the time column's own left out) and their
 * words (a heading of three words or more holds its spaces as no-break ones — ReportTable `inTwoLines`).
 */
const headings = (canvas: Canvas) =>
  canvas
    .getAllByTestId(/^analytic-sort-/)
    .filter((h: HTMLElement) => h.dataset.testid !== "analytic-sort-key")
    .map((h: HTMLElement) => ({
      field: h.dataset.testid!.replace("analytic-sort-", ""),
      label: h.textContent?.replaceAll("\u00a0", " ").trim(),
    }));

/**
 * inventory_metric 2 — `warehouse:owner` wants to see statistics (group: daily · add type: restock · restock accepted
 * today · good, broken and missing counted at the door), add analytic metric → value column not shown. The accept's
 * counts stay (R1, 10 October: 37 good, 1 broken, 2 missing); no amount of any kind is a column or a tile.
 */
export const AWarehouseSeesNoValueColumn: Story = {
  name: "2 · A warehouse: value column not shown",
  render: () => <RestockByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(cell(canvas, "2026-10-10", "accepted_count")).toBe(37);
    await expect(cell(canvas, "2026-10-10", "broken_count")).toBe(1);
    await expect(cell(canvas, "2026-10-10", "missing_count")).toBe(2);
    for (const f of AMOUNTS) await notShown(canvas, f);
  },
};

/**
 * inventory_metric 15 — `warehouse:owner` wants to see statistics (group: daily · add type: restock · restock of 10
 * units created), add analytic metric → created 10, value not shown. R5 is raised on 7 October with 10 units — one
 * created transaction; its created amount is no column and no tile.
 */
export const AWarehouseSeesOrderedWithoutItsValue: Story = {
  name: "15 · A warehouse: created 10, value not shown",
  render: () => <RestockByDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-sort-ordered_count")).toHaveTextContent("Created count");
    await expect(cell(canvas, "2026-10-07", "ordered_count")).toBe(10);
    await expect(cell(canvas, "2026-10-07", "created_transaction_count")).toBe(1);
    for (const f of AMOUNTS) await notShown(canvas, f);
  },
};

/**
 * inventory_metric 22 — `selling:owner` wants to see statistics (group: daily · add type: restock), add analytic metric
 * → columns in this order: created count, created amount, created transaction, accepted count, accepted amount,
 * accepted COD amount, accepted transaction, missing count, missing amount, broken count, broken amount, cancel count,
 * cancel amount, cancel transaction — no lost. Read off the table's headings as they stand on the screen.
 */
export const RestocksColumnsInTheOwnersOrder: Story = {
  name: "22 · Restock's columns in the owner's order, no lost",
  render: () => <RestockByDay />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(headings(canvas)).toEqual([
      { field: "ordered_count", label: "Created count" },
      { field: "ordered_value", label: "Created amount" },
      { field: "created_transaction_count", label: "Created transaction" },
      { field: "accepted_count", label: "Accepted count" },
      { field: "accepted_value", label: "Accepted amount" },
      { field: "cod_amount", label: "Accepted COD amount" },
      { field: "accepted_transaction_count", label: "Accepted transaction" },
      { field: "missing_count", label: "Missing count" },
      { field: "missing_value", label: "Missing amount" },
      { field: "broken_count", label: "Broken count" },
      { field: "broken_value", label: "Broken amount" },
      { field: "cancel_count", label: "Cancel count" },
      { field: "cancel_value", label: "Cancel amount" },
      { field: "cancel_transaction_count", label: "Cancel transaction" },
    ]);
    await expect(canvas.queryAllByTestId(/^analytic-(sort|headline)-lost_/)).toHaveLength(0);
    await expect(canvas.queryAllByTestId(/^analytic-cell-[\d-]+-lost_/)).toHaveLength(0);
  },
};

/**
 * inventory_metric 23 — `selling:owner` wants to see statistics with a saved Analitik link sorted by lost, open the link
 * → opens sorted by the first field, never an error. The link ranks Restock by product by `lost_count`, a field the
 * metric no longer has: Restock stays on the table, ranked by Created count, and the service is never asked to rank by
 * lost (it would refuse).
 */
export const ASavedLostSortedLinkOpensOnTheFirstField: Story = {
  name: "23 · A saved link sorted by lost opens sorted by the first field",
  render: () => <SavedLostSortedLink />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await expect(canvas.getByTestId(`analytic-chip-${RESTOCK_ID.replaceAll("/", "-")}`)).toBeVisible();
    const created = column(canvas, "ordered_count");
    await expect(created.length).toBeGreaterThan(1);
    await expect([...created].sort((a, b) => b - a)).toEqual(created);
    const searches = inventoryMetricCalls.filter((c) => c.rpc === "metricSearch");
    await expect(searches.length).toBeGreaterThan(0);
    await expect(searches.every((c) => c.sortField === "ordered_count")).toBe(true);
  },
};

/** Return Stock's fourteen, in the owner's order, as the table heads them (en his words). */
const RETURN_HEADINGS = [
  { field: "created_count", label: "Created count" },
  { field: "created_value", label: "Created amount" },
  { field: "created_transaction_count", label: "Created transaction" },
  { field: "back_count", label: "Accepted count" },
  { field: "back_value", label: "Accepted amount" },
  { field: "accepted_cod_amount", label: "Accepted COD amount" },
  { field: "accepted_transaction_count", label: "Accepted transaction" },
  { field: "missing_count", label: "Missing count" },
  { field: "missing_value", label: "Missing amount" },
  { field: "broken_count", label: "Broken count" },
  { field: "broken_value", label: "Broken amount" },
  { field: "cancel_count", label: "Cancel count" },
  { field: "cancel_value", label: "Cancel amount" },
  { field: "cancel_transaction_count", label: "Cancel transaction" },
];

const RETURN_SLUG = RETURN_ID.replaceAll("/", "-");

/**
 * inventory_metric 33 — `selling:owner` wants to see statistics (group: daily · add type: return stock), add analytic
 * metric → columns in this order: created count, created amount, created transaction, accepted count, accepted amount,
 * accepted COD amount, accepted transaction, missing count, missing amount, broken count, broken amount, cancel count,
 * cancel amount, cancel transaction; groups offered: team, shop, user, product, warehouse, daily, weekly, monthly,
 * yearly — no supplier. The headings read off the screen; the groups off the served descriptor, then on the screen: By
 * supplier takes Return Stock off the table and the picker greys it, with why.
 */
export const ReturnStocksColumnsAndGroups: Story = {
  name: "33 · Return Stock's columns in the owner's order, its groups without supplier",
  render: () => <ReturnByDay />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(headings(canvas)).toEqual(RETURN_HEADINGS);
    await expect(metricById(RETURN_ID)?.supportedGroupBy.filter((g) => g !== "summary").sort()).toEqual(
      ["team", "shop", "user", "product", "warehouse", "daily", "weekly", "monthly", "yearly"].sort(),
    );

    await userEvent.click(canvas.getByTestId("analytic-group"));
    await waitFor(() => expect(canvas.getByTestId("analytic-group-option-supplier")).toBeVisible());
    await userEvent.click(canvas.getByTestId("analytic-group-option-supplier"));
    await waitFor(() => expect(canvas.queryByTestId(`analytic-chip-${RETURN_SLUG}`)).toBeNull());

    await userEvent.click(canvas.getByTestId("analytic-add-metric"));
    const menu = within(await canvas.findByTestId("analytic-metric-menu"));
    await userEvent.click(menu.getByTestId("analytic-category-inventory"));
    await expect(menu.getByTestId(`analytic-metric-${RETURN_SLUG}`)).toHaveAttribute("data-disabled");
    await expect(menu.getByTestId(`analytic-metric-${RETURN_SLUG}-reason`)).toHaveTextContent("suppliers");
  },
};

/**
 * inventory_metric 34 — `selling:owner` wants to see statistics with a saved Analitik link grouping Return Stock by
 * supplier, open the link → opens on the first group offered, never an error. Return Stock no longer groups by supplier
 * (owner B): the link opens By shop — the first group it follows — with Return Stock on the table, and the service is
 * only ever asked for shops, never for suppliers (it would refuse).
 */
export const ASavedSupplierGroupedReturnLinkOpensOnTheFirstGroup: Story = {
  name: "34 · A saved link grouping Return Stock by supplier opens on the first group",
  render: () => <SavedSupplierGroupedReturnLink />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Shop");
    await expect(canvas.getByTestId(`analytic-chip-${RETURN_SLUG}`)).toBeVisible();
    await expect(canvas.getByTestId("analytic-sort-created_count")).toHaveTextContent("Created count");
    await expect(column(canvas, "created_count").reduce((s, n) => s + n, 0)).toBeGreaterThan(0);
    const calls = inventoryMetricCalls.filter((c) => c.metricIds.includes(RETURN_ID));
    await expect(calls.length).toBeGreaterThan(0);
    await expect(calls.every((c) => c.groupBy === GroupType.SHOP || c.groupBy === GroupType.SUMMARY)).toBe(true);
  },
};

/** Warehouse Transfer's sixteen, in the owner's order, as the table heads them (en his words, each keeps *Transfer*). */
const TRANSFER_HEADINGS = [
  { field: "sent_count", label: "Transfer out created count" },
  { field: "sent_value", label: "Transfer out created amount" },
  { field: "sent_transaction_count", label: "Transfer out created transaction" },
  { field: "in_created_count", label: "Transfer in created count" },
  { field: "in_created_value", label: "Transfer in created amount" },
  { field: "in_created_transaction_count", label: "Transfer in created transaction" },
  { field: "out_accepted_count", label: "Transfer out accepted count" },
  { field: "out_accepted_value", label: "Transfer out accepted amount" },
  { field: "out_accepted_transaction_count", label: "Transfer out accepted transaction" },
  { field: "received_count", label: "Transfer in accepted count" },
  { field: "received_value", label: "Transfer in accepted amount" },
  { field: "received_transaction_count", label: "Transfer in accepted transaction" },
  { field: "missing_count", label: "Missing count" },
  { field: "missing_value", label: "Missing amount" },
  { field: "broken_count", label: "Broken count" },
  { field: "broken_value", label: "Broken amount" },
];

const TRANSFER_SLUG = TRANSFER_ID.replaceAll("/", "-");

/**
 * inventory_metric 43 — `selling:owner` wants to see statistics (group: daily · add type: warehouse transfer), add
 * analytic metric → columns in this order: transfer out created count, transfer out created amount, transfer out created
 * transaction, transfer in created count, transfer in created amount, transfer in created transaction, transfer out
 * accepted count, transfer out accepted amount, transfer out accepted transaction, transfer in accepted count, transfer in
 * accepted amount, transfer in accepted transaction, missing count, missing amount, broken count, broken amount; groups
 * offered: team, product, warehouse, daily, weekly, monthly, yearly — no supplier, no in transit. The headings read off
 * the screen under *Warehouse transfer*; the groups off the served descriptor, then on the screen: By supplier takes
 * Warehouse Transfer off the table and the picker greys it, with why.
 */
export const WarehouseTransfersColumnsAndGroups: Story = {
  name: "43 · Warehouse Transfer's columns in the owner's order, its groups without supplier or in transit",
  render: () => <TransferByDay />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId(`analytic-head-metric-${TRANSFER_SLUG}`)).toHaveTextContent("Warehouse transfer");
    await expect(headings(canvas)).toEqual(TRANSFER_HEADINGS);
    await expect(canvas.queryAllByTestId(/^analytic-(sort|headline)-in_transit_/)).toHaveLength(0);
    await expect(canvas.queryAllByTestId(/^analytic-cell-[\d-]+-in_transit_/)).toHaveLength(0);
    await expect(metricById(TRANSFER_ID)?.supportedGroupBy.filter((g) => g !== "summary").sort()).toEqual(
      ["team", "product", "warehouse", "daily", "weekly", "monthly", "yearly"].sort(),
    );

    await userEvent.click(canvas.getByTestId("analytic-group"));
    await waitFor(() => expect(canvas.getByTestId("analytic-group-option-supplier")).toBeVisible());
    await userEvent.click(canvas.getByTestId("analytic-group-option-supplier"));
    await waitFor(() => expect(canvas.queryByTestId(`analytic-chip-${TRANSFER_SLUG}`)).toBeNull());

    await userEvent.click(canvas.getByTestId("analytic-add-metric"));
    const menu = within(await canvas.findByTestId("analytic-metric-menu"));
    await userEvent.click(menu.getByTestId("analytic-category-inventory"));
    await expect(menu.getByTestId(`analytic-metric-${TRANSFER_SLUG}`)).toHaveTextContent(/^Warehouse transfer/);
    await expect(menu.getByTestId(`analytic-metric-${TRANSFER_SLUG}`)).toHaveAttribute("data-disabled");
    await expect(menu.getByTestId(`analytic-metric-${TRANSFER_SLUG}-reason`)).toHaveTextContent("suppliers");
  },
};

/**
 * inventory_metric 44 — `selling:owner` wants to see statistics with a saved Analitik link grouping Warehouse Transfer by
 * supplier, sorted by in transit, open the link → opens on the first group and the first field, never an error. Warehouse
 * Transfer follows neither any more: the link opens By seller — the first group it follows — ranked by transfer out
 * created count, its first field, with Warehouse Transfer on the table; the service is only ever asked for sellers,
 * ranked by out created, never for suppliers or by in transit (it would refuse).
 */
export const ASavedSupplierGroupedInTransitSortedTransferLinkOpensOnTheFirstGroupAndField: Story = {
  name: "44 · A saved link grouping Warehouse Transfer by supplier, sorted by in transit, opens on the first group and field",
  render: () => <SavedSupplierGroupedInTransitSortedTransferLink />,
  beforeEach: [asTeam(12n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Seller");
    await expect(canvas.getByTestId(`analytic-chip-${TRANSFER_SLUG}`)).toBeVisible();
    await expect(canvas.getByTestId("analytic-sort-sent_count")).toHaveTextContent("Transfer out created count");
    await expect(canvas.getByTestId("analytic-sort-sent_count")).toHaveAttribute("data-sort", "desc");
    await expect(canvas.queryAllByTestId(/^analytic-sort-in_transit_/)).toHaveLength(0);
    await expect(column(canvas, "sent_count").reduce((s, n) => s + n, 0)).toBeGreaterThan(0);
    const calls = inventoryMetricCalls.filter((c) => c.metricIds.includes(TRANSFER_ID));
    await expect(calls.length).toBeGreaterThan(0);
    await expect(calls.every((c) => c.groupBy === GroupType.TEAM || c.groupBy === GroupType.SUMMARY)).toBe(true);
    const searches = calls.filter((c) => c.rpc === "metricSearch");
    await expect(searches.length).toBeGreaterThan(0);
    await expect(searches.every((c) => c.sortField === "sent_count")).toBe(true);
  },
};
