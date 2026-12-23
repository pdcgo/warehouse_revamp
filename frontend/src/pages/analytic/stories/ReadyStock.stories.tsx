import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { dayKey } from "../../../../.storybook/fixtures";
import { inventoryMetricCalls } from "../../../../.storybook/inventoryAnalyticStub";
import { CABANG, KENANGA, MELATI, PUSAT } from "../../../../.storybook/ongoingStockFixtures";
import { asTeam, routedPage } from "../../../../.storybook/pageStory";
import { READY_STOCK, type ReadyFigures, readyReport } from "../../../../.storybook/readyStockFixtures";
import { asRole } from "../../../../.storybook/sessionScenario";
import { ASSET_METRICS, INVENTORY_METRICS, metricById } from "../../../features/analytic/catalogue";
import { timeSpine } from "../../../features/analytic/provider";
import { GroupType } from "../../../gen/warehouse/analytic_base/v1/analytic_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import { AnalyticPage } from "../index";
import { openMenu } from "./liabilityKit";

// ASSETS ▸ READY STOCK — LIVE (backlog #518, on the prototype the owner accepted as drawn, #516): Stok siap MOVED from
// Inventaris into Aset, FIRST in it (then Stok dalam perjalanan — OngoingStock.stories.tsx), and gained two fields — Unit siap ·
// Nilai siap (today's two positions) · Perubahan unit · Perubahan nilai: the period's END minus its START, a movement that
// adds up (ready-stock-moves-to-assets-with-its-change; acceptance docs/acceptances/analytic/asset_metric.md, givens 20,
// 26 and 27 the screen's). Its id stays `metrics/inventory/ready`, so a saved link opens it under Aset. A warehouse reads
// all four, both amounts included.
//
// Served by inventory_service (`metrics/inventory/ready` with its change fields, backlogs #517 / #519) and read over the
// real wire path: the Storybook stub (inventoryAnalyticStub.ts) answers from the accepted prototype's made-up book,
// .storybook/readyStockFixtures.ts — its header lists the worked week — and every story checks the screen against its
// ONE pure fold, `readyReport`. Indonesian (`globals.locale: "id"`).

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const TODAY = dayKey(0);
const WEEK_FROM = dayKey(6);
const WEEK = `r=${WEEK_FROM}..${TODAY}`;
const MONTHS_FROM = dayKey(120);
const M = `m=${READY_STOCK}`;

const Nothing = at(`?g=daily&${WEEK}`);
const Daily = at(`?g=daily&${M}&${WEEK}`);
const Monthly = at(`?g=monthly&${M}&r=${MONTHS_FROM}..${TODAY}`);
const ByProduct = at(`?g=product&${M}&${WEEK}`);
const ByWarehouse = at(`?g=warehouse&${M}&${WEEK}`);
const BySeller = at(`?g=team&${M}&${WEEK}`);
const DailyGraph = at(`?g=daily&${M}&${WEEK}&v=graph`);

const callsCleared = () => {
  inventoryMetricCalls.length = 0;
};

const meta = {
  title: "Pages/Every Team/Analytic/Assets/Ready stock",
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
  ["on_hand_count", "units"],
  ["on_hand_value", "value"],
  ["change_count", "changeUnits"],
  ["change_amount", "changeValue"],
] as const;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** "−Rp 441.000" / "-39" / "Rp 2.517.500" → the whole number as written, its sign kept. */
const num = (text: string | null) => {
  const t = text ?? "";
  const n = Number(t.replace(/[^\d]/g, ""));

  return /[-−]/.test(t) ? -n : n;
};
const cell = (canvas: Canvas, key: string, field: string) => num(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);
const headline = (canvas: Canvas, field: string) => num(canvas.getByTestId(`analytic-headline-${field}-value`).textContent);

/** Every row and the headline read what the fold gives the reader — all four figures, to a warehouse too. */
async function readsTheBook(canvas: Canvas, reader: string, group: Parameters<typeof readyReport>[1], from: string, to: string) {
  const rows = readyReport(reader, group, { from, to });
  for (const [key, want] of rows) {
    for (const [field, js] of FIELDS) await expect(cell(canvas, key, field)).toBe(want[js]);
  }
  const total = readyReport(reader, "summary", { from, to }).get("")!;
  for (const [field, js] of FIELDS) await expect(headline(canvas, field)).toBe(total[js]);

  return { rows, total };
}

/** The id groups' rows add up to the headline — one warehouse, one seller, one product per move. */
async function rowsAddUp(rows: Map<string, ReadyFigures>, total: ReadyFigures) {
  for (const [, js] of FIELDS) await expect([...rows.values()].reduce((s, r) => s + r[js], 0)).toBe(total[js]);
}

// 15 · INVENTARIS WITHOUT STOK SIAP — the picker's Inventaris keeps Stok hilang · Restock · Transfer · Stok retur; Stok
// siap has moved to Aset (given 26's second then), its id and its words with it.
export const InventoryWithoutReady: Story = {
  name: "15 · Picker — Inventaris without Stok siap (given 26)",
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });
    await expect(INVENTORY_METRICS.some((m) => m.metricId === READY_STOCK)).toBe(false);
    await expect(ASSET_METRICS[0]!.metricId).toBe(READY_STOCK);

    // SERVED — read off InventoryReadyMetric's descriptor: the two positions it always had (same names, so a saved
    // sort keeps working), then the two changes, movements; a warehouse is given all four.
    const def = metricById(READY_STOCK)!;
    await expect(def.schema !== undefined && def.category === "asset" && def.labelKey === "readyStock").toBe(true);
    await expect(def.fields.map((f) => [f.name, f.kind, f.canSort, f.warehouseHidden])).toEqual([
      ["on_hand_count", "unitsPosition", true, false],
      ["on_hand_value", "position", true, false],
      ["change_count", "count", true, false],
      ["change_amount", "money", true, false],
    ]);

    const menu = await openMenu(canvas);
    const inventory = menu.getByTestId("analytic-category-inventory");
    await userEvent.click(inventory);
    await expect(inventory).toHaveAttribute("aria-pressed", "true");
    const list = within(menu.getByTestId("analytic-category-inventory-metrics"));
    await expect(list.getAllByTestId(/^analytic-metric-metrics-[a-z_-]+$/).map((m) => m.getAttribute("data-testid"))).toEqual([
      "analytic-metric-metrics-inventory-lost",
      "analytic-metric-metrics-inventory-restock",
      "analytic-metric-metrics-inventory-transfer",
      "analytic-metric-metrics-inventory-return",
    ]);
    await expect(list.queryByTestId("analytic-metric-metrics-inventory-ready")).toBeNull();
  },
};

// 16 · HARIAN — a week of Toko Melati (given 20's shape), and given 27: a link carrying Ready stock's id — the one a
// saved Analitik link from before the move carries — opens it, now under Aset. Each day:
// Unit siap · Nilai siap at its END, Perubahan unit · Perubahan nilai from its start — −23 · −19 · −8 · −17 · −10 · +3 ·
// +35 units. Two days ago the units fall 10 while the value also takes +Rp 150.000 from a revalued batch; today R-1's 40
// units are accepted (+35 with the day's 5 sold). The headline: today's position, and the week's change, −39 units ·
// −Rp 441.000 — the days' changes added up, which a position never is.
export const DailyAsSeller: Story = {
  name: "16 · Daily, a week — Toko Melati (given 27: a link opens it under Aset)",
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(7);
    await expect(metricById(READY_STOCK)?.category).toBe("asset");
    await expect(canvas.getByTestId("analytic-chip-metrics-inventory-ready")).toHaveTextContent(i18n.t("analytic.metric.readyStock"));
    await expect(canvas.queryByTestId("analytic-error")).toBeNull();

    const { rows, total } = await readsTheBook(canvas, MELATI, "daily", WEEK_FROM, TODAY);
    await expect([...rows.values()].map((r) => r.changeUnits)).toEqual([-23, -19, -8, -17, -10, 3, 35]);
    await expect([...rows.values()].map((r) => r.changeValue)).toEqual([-978_000, -775_000, -460_000, -268_500, -612_000, 135_000, 2_517_500]);
    await expect(cell(canvas, TODAY, "change_count")).toBe(35);
    await expect(cell(canvas, TODAY, "change_amount")).toBe(2_517_500);
    await expect(headline(canvas, "change_count")).toBe(-39);
    await expect(headline(canvas, "change_amount")).toBe(-441_000);
    await expect(total.units).toBe(rows.get(TODAY)!.units);
    // a day's change is its end minus the day before's end
    await expect(rows.get(TODAY)!.units - rows.get(dayKey(1))!.units).toBe(35);

    await expect(canvas.getByTestId("analytic-head-metric-metrics-inventory-ready")).toHaveTextContent(i18n.t("analytic.metric.readyStock"));
    await expect(canvas.getByTestId("analytic-sort-on_hand_count")).toHaveTextContent(i18n.t("analytic.fieldShort.readyStock.on_hand_count"));
    await expect(canvas.getByTestId("analytic-sort-change_count")).toHaveTextContent(i18n.t("analytic.fieldOf.readyStock.change_count"));
    await expect(canvas.getByTestId("analytic-headline-change_amount")).toHaveTextContent(i18n.t("analytic.fieldOf.readyStock.change_amount"));
  },
};

// BULANAN — a month's Unit siap is its last day's; its Perubahan is its days' changes added up (given 21's shape).
export const MonthlyAsSeller: Story = {
  name: "Monthly — a month's change is its days' added up",
  render: () => <Monthly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(MONTHS_FROM, TODAY, "monthly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);
    const { rows } = await readsTheBook(canvas, MELATI, "monthly", MONTHS_FROM, TODAY);

    const month = keys.at(-1)!;
    const days = readyReport(MELATI, "daily", { from: month > MONTHS_FROM ? month : MONTHS_FROM, to: TODAY });
    await expect([...days.values()].reduce((s, d) => s + d.changeUnits, 0)).toBe(rows.get(month)!.changeUnits);
    await expect([...days.values()].reduce((s, d) => s + d.changeValue, 0)).toBe(rows.get(month)!.changeValue);
    await expect(rows.get(month)!.units).toBe(days.get(TODAY)!.units);
  },
};

// PER PRODUK — each product Toko Melati holds: today's stock and the week's change; the rows add up to the headline.
export const ByProductAsSeller: Story = {
  name: "By product — Toko Melati",
  render: () => <ByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { rows, total } = await readsTheBook(canvas, MELATI, "product", WEEK_FROM, TODAY);
    await expect(rows.size).toBe(6);
    await rowsAddUp(rows, total);
    // Kaos Polos Hitam: −8 −6 −10 −7 +30 in Pusat, −5 +10 in Cabang → +4 units; the revalued batch's +Rp 150.000 in its value
    await expect(cell(canvas, "201", "change_count")).toBe(4);
    await expect(cell(canvas, "201", "change_amount")).toBe(4 * 45_000 + 150_000);
  },
};

// 17 · PER GUDANG, AS THE SELLER — Toko Melati's stock where it SITS: Gudang Pusat and Gudang Cabang; the rows add up.
export const ByWarehouseAsSeller: Story = {
  name: "17 · By warehouse — as Toko Melati",
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { rows, total } = await readsTheBook(canvas, MELATI, "warehouse", WEEK_FROM, TODAY);
    await expect([...rows.keys()].sort()).toEqual([PUSAT, CABANG].sort());
    await rowsAddUp(rows, total);
    // Cabang: −3 −5 −4 +10 → −2 units
    await expect(cell(canvas, CABANG, "change_count")).toBe(-2);
    // The rows line keeps today's words (the accepted prototype's rows-line row): the warehouses with ready stock.
    await expect(canvas.getByTestId("analytic-rows-line")).toHaveTextContent(
      i18n.t("analytic.rowsLine", {
        group: i18n.t("analytic.groupPlural.warehouse"),
        metric: i18n.t("analytic.metric.readyStock").toLowerCase(),
      }),
    );
  },
};

// 18 · PER GUDANG, AS THE WAREHOUSE — Gudang Pusat reads the stock sitting in IT, every seller's: one row, itself — and
// BOTH amounts, Nilai siap and Perubahan nilai (a-warehouse-sees-ready-value-but-a-shelf-only-units; given 23), unlike
// Stok dalam perjalanan's Nilai.
export const ByWarehouseAsWarehouse: Story = {
  name: "18 · By warehouse — as Gudang Pusat (both amounts)",
  beforeEach: AS_PUSAT,
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, PUSAT, "warehouse", WEEK_FROM, TODAY);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(1);
    await expect(canvas.getByTestId("analytic-headline-on_hand_value")).toBeVisible();
    await expect(canvas.getByTestId("analytic-sort-change_amount")).toBeVisible();
    // Toko Melati's Pusat week (−8 −12 −4 −10 −6 −2 +2 −10 −9 −6 −7 +30 +10 −5 = −37) and Toko Kenanga's (−5 −3)
    await expect(cell(canvas, PUSAT, "change_count")).toBe(-45);
  },
};

// PER PENJUAL, AS THE WAREHOUSE — the sellers whose stock sits in Gudang Pusat.
export const BySellerAsWarehouse: Story = {
  name: "By seller — as Gudang Pusat",
  beforeEach: AS_PUSAT,
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const { rows, total } = await readsTheBook(canvas, PUSAT, "team", WEEK_FROM, TODAY);
    await expect([...rows.keys()].sort()).toEqual([MELATI, KENANGA].sort());
    await rowsAddUp(rows, total);
    await expect(cell(canvas, KENANGA, "change_count")).toBe(-8);
  },
};

// HARIAN, AS THE WAREHOUSE — every column there, the amounts included.
export const DailyAsWarehouse: Story = {
  name: "Daily — as Gudang Pusat, every column",
  beforeEach: AS_PUSAT,
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await readsTheBook(canvas, PUSAT, "daily", WEEK_FROM, TODAY);
  },
};

// THE GRAPH — Unit siap in *Posisi (unit)*, Nilai siap in *Posisi (Rp)*, Perubahan unit with the counts, Perubahan nilai
// with the money.
export const Graph: Story = {
  name: "Graph — positions and changes",
  render: () => <DailyGraph />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-unitsPosition")).toBeVisible(), { timeout: 6000 });
    await expect(canvas.getByTestId("analytic-graph-position")).toBeVisible();
    await expect(canvas.getByTestId("analytic-graph-count")).toBeVisible();
    await expect(canvas.getByTestId("analytic-graph-money")).toBeVisible();
  },
};

// 19 · ON A PHONE, HARIAN — each day a block, Unit · Nilai · Perubahan unit · Perubahan nilai under the metric's name.
export const PhoneDaily: Story = {
  name: "19 · Phone · Daily",
  render: () => <Daily />,
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId(`analytic-row-${TODAY}`)).toHaveTextContent(i18n.t("analytic.metric.readyStock"));
    await expect(cell(canvas, TODAY, "change_count")).toBe(35);
  },
};

// THE WIRE — Ready's headline is asked of the service (group SUMMARY), never added up on the screen: a week's Unit siap
// is today's, and its Perubahan the week's — the server's, both.
export const TheHeadlineIsTheServicesSummary: Story = {
  name: "The headline is the service's summary",
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);
    const ready = inventoryMetricCalls.filter((c) => c.rpc === "metricData" && c.metricIds.includes(READY_STOCK));
    await expect(ready.some((c) => c.groupBy === GroupType.SUMMARY)).toBe(true);
    await expect(ready.some((c) => c.groupBy === GroupType.DAILY)).toBe(true);
  },
};
