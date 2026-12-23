import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inventoryMetricCalls } from "../../../.storybook/inventoryAnalyticStub";
import { RESTOCK_ID, RETURN_ID, TRANSFER_ID } from "../../../.storybook/inventoryMetricsFixtures";
import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { READY_STOCK, readyReport } from "../../../.storybook/readyStockFixtures";
import { INVENTORY_METRICS, metricById } from "../../features/analytic/catalogue";
import { userEvent } from "../../lib/userEventStory";
import { AnalyticPage } from "./index";

// INVENTORY › RESTOCK, TRANSFER AND RETURN STOCK on the Analytic composer — LIVE: served by
// inventory_service (the-inventory-metrics-prototype-is-accepted) and drawn as the accepted prototype was. The Storybook
// stub (inventoryAnalyticStub.ts) answers over the real wire path from inventoryMetricsFixtures.ts, read as the server
// reads: Lost stock's filters and groups (the-four-inventory-metrics-filter-like-lost-stock); a transfer's sides each on
// their own day (a-transfer-counts-each-side-on-its-own-day); in transit is a POSITION — a period reads its last day,
// the headline the window's, never a sum over days (a-position-is-its-own-stat-type); a warehouse reads units only — no
// value column, tile or sort. Ready stock, served with them, moved to Assets (ready-stock-moves-to-assets-with-its-change,
// backlog #518): its stories are stories/ReadyStock.stories.tsx.
//
// The sample: Toko Melati's (12) stock in Gudang Pusat (11 — orders ship from it, returns land in it) and Gudang Cabang
// (14 — a reserve that sends 204 / 205 on to Pusat); every figure comes from one day-by-day simulation, so they agree.

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const QUARTER = "r=2026-08-01..2026-10-31";

const Nothing = at(`?g=product&${QUARTER}`);
const ShopGroup = at(`?g=shop&${QUARTER}`);
const RestockByProduct = at(`?g=product&m=${RESTOCK_ID}&${QUARTER}&s=${RESTOCK_ID}:accepted_value:desc`);
const RestockMonthly = at(`?g=monthly&m=${RESTOCK_ID}&${QUARTER}`);
const RestockByWarehouse = at(`?g=warehouse&m=${RESTOCK_ID}&${QUARTER}`);
const TransferByWarehouse = at(`?g=warehouse&m=${TRANSFER_ID}&${QUARTER}`);
const TransferByProduct = at(`?g=product&m=${TRANSFER_ID}&${QUARTER}`);
const TransferAtCabang = at(`?g=product&m=${TRANSFER_ID}&warehouse=14&${QUARTER}`);
const TransferDaily = at(`?g=daily&m=${TRANSFER_ID}&r=2026-10-01..2026-10-31`);

/** Warehouse Transfer's sixteen, in the owner's order (warehouse-transfer-is-the-owners-sixteen-fields). */
const TRANSFER_FIELDS = [
  "sent_count",
  "sent_value",
  "sent_transaction_count",
  "in_created_count",
  "in_created_value",
  "in_created_transaction_count",
  "out_accepted_count",
  "out_accepted_value",
  "out_accepted_transaction_count",
  "received_count",
  "received_value",
  "received_transaction_count",
  "missing_count",
  "missing_value",
  "broken_count",
  "broken_value",
];
const TRANSFER_VALUES = ["sent_value", "in_created_value", "out_accepted_value", "received_value", "missing_value", "broken_value"];

/** Warehouse Transfer's filter bar: the range, seller, warehouse and product — no supplier, shop, user or account. */
async function hasTransfersFilters(canvas: Canvas) {
  await expect(canvas.getByTestId("analytic-range")).toBeVisible();
  for (const f of ["team", "warehouse", "product"]) {
    await waitFor(() => expect(canvas.getByTestId(`analytic-filter-${f}`)).toBeVisible());
  }
  for (const f of ["supplier", "shop", "user", "account"]) await expect(canvas.queryByTestId(`analytic-filter-${f}`)).toBeNull();
}
const ReturnByProduct = at(`?g=product&m=${RETURN_ID}&${QUARTER}`);
const ReturnByWarehouse = at(`?g=warehouse&m=${RETURN_ID}&${QUARTER}`);
const ReturnByShop = at(`?g=shop&m=${RETURN_ID}&${QUARTER}`);
const ThreeInOneLink = at(`?g=product&m=${RESTOCK_ID},metrics/inventory/lost,${READY_STOCK}&${QUARTER}`);

const meta = {
  title: "Pages/Every Team/Analytic/Inventory metrics",
  component: RestockByProduct,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [
    asTeam(12n),
    () => {
      inventoryMetricCalls.length = 0;
    },
  ],
} satisfies Meta<typeof RestockByProduct>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** "Rp 1.240.000" or "1.240" → 1240000 / 1240 — a figure as id-ID writes it (the sample's figures are whole). */
const num = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));

const column = (canvas: Canvas, field: string): number[] =>
  canvas.getAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${field}$`)).map((c: HTMLElement) => num(c.textContent));

const cell = (canvas: Canvas, key: string, field: string) => num(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);

const headline = (canvas: Canvas, field: string) => num(canvas.getByTestId(`analytic-headline-${field}-value`).textContent);

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

/** A movement's headline is the sum of its rows (the-headline-is-the-sum-of-its-rows); a position's adds across keys. */
async function sumsToHeadline(canvas: Canvas, fields: string[]) {
  for (const field of fields) await expect(headline(canvas, field)).toBe(sum(column(canvas, field)));
}

/** Lost stock's filters, exactly: the range, seller, warehouse, product, supplier — never shop, user or account. */
async function hasLostStocksFilters(canvas: Canvas) {
  await expect(canvas.getByTestId("analytic-range")).toBeVisible();
  for (const f of ["team", "warehouse", "product", "supplier"]) {
    await waitFor(() => expect(canvas.getByTestId(`analytic-filter-${f}`)).toBeVisible());
  }
  for (const f of ["shop", "user", "account"]) await expect(canvas.queryByTestId(`analytic-filter-${f}`)).toBeNull();
}

/** Return Stock's filter bar: the range, seller, warehouse, product, shop and user — no supplier. */
async function hasReturnStocksFilters(canvas: Canvas) {
  await expect(canvas.getByTestId("analytic-range")).toBeVisible();
  for (const f of ["team", "warehouse", "product", "shop", "user"]) {
    await waitFor(() => expect(canvas.getByTestId(`analytic-filter-${f}`)).toBeVisible());
  }
  for (const f of ["supplier", "account"]) await expect(canvas.queryByTestId(`analytic-filter-${f}`)).toBeNull();
}

/** A warehouse's screen: none of `fields` as a tile, a column (sort heading) or a cell. */
async function showsNoValue(canvas: Canvas, fields: string[]) {
  for (const f of fields) {
    await expect(canvas.queryByTestId(`analytic-headline-${f}`)).toBeNull();
    await expect(canvas.queryByTestId(`analytic-sort-${f}`)).toBeNull();
    await expect(canvas.queryAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${f}$`))).toHaveLength(0);
  }
}

async function openInventory(canvas: Canvas) {
  await userEvent.click(canvas.getByTestId("analytic-add-metric"));
  const menu = within(await canvas.findByTestId("analytic-metric-menu"));
  await userEvent.click(menu.getByTestId("analytic-category-inventory"));

  return menu;
}

async function pickGroup(canvas: Canvas, group: string) {
  await userEvent.click(canvas.getByTestId("analytic-group"));
  await waitFor(() => expect(canvas.getByTestId(`analytic-group-option-${group}`)).toBeVisible());
  await userEvent.click(canvas.getByTestId(`analytic-group-option-${group}`));
}

const slug = (id: string) => id.replaceAll("/", "-");

/** Restock's amounts — what a warehouse is not given (every one but the COD it paid). */
const RESTOCK_AMOUNTS = ["ordered_value", "accepted_value", "missing_value", "broken_value", "cancel_value"];

/** Return Stock's fourteen, in the owner's order (return-stock-is-the-owners-fourteen-fields). */
const RETURN_FIELDS = [
  "created_count",
  "created_value",
  "created_transaction_count",
  "back_count",
  "back_value",
  "accepted_cod_amount",
  "accepted_transaction_count",
  "missing_count",
  "missing_value",
  "broken_count",
  "broken_value",
  "cancel_count",
  "cancel_value",
  "cancel_transaction_count",
];

/** Return Stock's amounts — what a warehouse is not given (every one but the COD it paid). */
const RETURN_AMOUNTS = ["created_value", "back_value", "missing_value", "broken_value", "cancel_value"];

/** Return Stock's counts and amounts — movements that add up over the rows (a transaction counts once in each row). */
const RETURN_ADDS = RETURN_FIELDS.filter((f) => !f.endsWith("_transaction_count"));

// ── the catalogue ────────────────────────────────────────────────────────────────────────────────

// THE PICKER — Inventory holds Lost stock and the three, in the tree's order, each SERVED (read off its descriptor) —
// Ready stock no longer (it moved to Assets, given 26's second then); ticking one puts it on the table.
export const TheThreeAreUnderInventory: Story = {
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });

    const menu = await openInventory(canvas);
    const column = within(menu.getByTestId("analytic-category-inventory-metrics"));
    const labels = [
      ["metrics/inventory/lost", "Lost stock"],
      [RESTOCK_ID, "Restock"],
      [TRANSFER_ID, "Warehouse transfer"],
      [RETURN_ID, "Return stock"],
    ] as const;
    for (const [id, label] of labels) {
      await expect(column.getByTestId(`analytic-metric-${slug(id)}`)).toHaveTextContent(new RegExp(`^${label}$`));
      await expect(column.getByTestId(`analytic-metric-${slug(id)}`)).not.toHaveAttribute("data-disabled");
      await expect(metricById(id)?.schema).toBeDefined();
    }
    await expect(column.getAllByTestId(/^analytic-metric-metrics-[a-z_-]+$/)).toHaveLength(labels.length);
    await expect(column.queryByTestId(`analytic-metric-${slug(READY_STOCK)}`)).toBeNull();
    // The values a warehouse is not given are marked by the contract — Restock's five amounts (the COD it paid is not
    // among them — the-restock-metric-is-the-owners-fourteen-fields), then Transfer's six
    // (warehouse-transfer-is-the-owners-sixteen-fields), then Return Stock's five (its COD neither —
    // return-stock-is-the-owners-fourteen-fields).
    await expect(INVENTORY_METRICS.flatMap((d) => d.fields.filter((f) => f.warehouseHidden).map((f) => f.name))).toEqual([
      "ordered_value",
      "accepted_value",
      "missing_value",
      "broken_value",
      "cancel_value",
      "sent_value",
      "in_created_value",
      "out_accepted_value",
      "received_value",
      "missing_value",
      "broken_value",
      "created_value",
      "back_value",
      "missing_value",
      "broken_value",
      "cancel_value",
    ]);

    await userEvent.click(column.getByTestId(`analytic-metric-${slug(RESTOCK_ID)}`));
    await waitFor(() => expect(canvas.getByTestId(`analytic-chip-${slug(RESTOCK_ID)}`)).toHaveTextContent("Restock"));
    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(1), { timeout: 6000 });
  },
};

// BY SHOP ONLY RETURN STOCK — Restock keeps Lost stock's groups, Transfer them less the supplier
// (warehouse-transfer-is-the-owners-sixteen-fields): under By shop each is greyed, with why. Return Stock groups by shop
// and by user, and no longer by supplier (return-stock-is-the-owners-fourteen-fields).
export const OnlyReturnStockGroupsByShop: Story = {
  render: () => <ShopGroup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });

    const menu = await openInventory(canvas);
    for (const id of [RESTOCK_ID, TRANSFER_ID]) {
      await expect(menu.getByTestId(`analytic-metric-${slug(id)}`)).toHaveAttribute("data-disabled");
      await expect(menu.getByTestId(`analytic-metric-${slug(id)}-reason`)).toHaveTextContent("shops");
      await expect(metricById(id)?.supportedGroupBy).toEqual([
        "summary",
        "daily",
        "weekly",
        "monthly",
        "yearly",
        "product",
        ...(id === TRANSFER_ID ? [] : ["supplier"]),
        "team",
        "warehouse",
      ]);
    }
    await expect(menu.getByTestId(`analytic-metric-${slug(RETURN_ID)}`)).not.toHaveAttribute("data-disabled");
    await expect(metricById(RETURN_ID)?.supportedGroupBy).toEqual([
      "summary",
      "daily",
      "weekly",
      "monthly",
      "yearly",
      "product",
      "team",
      "shop",
      "user",
      "warehouse",
    ]);
  },
};

// EACH OF THE THREE TAKES ITS FILTERS — swapped one for the next on the same table: Restock keeps Lost stock's bar (the
// range, seller, warehouse, product and supplier), Transfer's is that bar less the supplier
// (warehouse-transfer-is-the-owners-sixteen-fields), Return Stock's is the range, seller, warehouse, product, shop and
// user (return-stock-is-the-owners-fourteen-fields).
export const EachTakesItsFilters: Story = {
  render: () => <RestockByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await hasLostStocksFilters(canvas);

    const order = [RESTOCK_ID, TRANSFER_ID, RETURN_ID];
    for (let i = 1; i < order.length; i++) {
      const menu = await openInventory(canvas);
      await userEvent.click(menu.getByTestId(`analytic-metric-${slug(order[i]!)}`));
      await userEvent.click(menu.getByTestId("analytic-metric-done"));
      await userEvent.click(canvas.getByTestId(`analytic-chip-${slug(order[i - 1]!)}-remove`));

      await waitFor(() => expect(canvas.queryByTestId(`analytic-chip-${slug(order[i - 1]!)}`)).toBeNull());
      await expect(canvas.getByTestId(`analytic-chip-${slug(order[i]!)}`)).toBeVisible();
      await (order[i] === RETURN_ID ? hasReturnStocksFilters(canvas) : hasTransfersFilters(canvas));
    }
  },
};

// ONE CALL ANSWERS THEM TOGETHER (one-call-answers-every-asked-metric) — a link naming Restock, Lost stock and Ready
// stock (now under Assets, still inventory_service's) opens all three on one table, each answered in its own oneof case
// by the same MetricData.
export const ThreeOnOneTable: Story = {
  render: () => <ThreeInOneLink />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    for (const id of [RESTOCK_ID, "metrics/inventory/lost", READY_STOCK]) {
      await expect(canvas.getByTestId(`analytic-chip-${slug(id)}`)).toBeVisible();
    }
    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await expect(cell(canvas, "205", "accepted_count")).toBeGreaterThan(0);
    await expect(cell(canvas, "205", "on_hand_count")).toBe(
      readyReport("12", "product", { from: "2026-08-01", to: "2026-10-31" }).get("205")?.units ?? 0,
    );
    // Lost stock's units lost — Restock has no lost field any more (the-restock-metric-is-the-owners-fourteen-fields,
    // owner B), so the one `lost_count` column is Lost stock's.
    await expect(canvas.getAllByTestId("analytic-cell-205-lost_count")).toHaveLength(1);
    await expect(
      inventoryMetricCalls.some((c) => c.rpc === "metricData" && c.metricIds.join(",") === `${RESTOCK_ID},${READY_STOCK}`),
    ).toBe(true);
  },
};

// ── Restock ──────────────────────────────────────────────────────────────────────────────────────

// BY PRODUCT — units and value accepted onto the racks, and what the door found broken or missing; a quarter, the most
// value first, each product named by ProductByIds; the headline the sum of the rows.
export const RestockByProductStory: Story = {
  name: "Restock by product",
  render: () => <RestockByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(6);
    for (const f of ["accepted_count", "accepted_value", "broken_count", "missing_count"]) {
      await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
      await expect(canvas.getByTestId(`analytic-headline-${f}`)).toBeVisible();
    }
    const values = column(canvas, "accepted_value");
    await expect([...values].sort((a, b) => b - a)).toEqual(values);
    await expect(canvas.getByTestId("analytic-rows-line")).toHaveTextContent("Rows: products with restock in this period");
    await sumsToHeadline(canvas, ["accepted_count", "accepted_value", "broken_count", "missing_count"]);
    await expect(inventoryMetricCalls.find((c) => c.rpc === "metricSearch")?.sortField).toBe("accepted_value");
  },
};

// THE GROUP SWITCH — the same Restock read by month, then by warehouse (where it was received: Gudang Pusat and Gudang
// Cabang), then by product, and back to months (an id group to a time group, #43); the metric stays on the table under
// every group, and the headline never moves.
export const RestockSwitchesGroup: Story = {
  render: () => <RestockMonthly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(3);
    await expect(canvas.getAllByTestId(/^analytic-row-/)[0]).toHaveAttribute("data-testid", "analytic-row-2026-10-01");
    await sumsToHeadline(canvas, ["accepted_count", "accepted_value"]);
    const accepted = headline(canvas, "accepted_count");

    await pickGroup(canvas, "warehouse");
    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(2));
    await waitFor(() => expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("analytic-row-14")).toHaveTextContent("Gudang Cabang");
    await expect(canvas.getByTestId(`analytic-chip-${slug(RESTOCK_ID)}`)).toBeVisible();
    await sumsToHeadline(canvas, ["accepted_count", "accepted_value"]);
    await expect(headline(canvas, "accepted_count")).toBe(accepted);

    await pickGroup(canvas, "product");
    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(6));
    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await sumsToHeadline(canvas, ["accepted_count", "accepted_value"]);
    await expect(headline(canvas, "accepted_count")).toBe(accepted);

    await pickGroup(canvas, "monthly");
    await waitFor(() => expect(canvas.getByTestId("analytic-row-2026-10-01")).toHaveTextContent("Oct 2026"));
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(3);
    await expect(headline(canvas, "accepted_count")).toBe(accepted);
  },
};

// A WAREHOUSE READS ITS OWN, IN UNITS — Gudang Pusat sees what it accepted and what its door found, never what the goods
// cost the seller: no value tile, column or sort (the value comes back unset).
export const RestockAWarehouseReadsUnits: Story = {
  render: () => <RestockByWarehouse />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(1);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat"));
    await expect(cell(canvas, "11", "accepted_count")).toBeGreaterThan(0);
    await expect(headline(canvas, "accepted_count")).toBe(cell(canvas, "11", "accepted_count"));
    for (const f of ["accepted_count", "broken_count", "missing_count"]) await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
    await showsNoValue(canvas, RESTOCK_AMOUNTS);
  },
};

// A LINK SORTED BY VALUE, OPENED BY A WAREHOUSE — the seller's link ranks products by value accepted; Gudang Pusat opens
// it on its default instead of the server's refusal — created count, Restock's first field (as the accepted
// Pages/Analytic/Restock pins) — and never asks to rank by a value.
export const RestockAWarehouseOpensAValueSortedLink: Story = {
  render: () => <RestockByProduct />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await expect(canvas.getByTestId("analytic-rows-line")).toHaveTextContent("Rows: products with restock in this period");
    const units = column(canvas, "ordered_count");
    await expect([...units].sort((a, b) => b - a)).toEqual(units);
    await showsNoValue(canvas, RESTOCK_AMOUNTS);
    const searches = inventoryMetricCalls.filter((c) => c.rpc === "metricSearch");
    await expect(searches.length).toBeGreaterThan(0);
    await expect(searches.every((c) => c.sortField === "ordered_count")).toBe(true);
  },
};

// ON A PHONE — each product a block of its figures (Restock's fourteen — Pages/Analytic/Restock reads the rest).
export const RestockOnAPhone: Story = {
  render: () => <RestockByProduct />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Accepted amount");
    await expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Missing count");
  },
};

// ── Transfer ─────────────────────────────────────────────────────────────────────────────────────

// BY WAREHOUSE — each warehouse shows its OUT side and its IN side: Gudang Cabang sends its reserve on to Gudang Pusat,
// Pusat sends 201 back now and then. Every one of the sixteen sums to the headline — a transfer's side sits in one
// warehouse's row, so its transactions too — and across the two, out created equals in created.
export const TransferByWarehouseStory: Story = {
  name: "Transfer by warehouse",
  render: () => <TransferByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(2);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat"));
    for (const w of ["11", "14"]) {
      await expect(cell(canvas, w, "sent_count")).toBeGreaterThan(0);
      await expect(cell(canvas, w, "received_count")).toBeGreaterThan(0);
    }
    // Cabang sends far more than it gets back; Pusat the other way round.
    await expect(cell(canvas, "14", "sent_count")).toBeGreaterThan(cell(canvas, "14", "received_count"));
    await expect(cell(canvas, "11", "received_count")).toBeGreaterThan(cell(canvas, "11", "sent_count"));
    await sumsToHeadline(canvas, TRANSFER_FIELDS);
    await expect(headline(canvas, "sent_count")).toBe(headline(canvas, "in_created_count"));
    await expect(headline(canvas, "sent_transaction_count")).toBe(headline(canvas, "in_created_transaction_count"));
    // Out accepted under the sender, in accepted and the door's missing under the receiver.
    await expect(headline(canvas, "out_accepted_count")).toBe(headline(canvas, "received_count"));
    await expect(cell(canvas, "14", "missing_count") + cell(canvas, "11", "missing_count")).toBe(headline(canvas, "missing_count"));
    await expect(cell(canvas, "14", "in_created_count")).toBe(cell(canvas, "11", "sent_count"));
  },
};

// THE WAREHOUSE FILTER MATCHES EITHER SIDE — Gudang Cabang picked: what it sent AND what it received, product by product.
export const TransferEitherSide: Story = {
  render: () => <TransferAtCabang />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-row-201")).toHaveTextContent("Kaos Polos Hitam"));
    // 201 only ever comes IN to Cabang; 204 and 205 only go OUT.
    await expect(cell(canvas, "201", "received_count")).toBeGreaterThan(0);
    await expect(cell(canvas, "201", "sent_count")).toBe(0);
    await expect(cell(canvas, "205", "sent_count")).toBeGreaterThan(0);
    await expect(cell(canvas, "205", "received_count")).toBe(0);
    await expect(headline(canvas, "sent_count")).toBeGreaterThan(0);
    await expect(headline(canvas, "received_count")).toBeGreaterThan(0);
  },
};

// DAILY — created counts on the day the units leave the sender (the create), accepted on the receiver's accept day; every
// field a movement, so the headline is the month's days added up — in transit left the metric for Assets ▸ Ongoing
// Stock, so there is no position, and no Positions graph.
export const TransferDailyIsMovementsOnly: Story = {
  render: () => <TransferDaily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(20);
    await expect(canvas.getAllByTestId(/^analytic-row-/)[0]).toHaveAttribute("data-testid", "analytic-row-2026-10-31");
    for (const field of ["sent_count", "received_count", "sent_transaction_count", "received_transaction_count"]) {
      await expect(headline(canvas, field)).toBeGreaterThan(0);
    }
    await expect(canvas.queryByTestId("analytic-headline-in_transit_count")).toBeNull();

    await userEvent.click(canvas.getByTestId("analytic-view-graph"));
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-count")).toBeVisible());
    await expect(canvas.getByTestId("analytic-graph-count")).toHaveTextContent("Counts");
    await expect(canvas.getByTestId("analytic-graph-money")).toBeVisible();
    await expect(canvas.queryByTestId("analytic-graph-unitsPosition")).toBeNull();
    await expect(canvas.queryByTestId("analytic-graph-position")).toBeNull();
  },
};

// A WAREHOUSE READS ITS OWN SIDE, IN UNITS — Gudang Pusat: its counts and transactions, out and in; no amount.
export const TransferAWarehouseReadsUnits: Story = {
  render: () => <TransferByWarehouse />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(1);
    await expect(cell(canvas, "11", "received_count")).toBeGreaterThan(0);
    await expect(cell(canvas, "11", "received_transaction_count")).toBeGreaterThan(0);
    await expect(canvas.getByTestId("analytic-headline-sent_transaction_count")).toBeVisible();
    await showsNoValue(canvas, TRANSFER_VALUES);
  },
};

// A WAREHOUSE ON A PHONE — Gudang Pusat's products as blocks, under *Warehouse transfer*: its counts and transactions in
// the owner's words, out and in, no amount line.
export const TransferAWarehouseOnAPhone: Story = {
  render: () => <TransferByProduct />,
  beforeEach: [asTeam(11n)],
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    const first = canvas.getAllByTestId(/^analytic-row-/)[0]!;
    await expect(first).toHaveTextContent("Warehouse transfer");
    await expect(first).toHaveTextContent("Transfer out created count");
    await expect(first).toHaveTextContent("Transfer in accepted count");
    await expect(first).toHaveTextContent("Transfer in accepted transaction");
    await expect(first).not.toHaveTextContent(/amount/i);
    await showsNoValue(canvas, TRANSFER_VALUES);
  },
};

// ── Return Stock ─────────────────────────────────────────────────────────────────────────────────

// BY PRODUCT — the owner's fourteen, in his order (return-stock-is-the-owners-fourteen-fields): created on the day the
// order is marked return, accepted (back on the shelf), its COD, missing and broken on the accept day, a cancel the day a
// marked return goes lost; the counts and amounts add up to the headline.
export const ReturnByProductStory: Story = {
  name: "Return Stock by product",
  render: () => <ReturnByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(3));
    await expect(
      canvas
        .getAllByTestId(/^analytic-sort-/)
        .map((h: HTMLElement) => h.dataset.testid!.replace("analytic-sort-", ""))
        .filter((f: string) => f !== "key"),
    ).toEqual(RETURN_FIELDS);
    for (const f of ["created_count", "back_count", "broken_count", "cancel_count"]) {
      await expect(sum(column(canvas, f))).toBeGreaterThan(0);
    }
    await sumsToHeadline(canvas, RETURN_ADDS);
  },
};

// ONE RETURN WAREHOUSE — every return lands where the seller's returns go (only-the-return-warehouse-accepts-a-return):
// created and cancel under the return warehouse, the accept's figures under the accepting one — here the same.
export const ReturnLandsAtTheReturnWarehouse: Story = {
  render: () => <ReturnByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(1);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat"));
    await sumsToHeadline(canvas, RETURN_ADDS);
  },
};

// THE RETURN WAREHOUSE READS COUNTS — created, accepted, missing, broken and cancel counts, the transactions and the COD
// it paid (the-warehouse-sees-the-cod-it-paid); never an amount the order took the units at.
export const ReturnAWarehouseReadsUnits: Story = {
  render: () => <ReturnByWarehouse />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(cell(canvas, "11", "back_count")).toBeGreaterThan(0);
    await expect(headline(canvas, "back_count")).toBe(cell(canvas, "11", "back_count"));
    for (const f of ["created_count", "accepted_cod_amount", "accepted_transaction_count", "cancel_count"]) {
      await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
    }
    await showsNoValue(canvas, RETURN_AMOUNTS);
  },
};

// BY SHOP, THEN BY USER — Return Stock's own groups (return-stock-is-the-owners-fourteen-fields): each return under its
// order's shop and creator (a-metrics-user-is-the-orders-creator); the metric stays on the table through the switch.
export const ReturnByShopThenUser: Story = {
  name: "Return Stock by shop, then by user",
  render: () => <ReturnByShop />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(1));
    await sumsToHeadline(canvas, ["created_count", "back_count", "cancel_count"]);

    await pickGroup(canvas, "user");
    await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-(61|62|65)$/).length).toBeGreaterThan(1), { timeout: 6000 });
    await expect(canvas.getByTestId(`analytic-chip-${slug(RETURN_ID)}`)).toBeVisible();
    await sumsToHeadline(canvas, ["created_count", "back_count", "cancel_count"]);
  },
};

// ON A PHONE — each product a block of its figures, in the owner's words.
export const ReturnOnAPhone: Story = {
  render: () => <ReturnByProduct />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getAllByTestId(/^analytic-row-/)[0]).toHaveTextContent("Created count");
    await expect(canvas.getAllByTestId(/^analytic-row-/)[0]).toHaveTextContent("Accepted COD amount");
  },
};
