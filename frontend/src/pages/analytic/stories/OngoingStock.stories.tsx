import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { dayKey } from "../../../../.storybook/fixtures";
import { inventoryMetricCalls } from "../../../../.storybook/inventoryAnalyticStub";
import { CABANG, KENANGA, MELATI, ONGOING_STOCK, PUSAT, ongoingReport } from "../../../../.storybook/ongoingStockFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import {
  ASSET_METRICS,
  METRIC_CATEGORIES,
  PROTOTYPE_CATEGORIES,
  PROTOTYPE_METRICS,
  metricById,
  metricCategories,
} from "../../../features/analytic/catalogue";
import { timeSpine } from "../../../features/analytic/provider";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { AnalyticPage } from "../index";
import { LIVE_CATEGORIES, categoriesIn, openMenu } from "./liabilityKit";

// ASSETS ▸ ONGOING STOCK — LIVE (backlog #518, on the prototype the owner accepted as drawn, #516): Analitik's seventh
// category, **Aset**, LAST — after Hutang & Piutang — holding Stok siap (moved from Inventaris, ReadyStock.stories.tsx)
// and then **Stok dalam perjalanan** (*Ongoing stock*): a selling
// team's stock on the way (restocks, warehouse transfers, returns) as three POSITIONS at a period's end, never summed —
// Transaksi · Unit · Nilai dalam perjalanan (analytic-gains-an-assets-category; acceptance
// docs/acceptances/analytic/asset_metric.md, givens 1 and 19 the screen's). Grouped by Penjual · Pemasok · Produk ·
// Gudang · Harian · Mingguan · Bulanan · Tahunan; a warehouse is given the two counts, never the amount.
//
// Served by inventory_service (`metrics/inventory/ongoing`, backlog #517) and read over the real wire path: the Storybook
// stub (inventoryAnalyticStub.ts) answers from the accepted prototype's made-up book, .storybook/ongoingStockFixtures.ts
// — its header lists the worked fortnight — and every story checks the screen against its ONE pure fold, `ongoingReport`.
// Indonesian (`globals.locale: "id"`).

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const TODAY = dayKey(0);
const WEEK_FROM = dayKey(6);
const WEEK = `r=${WEEK_FROM}..${TODAY}`;
const MONTHS_FROM = dayKey(120);
const YEAR_FROM = dayKey(364);
const M = `m=${ONGOING_STOCK}`;

const Nothing = at(`?g=daily&${WEEK}`);
const Daily = at(`?g=daily&${M}&${WEEK}`);
const Monthly = at(`?g=monthly&${M}&r=${MONTHS_FROM}..${TODAY}`);
const Yearly = at(`?g=yearly&${M}&r=${YEAR_FROM}..${TODAY}`);
const ByProduct = at(`?g=product&${M}&${WEEK}`);
const BySupplier = at(`?g=supplier&${M}&${WEEK}`);
const ByWarehouse = at(`?g=warehouse&${M}&${WEEK}`);
const BySeller = at(`?g=team&${M}&${WEEK}`);
const DailyGraph = at(`?g=daily&${M}&${WEEK}&v=graph`);
const ShopGroup = at(`?g=shop&${WEEK}`);
const RankedByAmount = at(`?g=product&${M}&${WEEK}&s=${ONGOING_STOCK}:ongoing_amount:desc`);

const callsCleared = () => {
  inventoryMetricCalls.length = 0;
};

const meta = {
  title: "Pages/Every Team/Analytic/Assets/Ongoing stock",
  component: Daily,
  parameters: { dataRouter: true, signedIn: true },
  globals: { locale: "id" },
  beforeEach: [asTeam(BigInt(MELATI)), asRole(Role.SELLING_OWNER), callsCleared],
} satisfies Meta<typeof Daily>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

const PHONE = { locale: "id", viewport: { value: "mobile2" } };
const AS_PUSAT = [asTeam(BigInt(PUSAT)), asRole(Role.WAREHOUSE_OWNER)];
const FIELDS = [
  ["ongoing_transaction_count", "transactions"],
  ["ongoing_count", "units"],
  ["ongoing_amount", "amount"],
] as const;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** "Rp 3.625.000" / "108" → the whole number as written (no figure here is negative). */
const num = (text: string | null) => Number((text ?? "").replace(/[^\d]/g, ""));
const cell = (canvas: Canvas, key: string, field: string) => num(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);
const headline = (canvas: Canvas, field: string) => num(canvas.getByTestId(`analytic-headline-${field}-value`).textContent);

/**
 * Every row and the headline read what the fold gives the reader — a warehouse no amount anywhere: no tile, no column
 * heading, no cell (given 19's shape).
 */
async function readsTheBook(canvas: Canvas, reader: string, group: Parameters<typeof ongoingReport>[1], from: string, to: string) {
  const isWarehouse = reader === PUSAT || reader === CABANG;
  const shown = FIELDS.filter(([f]) => !(isWarehouse && f === "ongoing_amount"));
  const rows = ongoingReport(reader, group, { from, to });
  for (const [key, want] of rows) {
    for (const [field, js] of shown) await expect(cell(canvas, key, field)).toBe(want[js]);
  }
  const total = ongoingReport(reader, "summary", { from, to }).get("") ?? { transactions: 0, units: 0, amount: 0 };
  for (const [field, js] of shown) await expect(headline(canvas, field)).toBe(total[js]);
  if (isWarehouse) {
    await expect(canvas.queryByTestId("analytic-headline-ongoing_amount")).toBeNull();
    await expect(canvas.queryByTestId("analytic-sort-ongoing_amount")).toBeNull();
    await expect(canvas.queryAllByTestId(/^analytic-cell-.+-ongoing_amount$/)).toHaveLength(0);
  }

  return { rows, total };
}

// 01 · THE PICKER — Aset comes LAST, right after Hutang & Piutang, and holds Stok siap FIRST (moved from Inventaris —
// ready-stock-moves-to-assets-with-its-change), then Stok dalam perjalanan: what is on the shelf, then what is on the
// way (acceptance given 26's first then). LIVE — no prototype flag: the category and both metrics are in the catalogue,
// and the prototype lists are empty again. The play ends with the category open: the picker's picture.
export const Picker: Story = {
  name: "01 · Picker — Aset last: Stok siap, Stok dalam perjalanan (given 26)",
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });

    // Compared as booleans: a failing match on a MetricDef would print its whole generated descriptor graph.
    await expect(PROTOTYPE_CATEGORIES.length + PROTOTYPE_METRICS.length).toBe(0);
    await expect(metricCategories() === METRIC_CATEGORIES).toBe(true);
    await expect(METRIC_CATEGORIES.at(-1)).toBe("asset");
    await expect(ASSET_METRICS.map((m) => m.metricId)).toEqual(["metrics/inventory/ready", ONGOING_STOCK]);

    const menu = await openMenu(canvas);
    await expect(categoriesIn(menu)).toEqual(LIVE_CATEGORIES);
    await expect(LIVE_CATEGORIES.at(-1)).toBe("asset");
    const liability = menu.getByTestId("analytic-category-liability");
    const asset = menu.getByTestId("analytic-category-asset");
    await expect(liability.nextElementSibling).toBe(asset);
    await expect(asset).toHaveTextContent(i18n.t("analytic.category.asset"));

    await userEvent.click(asset);
    await expect(asset).toHaveAttribute("aria-pressed", "true");
    const list = within(menu.getByTestId("analytic-category-asset-metrics"));
    const metrics = list.getAllByTestId(/^analytic-metric-metrics-[a-z_-]+$/);
    await expect(metrics.map((m) => m.getAttribute("data-testid"))).toEqual([
      "analytic-metric-metrics-inventory-ready",
      "analytic-metric-metrics-inventory-ongoing",
    ]);
    await expect(metrics[0]).toHaveTextContent(i18n.t("analytic.metric.readyStock"));
    await expect(metrics[1]).toHaveTextContent(i18n.t("analytic.metric.ongoingStock"));

    // SERVED — read off InventoryOngoingMetric's descriptor: two units positions and the amount, a position a
    // warehouse is not given (optional on the wire); the four id groups and the four time groups; no shop.
    const def = metricById(ONGOING_STOCK)!;
    await expect(def.schema !== undefined && def.category === "asset" && def.labelKey === "ongoingStock").toBe(true);
    await expect(def.fields.map((f) => [f.name, f.kind, f.canSort, f.warehouseHidden])).toEqual([
      ["ongoing_transaction_count", "unitsPosition", true, false],
      ["ongoing_count", "unitsPosition", true, false],
      ["ongoing_amount", "position", true, true],
    ]);
    await expect(def.supportedGroupBy).toEqual(["summary", "daily", "weekly", "monthly", "yearly", "product", "supplier", "team", "warehouse"]);
    await expect(def.supportedFilters).toEqual(["dateRange", "team", "warehouse", "product", "supplier"]);
  },
};

// 02 · HARIAN — a week of Toko Melati: each day reads what was on the way at its END. Today R-1 was accepted, so
// yesterday's 5 transactions · 148 units fall to today's 4 · 108 · Rp 3.625.000 (R-2, T-2, R-3, RT-2). The headline is
// TODAY's position — never the week's days added up.
export const DailyAsSeller: Story = {
  name: "02 · Daily, a week — Toko Melati",
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(7);

    const { rows } = await readsTheBook(canvas, MELATI, "daily", WEEK_FROM, TODAY);
    await expect([...rows.values()].map((r) => r.transactions)).toEqual([4, 3, 4, 3, 4, 5, 4]);
    await expect(cell(canvas, dayKey(1), "ongoing_count")).toBe(148);
    await expect(cell(canvas, TODAY, "ongoing_transaction_count")).toBe(4);
    await expect(cell(canvas, TODAY, "ongoing_count")).toBe(108);
    await expect(cell(canvas, TODAY, "ongoing_amount")).toBe(3_625_000);
    await expect(headline(canvas, "ongoing_count")).toBe(108);

    // The metric heads its three fields in their short words (the-analytic-table-heads-each-metric-over-its-fields).
    await expect(canvas.getByTestId("analytic-head-metric-metrics-inventory-ongoing")).toHaveTextContent(i18n.t("analytic.metric.ongoingStock"));
    await expect(canvas.getByTestId("analytic-sort-ongoing_count")).toHaveTextContent(i18n.t("analytic.fieldShort.ongoingStock.ongoing_count"));
    await expect(canvas.getByTestId("analytic-headline-ongoing_amount")).toHaveTextContent(
      i18n.t("analytic.fieldOf.ongoingStock.ongoing_amount"),
    );
  },
};

// 03 · BULANAN — each month reads at its LAST day (this one at today): a month is never the sum of its days.
export const MonthlyAsSeller: Story = {
  name: "03 · Monthly — each month's end",
  render: () => <Monthly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(MONTHS_FROM, TODAY, "monthly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);

    await readsTheBook(canvas, MELATI, "monthly", MONTHS_FROM, TODAY);
    await expect(cell(canvas, keys.at(-1)!, "ongoing_count")).toBe(108);
    await expect(headline(canvas, "ongoing_amount")).toBe(3_625_000);
  },
};

// 04 · TAHUNAN — the last 365 days: last year at its 31 December, this year at today.
export const YearlyAsSeller: Story = {
  name: "04 · Yearly — each year's end",
  render: () => <Yearly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(YEAR_FROM, TODAY, "yearly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);

    await readsTheBook(canvas, MELATI, "yearly", YEAR_FROM, TODAY);
    await expect(cell(canvas, keys.at(-1)!, "ongoing_transaction_count")).toBe(4);
  },
};

// 05 · PER PRODUK — what is on the way TODAY, per product. Nothing chosen: the screen's own rule sorts by the first
// field, Transaksi. Sepatu Kanvas is on two transactions (R-2 and T-2), and R-3 and RT-2 each touch two products: a
// transaction counts once in EACH row it touches, so the rows' 6 transactions are more than the headline's 4.
export const ByProductAsSeller: Story = {
  name: "05 · By product — Toko Melati",
  render: () => <ByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { rows, total } = await readsTheBook(canvas, MELATI, "product", WEEK_FROM, TODAY);

    await expect(canvas.getAllByTestId(/^analytic-row-/).map((r) => r.getAttribute("data-testid"))).toEqual(
      ["205", "206", "204", "203", "201"].map((k) => `analytic-row-${k}`),
    );
    await expect(cell(canvas, "205", "ongoing_transaction_count")).toBe(2);
    await expect(cell(canvas, "205", "ongoing_count")).toBe(16);
    await expect([...rows.values()].reduce((s, r) => s + r.transactions, 0)).toBe(6);
    await expect(total.transactions).toBe(4);
    await expect([...rows.values()].reduce((s, r) => s + r.units, 0)).toBe(total.units);
  },
};

// 06 · PER PEMASOK — a restock under its own supplier, a transfer's and a return's units under their batch's.
export const BySupplierAsSeller: Story = {
  name: "06 · By supplier — Toko Melati",
  render: () => <BySupplier />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, MELATI, "supplier", WEEK_FROM, TODAY);
    await expect(cell(canvas, "31", "ongoing_transaction_count")).toBe(3);
    await expect(cell(canvas, "31", "ongoing_count")).toBe(17);
  },
};

// 07 · PER GUDANG, AS THE SELLER — where the stock HEADS: R-2 to Gudang Cabang; T-2 (from Cabang), R-3 and RT-2 to
// Gudang Pusat. One warehouse per transaction, so here the rows do add up to the headline.
export const ByWarehouseAsSeller: Story = {
  name: "07 · By warehouse — as Toko Melati",
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { rows, total } = await readsTheBook(canvas, MELATI, "warehouse", WEEK_FROM, TODAY);
    await expect(cell(canvas, PUSAT, "ongoing_transaction_count")).toBe(3);
    await expect(cell(canvas, PUSAT, "ongoing_count")).toBe(96);
    await expect(cell(canvas, CABANG, "ongoing_amount")).toBe(2_160_000);
    await expect([...rows.values()].reduce((s, r) => s + r.transactions, 0)).toBe(total.transactions);

    // The rows line in Ongoing stock's own words: what is STILL on the way at the range's end — a position, never
    // "had some in this period" (the accepted prototype's rows-line row, ⚠ my spec).
    await expect(canvas.getByTestId("analytic-rows-line")).toHaveTextContent(
      i18n.t("analytic.rowsLineOf.ongoingStock", { group: i18n.t("analytic.groupPlural.warehouse") }),
    );
  },
};

// 08 · PER GUDANG, AS THE WAREHOUSE — Gudang Pusat reads what heads to IT (both sellers'): one row, itself — 4
// transactions, 116 units — and no Nilai anywhere: no tile, no column, no cell (a-warehouse-sees-no-seller-money).
export const ByWarehouseAsWarehouse: Story = {
  name: "08 · By warehouse — as Gudang Pusat (no Nilai)",
  beforeEach: AS_PUSAT,
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, PUSAT, "warehouse", WEEK_FROM, TODAY);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(1);
    await expect(cell(canvas, PUSAT, "ongoing_transaction_count")).toBe(4);
    await expect(cell(canvas, PUSAT, "ongoing_count")).toBe(116);
  },
};

// 09 · PER PENJUAL, AS THE WAREHOUSE — the sellers whose stock heads to Gudang Pusat (acceptance given 16's shape).
export const BySellerAsWarehouse: Story = {
  name: "09 · By seller — as Gudang Pusat",
  beforeEach: AS_PUSAT,
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, PUSAT, "team", WEEK_FROM, TODAY);
    await expect(cell(canvas, MELATI, "ongoing_count")).toBe(96);
    await expect(cell(canvas, KENANGA, "ongoing_count")).toBe(20);
  },
};

// 10 · HARIAN, AS THE WAREHOUSE — acceptance given 19 (`frontend`): `warehouse:owner`, group daily, add Ongoing stock →
// no ongoing amount column.
export const DailyAsWarehouse: Story = {
  name: "10 · Daily — as Gudang Pusat, no amount column (given 19)",
  beforeEach: AS_PUSAT,
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, PUSAT, "daily", WEEK_FROM, TODAY);
    await expect(canvas.getByTestId("analytic-sort-ongoing_count")).toBeVisible();
  },
};

// 11 · THE GRAPH — the two counts in *Posisi (unit)*, the amount in *Posisi (Rp)*: positions, each point a day's end.
export const Graph: Story = {
  name: "11 · Graph — positions",
  render: () => <DailyGraph />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-unitsPosition")).toBeVisible(), { timeout: 6000 });
    await expect(canvas.getByTestId("analytic-graph-position")).toBeVisible();
    await expect(canvas.queryByTestId("analytic-graph-count")).toBeNull();
  },
};

// 12 · ON A PHONE, HARIAN — each day a block, Transaksi · Unit · Nilai under the metric's name.
export const PhoneDaily: Story = {
  name: "12 · Phone · Daily",
  render: () => <Daily />,
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId(`analytic-row-${TODAY}`)).toHaveTextContent(i18n.t("analytic.metric.ongoingStock"));
    await expect(cell(canvas, TODAY, "ongoing_count")).toBe(108);
  },
};

// 13 · ON A PHONE, PER PRODUK.
export const PhoneByProduct: Story = {
  name: "13 · Phone · By product",
  render: () => <ByProduct />,
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, MELATI, "product", WEEK_FROM, TODAY);
  },
};

// A CS READS IT TOO — every member reads every metric of their team (every-member-reads-every-metric-of-their-team);
// Ongoing stock has no narrower policy, unlike Hutang & Piutang.
export const CsIsOffered: Story = {
  name: "A CS is offered it",
  beforeEach: [asRole(Role.SELLING_CS)],
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });
    const menu = await openMenu(canvas);
    await expect(categoriesIn(menu).at(-1)).toBe("asset");
  },
};

// NO SHOP GROUP — Lost stock's groups, as Ready stock's: under Per Toko both Assets metrics are greyed, with why.
export const NeitherGroupsByShop: Story = {
  name: "Per Toko — both Assets metrics greyed",
  render: () => <ShopGroup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });
    const menu = await openMenu(canvas);
    await userEvent.click(menu.getByTestId("analytic-category-asset"));
    for (const slug of ["metrics-inventory-ready", "metrics-inventory-ongoing"]) {
      await expect(menu.getByTestId(`analytic-metric-${slug}`)).toHaveAttribute("data-disabled");
      await expect(menu.getByTestId(`analytic-metric-${slug}-reason`)).toHaveTextContent(
        i18n.t("analytic.cannotGroup", { group: i18n.t("analytic.groupPlural.shop") }),
      );
    }
  },
};

// A WAREHOUSE OPENS A LINK RANKED BY THE AMOUNT — it is never given Nilai, so the screen ranks by a field it IS given
// instead of failing, and never asks the service to rank by the amount (the server would refuse it).
export const AWarehouseOpensALinkRankedByTheAmount: Story = {
  name: "As Gudang Pusat — a link ranked by Nilai opens ranked by a count",
  beforeEach: AS_PUSAT,
  render: () => <RankedByAmount />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await readsTheBook(canvas, PUSAT, "product", WEEK_FROM, TODAY);
    await expect(inventoryMetricCalls.some((c) => c.sortField === "ongoing_amount")).toBe(false);
    await expect(inventoryMetricCalls.some((c) => c.rpc === "metricSearch" && c.metricIds[0] === ONGOING_STOCK)).toBe(true);
  },
};
