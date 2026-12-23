import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { inventoryMetricCalls } from "../../../.storybook/inventoryAnalyticStub";
import { RESTOCK_ID, workedRestocks } from "../../../.storybook/inventoryMetricsFixtures";
import { asTeam, routedPage } from "../../../.storybook/pageStory";
import { asPlatformOnly } from "../../../.storybook/sessionScenario";
import { INVENTORY_METRICS, PROTOTYPE_METRICS, metricById } from "../../features/analytic/catalogue";
import { ROOT_TEAM_ID } from "../../features/team/TeamContext";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { userEvent } from "../../lib/userEventStory";
import { AnalyticPage } from "./index";

// RESTOCK ON THE ANALYTIC COMPOSER — LIVE, the owner's fourteen fields (backlog #520 the server, #521 the columns:
// the-restock-metric-is-the-owners-fourteen-fields; first live as #85, the-restock-before-the-accept-prototype-is-accepted).
// Served by inventory_service (`InventoryRestockMetric`) and answered here over the stub transport
// (inventoryAnalyticStub.ts) from the accepted prototype's worked restocks — the meta's beforeEach asks the stub for them
// (`workedRestocks`), its cleanup puts the simulation back.
//
// The fourteen, in his order (restock_metric_fold.go folds the same steps):
//   Created count · amount · transaction — on the create day; an edit's DIFFERENCE on the edit day, a warehouse change
//     −/+ under the two warehouses that day, its transaction with it (past days never change —
//     an-expense-correction-counts-on-the-day-it-is-made); NEVER lowered by a cancel (the owner's A); a line an edit adds
//     carries no created transaction. The amount is the restock's total, goods + shipping
//     (the-couriers-charge-stays-out-of-total), spread over the units as the landed price is;
//   Accepted count · amount · COD amount · transaction — on the accept day; the COD is Terima's final figure
//     (the-courier-charge-is-noted-at-tiba-and-final-at-terima);
//   Missing count · amount, Broken count · amount — at the door, on the accept day, each unit at its share of the total;
//   Cancel count · amount · transaction — on the cancel day.
// Lost on the way is in no field (the owner's B). A TRANSACTION counts once in each row its restock touches, so by day,
// team or warehouse the rows add up to the headline, by product or supplier they need not.
// A warehouse reads the counts, the transactions and the COD it paid (the-warehouse-sees-the-cod-it-paid), never an
// amount (a-warehouse-sees-no-seller-money): the service leaves the five amounts unset.
//
// THE WORKED RESTOCKS (sample.ts SAMPLE_RESTOCKS_OCTOBER — Toko Melati's, Gudang Pusat unless named; nothing else
// restocks 1–20 Oct):
//   R6  1 Oct ordered 5 × Kemeja Flanel, ongkir 15.000 · lost 5 Oct · turns up 18 Oct · accepted 19 Oct, COD 5.000
//   R7  2 Oct ordered 6 × Sepatu Kanvas, ongkir 12.000 · arrived 7 Oct · edited while arrived 9 Oct: + 2 × Tas Selempang
//       · accepted 12 Oct
//   R1  6 Oct ordered 20 × Kaos Polos Hitam + 10 × Kemeja Flanel, ongkir 30.000 · edited 8 Oct: Kaos 20 → 30 ·
//       accepted 10 Oct: 1 broken, 2 missing, COD 20.000
//   R5  7 Oct ordered 10 × Kaos Polos Hitam, ongkir 10.000 · cancelled 11 Oct
//   R2 12 Oct ordered 10 × Sepatu Kanvas to Gudang Cabang, ongkir 20.000 · edited 13 Oct: to Gudang Pusat · accepted 16 Oct
//   R3 14 Oct ordered 4 × Tas Selempang, ongkir 20.000 · lost 17 Oct
//   R4 15 Oct ordered 50 × Botol Minum + 50 × Kotak Makan, ongkir 20.000 · edited 16 Oct: ongkir → 35.000 · accepted
//       20 Oct: 3 missing, COD 10.000

const at = (search: string) => routedPage([{ path: "/analytic", element: <AnalyticPage /> }], `/analytic${search}`);

const OCTOBER = "r=2026-10-01..2026-10-20";

const Nothing = at(`?g=product&${OCTOBER}`);
const ShopGroup = at(`?g=shop&${OCTOBER}`);
const RestockDaily = at(`?g=daily&m=${RESTOCK_ID}&${OCTOBER}`);
const TheMoveDay = at(`?g=warehouse&m=${RESTOCK_ID}&r=2026-10-13..2026-10-13`);
const TheEditDay = at(`?g=product&m=${RESTOCK_ID}&r=2026-10-08..2026-10-08`);
const RestockBySeller = at(`?g=team&m=${RESTOCK_ID}&${OCTOBER}`);
const RestockByProduct = at(`?g=product&m=${RESTOCK_ID}&${OCTOBER}`);
const RestockByProductByValue = at(`?g=product&m=${RESTOCK_ID}&${OCTOBER}&s=${RESTOCK_ID}:ordered_value:desc`);
const CabangsTwoDays = at(`?g=daily&m=${RESTOCK_ID}&r=2026-10-12..2026-10-13`);
const RestockMonthlyGraph = at(`?g=monthly&m=${RESTOCK_ID}&r=2026-08-01..2026-10-31&v=graph`);
const RestockDailyGraph = at(`?g=daily&m=${RESTOCK_ID}&${OCTOBER}&v=graph`);
const RestockMonthly = at(`?g=monthly&m=${RESTOCK_ID}&r=2026-08-01..2026-10-31`);

const meta = {
  title: "Pages/Every Team/Analytic/Restock",
  component: RestockDaily,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: [
    asTeam(12n),
    () => {
      workedRestocks.on = true;
      inventoryMetricCalls.length = 0;

      return () => {
        workedRestocks.on = false;
      };
    },
  ],
} satisfies Meta<typeof RestockDaily>;

export default meta;
type Story = StoryObj<typeof meta>;

type Canvas = ReturnType<typeof within>;

/** The owner's fourteen, in his order. */
const FIELDS = [
  "ordered_count",
  "ordered_value",
  "created_transaction_count",
  "accepted_count",
  "accepted_value",
  "cod_amount",
  "accepted_transaction_count",
  "missing_count",
  "missing_value",
  "broken_count",
  "broken_value",
  "cancel_count",
  "cancel_value",
  "cancel_transaction_count",
] as const;
type Field = (typeof FIELDS)[number];

/** What a warehouse is not given — the seller's money: every amount but the COD it paid. */
const VALUES: Field[] = ["ordered_value", "accepted_value", "missing_value", "broken_value", "cancel_value"];

/** The transactions — a restock once in each row it touches. */
const TRANSACTIONS: Field[] = ["created_transaction_count", "accepted_transaction_count", "cancel_transaction_count"];

/** What adds up across ANY rows — everything but the transactions. */
const MOVEMENTS: Field[] = FIELDS.filter((f) => !TRANSACTIONS.includes(f));

/** What a warehouse reads — the counts, the transactions and the COD. */
const A_WAREHOUSES: Field[] = FIELDS.filter((f) => !VALUES.includes(f));

/** Each worked day's figures, as root and Toko Melati read them; a day not named, and a field not named, is 0. */
const OCTOBER_DAYS: Record<string, Partial<Record<Field, number>>> = {
  "2026-10-01": { ordered_count: 5, ordered_value: 615_000, created_transaction_count: 1 }, // R6 created: 5 × 120.000 + 15.000
  "2026-10-02": { ordered_count: 6, ordered_value: 1_092_000, created_transaction_count: 1 }, // R7 created
  // 5 Oct: R6 lost on the way — in no field.
  "2026-10-06": { ordered_count: 30, ordered_value: 2_130_000, created_transaction_count: 1 }, // R1 created: 900.000 + 1.200.000 + 30.000
  "2026-10-07": { ordered_count: 10, ordered_value: 460_000, created_transaction_count: 1 }, // R5 created
  "2026-10-08": { ordered_count: 10, ordered_value: 450_000 }, // R1 edited: + 10 × 45.000, the ongkir unchanged — no second creation
  "2026-10-09": { ordered_count: 2, ordered_value: 190_000 }, // R7 edited while arrived: + 2 × 95.000 — the added line no transaction
  // R1 accepted: 37 good at the landed price ((30.000 + 20.000) / 40 = 1.250 a unit); 1 Kemeja broken and 2 Kaos missing,
  // each at its share of the total (the ongkir 30.000 / 40 = 750 a unit): 120.750 and 2 × 45.750.
  "2026-10-10": {
    accepted_count: 37,
    accepted_value: 2_386_250,
    cod_amount: 20_000,
    accepted_transaction_count: 1,
    missing_count: 2,
    missing_value: 91_500,
    broken_count: 1,
    broken_value: 120_750,
  },
  "2026-10-11": { cancel_count: 10, cancel_value: 460_000, cancel_transaction_count: 1 }, // R5 cancelled — created untouched
  "2026-10-12": {
    ordered_count: 10, // R2 created (under Gudang Cabang)
    ordered_value: 1_820_000,
    created_transaction_count: 1,
    accepted_count: 8, // R7 accepted
    accepted_value: 1_282_000,
    accepted_transaction_count: 1,
  },
  "2026-10-13": {}, // R2 moved Cabang → Pusat: −10 and +10, its transaction −1 and +1 — the day nets 0
  "2026-10-14": { ordered_count: 4, ordered_value: 400_000, created_transaction_count: 1 }, // R3 created
  "2026-10-15": { ordered_count: 100, ordered_value: 695_000, created_transaction_count: 1 }, // R4 created
  "2026-10-16": { ordered_value: 15_000, accepted_count: 10, accepted_value: 1_820_000, accepted_transaction_count: 1 }, // R4's ongkir 20.000 → 35.000; R2 accepted
  // 17 Oct: R3 lost; 18 Oct: R6 turns up — in no field.
  "2026-10-19": { accepted_count: 5, accepted_value: 620_000, cod_amount: 5_000, accepted_transaction_count: 1 }, // R6 accepted
  // R4 accepted: 97 good; 3 Kotak Makan missing at 7.000 + 350 each.
  "2026-10-20": { accepted_count: 97, accepted_value: 697_650, cod_amount: 10_000, accepted_transaction_count: 1, missing_count: 3, missing_value: 22_050 },
};

const TOTALS: Record<Field, number> = {
  ordered_count: 177,
  ordered_value: 7_867_000,
  created_transaction_count: 7,
  accepted_count: 157,
  accepted_value: 6_805_900,
  cod_amount: 35_000,
  accepted_transaction_count: 5,
  missing_count: 5,
  missing_value: 113_550,
  broken_count: 1,
  broken_value: 120_750,
  cancel_count: 10,
  cancel_value: 460_000,
  cancel_transaction_count: 1,
};

/**
 * Each product's transactions over 1–20 Oct — a restock once in each product row it touches: R1 under Kaos and Kemeja,
 * R4 under Botol and Kotak, R7's added Tas Selempang accepted but never created. 9 created and 8 accepted against the
 * headline's 7 and 5.
 */
const PRODUCT_TRANSACTIONS: Record<string, Partial<Record<Field, number>>> = {
  "201": { created_transaction_count: 2, accepted_transaction_count: 1, cancel_transaction_count: 1 }, // R1, R5
  "202": { created_transaction_count: 2, accepted_transaction_count: 2 }, // R6, R1
  "203": { created_transaction_count: 1, accepted_transaction_count: 1 }, // R4
  "204": { created_transaction_count: 1, accepted_transaction_count: 1 }, // R4
  "205": { created_transaction_count: 2, accepted_transaction_count: 2 }, // R7, R2
  "206": { created_transaction_count: 1, accepted_transaction_count: 1 }, // R3 created; R7's added line accepted
};

const OCTOBER_1_TO_20 = Array.from({ length: 20 }, (_, i) => `2026-10-${String(i + 1).padStart(2, "0")}`);

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 6000 });
  await waitFor(() => expect(canvas.getAllByTestId(/^analytic-row-/).length).toBeGreaterThan(0), { timeout: 6000 });

  return canvas;
}

/** "−Rp 460.000" / "-10" / "1.240" → −460000 / −10 / 1240 — a whole figure as id-ID writes it, its sign kept. */
const num = (text: string | null) => (/[-−]/.test(text ?? "") ? -1 : 1) * Number((text ?? "").replace(/[^\d]/g, ""));

const column = (canvas: Canvas, field: string): number[] =>
  canvas.getAllByTestId(new RegExp(`^analytic-cell-[\\d-]+-${field}$`)).map((c: HTMLElement) => num(c.textContent));

const cell = (canvas: Canvas, key: string, field: string) => num(canvas.getByTestId(`analytic-cell-${key}-${field}`).textContent);

const headline = (canvas: Canvas, field: string) => num(canvas.getByTestId(`analytic-headline-${field}-value`).textContent);

const sum = (values: number[]) => values.reduce((s, v) => s + v, 0);

const rowKeys = (canvas: Canvas) => canvas.getAllByTestId(/^analytic-row-/).map((r: HTMLElement) => r.dataset.testid!.replace("analytic-row-", ""));

async function sumsToHeadline(canvas: Canvas, fields: readonly string[]) {
  for (const field of fields) await expect({ field, value: headline(canvas, field) }).toEqual({ field, value: sum(column(canvas, field)) });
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

const slug = (id: string) => id.replaceAll("/", "-");

// ── the picker ───────────────────────────────────────────────────────────────────────────────────

// INVENTORY › RESTOCK — the same leaf, the same place, read off its SERVED descriptor: the owner's fourteen in his order,
// no lost; the contract marks the five amounts a warehouse is not given, the COD it paid not among them.
export const RestockGainsItsFields: Story = {
  name: "Picker: Inventory › Restock",
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });

    const menu = await openInventory(canvas);
    const column = within(menu.getByTestId("analytic-category-inventory-metrics"));
    await expect(column.getByTestId(`analytic-metric-${slug(RESTOCK_ID)}`)).toHaveTextContent(/^Restock$/);

    const def = metricById(RESTOCK_ID)!;
    // Compared as booleans: a failing match would print the whole generated descriptor graph.
    await expect(def.schema !== undefined).toBe(true);
    await expect(def === INVENTORY_METRICS[0]).toBe(true);
    await expect(def.fields.map((f) => f.name)).toEqual([...FIELDS]);
    await expect(def.fields.filter((f) => f.warehouseHidden).map((f) => f.name)).toEqual(VALUES);
    await expect(def.fields.find((f) => f.name === "cod_amount")).toMatchObject({ kind: "money", warehouseHidden: false });
    for (const f of TRANSACTIONS) await expect(def.fields.find((x) => x.name === f)).toMatchObject({ kind: "count", canSort: true });
    await expect(def.supportedGroupBy).toEqual(INVENTORY_METRICS[0]!.supportedGroupBy);
    await expect(def.supportedFilters).toEqual(INVENTORY_METRICS[0]!.supportedFilters);

    await userEvent.click(column.getByTestId(`analytic-metric-${slug(RESTOCK_ID)}`));
    await waitFor(() => expect(canvas.getByTestId(`analytic-chip-${slug(RESTOCK_ID)}`)).toHaveTextContent("Restock"));
    await waitFor(() => expect(canvas.getByTestId("analytic-sort-ordered_count")).toHaveTextContent("Created count"));
    await expect(canvas.getByTestId("analytic-sort-cod_amount")).toHaveTextContent("Accepted COD amount");
    await expect(canvas.getByTestId("analytic-sort-cancel_transaction_count")).toHaveTextContent("Cancel transaction");
  },
};

// THE ACCEPTED FIGURES STAY — on the same October days, the accept's count, amount, COD, missing and broken read as
// they did; beside them the new amounts and transactions. No prototype is drawn any more.
export const TheAcceptedFourStay: Story = {
  name: "The accepted figures stay",
  render: () => <RestockDaily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    // Compared as booleans: a failing match on a MetricDef would print its whole generated descriptor graph.
    await expect(PROTOTYPE_METRICS.length === 0).toBe(true);
    for (const f of FIELDS) await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
    for (const f of ["accepted_count", "accepted_value", "cod_amount", "broken_count", "missing_count"] as const) {
      await expect({ f, value: cell(canvas, "2026-10-10", f) }).toEqual({ f, value: OCTOBER_DAYS["2026-10-10"]![f] });
      await expect({ f, value: headline(canvas, f) }).toEqual({ f, value: TOTALS[f] });
    }
  },
};

// STILL NO SHOP GROUP — Lost stock's groups, as the live Restock.
export const StillNoShopGroup: Story = {
  name: "No shop group",
  render: () => <ShopGroup />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 6000 });
    const menu = await openInventory(canvas);
    await expect(menu.getByTestId(`analytic-metric-${slug(RESTOCK_ID)}`)).toHaveAttribute("data-disabled");
    await expect(menu.getByTestId(`analytic-metric-${slug(RESTOCK_ID)}-reason`)).toHaveTextContent("shops");
  },
};

// ── the days ─────────────────────────────────────────────────────────────────────────────────────

// BY DAY — every worked restock's step on its own day: created at create with its transaction, an edit's difference
// at the edit (a line, a line while arrived, the ongkir) with none, the cancel in the cancel fields while created stays,
// the accepted figures, missing, broken and the COD on the accept day; the lost and turned-up days read nothing. By day
// every field — the transactions too — adds up to the headline.
export const RestockByDay: Story = {
  name: "By day — the worked restocks",
  render: () => <RestockDaily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual([...OCTOBER_1_TO_20].reverse());
    for (const day of OCTOBER_1_TO_20) {
      for (const field of FIELDS) await expect({ day, field, value: cell(canvas, day, field) }).toEqual({ day, field, value: OCTOBER_DAYS[day]?.[field] ?? 0 });
    }
    for (const field of FIELDS) await expect({ field, value: headline(canvas, field) }).toEqual({ field, value: TOTALS[field] });
    await sumsToHeadline(canvas, FIELDS);
    await expect(canvas.getByTestId("analytic-cell-2026-10-11-cancel_value")).toHaveTextContent("Rp 460.000");
    await expect(canvas.getByTestId("analytic-cell-2026-10-11-ordered_count")).toHaveTextContent(/^0$/);
  },
};

// A WAREHOUSE CHANGE — on the edit day R2's ten pairs of Sepatu Kanvas leave Gudang Cabang and arrive under Gudang Pusat,
// its created transaction with them; the day nets nothing.
export const AWarehouseChangeMovesItOnTheEditDay: Story = {
  name: "A warehouse change, by warehouse",
  render: () => <TheMoveDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual(["11", "14"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-14")).toHaveTextContent("Gudang Cabang"));
    await expect(cell(canvas, "11", "ordered_count")).toBe(10);
    await expect(cell(canvas, "11", "ordered_value")).toBe(1_820_000);
    await expect(cell(canvas, "11", "created_transaction_count")).toBe(1);
    await expect(cell(canvas, "14", "ordered_count")).toBe(-10);
    await expect(cell(canvas, "14", "ordered_value")).toBe(-1_820_000);
    await expect(cell(canvas, "14", "created_transaction_count")).toBe(-1);
    await expect(headline(canvas, "ordered_count")).toBe(0);
    await expect(headline(canvas, "ordered_value")).toBe(0);
    await expect(headline(canvas, "created_transaction_count")).toBe(0);
  },
};

// AN EDIT BY PRODUCT — R1's Kaos Polos Hitam goes 20 → 30 on 8 Oct: +10 units and their goods, and the unchanged ongkir
// spread over 40 units instead of 30 moves 2.500 from Kemeja Flanel to Kaos; the restock's difference is +450.000. The
// restock was created on the 6th — the edit day counts no transaction.
export const AnEditByProduct: Story = {
  name: "An edit's difference, by product",
  render: () => <TheEditDay />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual(["201", "202"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-201")).toHaveTextContent("Kaos Polos Hitam"));
    await expect(cell(canvas, "201", "ordered_count")).toBe(10);
    await expect(cell(canvas, "201", "ordered_value")).toBe(452_500);
    await expect(cell(canvas, "202", "ordered_count")).toBe(0);
    await expect(cell(canvas, "202", "ordered_value")).toBe(-2_500);
    await expect(headline(canvas, "ordered_value")).toBe(450_000);
    for (const key of ["201", "202"]) await expect(cell(canvas, key, "created_transaction_count")).toBe(0);
  },
};

// BY SELLER, AS ROOT — the team that raised the restocks; root reads every team's, each field its whole.
export const RestockBySellerAsRoot: Story = {
  name: "By seller, as root",
  render: () => <RestockBySeller />,
  beforeEach: [asTeam(ROOT_TEAM_ID), asPlatformOnly(Role.ROOT)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual(["12"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-12")).toHaveTextContent("Toko Melati"));
    for (const field of FIELDS) await expect({ field, value: cell(canvas, "12", field) }).toEqual({ field, value: TOTALS[field] });
  },
};

// BY PRODUCT — the window's products, each named; the counts and amounts add up to the headline, the transactions do not:
// a restock counts once in each product it touches (R1 under Kaos and Kemeja), so 9 created against the headline's 7.
export const RestockByProductStory: Story = {
  name: "By product",
  render: () => <RestockByProduct />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect([...rowKeys(canvas)].sort()).toEqual(["201", "202", "203", "204", "205", "206"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await sumsToHeadline(canvas, MOVEMENTS);
    for (const field of FIELDS) await expect({ field, value: headline(canvas, field) }).toEqual({ field, value: TOTALS[field] });
    for (const [product, figures] of Object.entries(PRODUCT_TRANSACTIONS)) {
      for (const field of TRANSACTIONS) {
        await expect({ product, field, value: cell(canvas, product, field) }).toEqual({ product, field, value: figures[field] ?? 0 });
      }
    }
    await expect(sum(column(canvas, "created_transaction_count"))).toBe(9);
    await expect(headline(canvas, "created_transaction_count")).toBe(7);
  },
};

// ── who reads ────────────────────────────────────────────────────────────────────────────────────

// A WAREHOUSE READS COUNTS, TRANSACTIONS AND ITS COD — Gudang Pusat, by day: what is created for it, accepted, found
// missing or broken at its door and cancelled, each restock as a transaction, and the COD it paid — never an amount. R2
// reaches it on the 13th, the day it was moved there, with its created transaction.
export const AWarehouseReadsUnitsAndCod: Story = {
  name: "A warehouse: units and COD",
  render: () => <RestockDaily />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await showsNoValue(canvas, VALUES);
    for (const f of A_WAREHOUSES) await expect(canvas.getByTestId(`analytic-sort-${f}`)).toBeVisible();
    await expect(cell(canvas, "2026-10-12", "ordered_count")).toBe(0);
    await expect(cell(canvas, "2026-10-12", "created_transaction_count")).toBe(0);
    await expect(cell(canvas, "2026-10-13", "ordered_count")).toBe(10);
    await expect(cell(canvas, "2026-10-13", "created_transaction_count")).toBe(1);
    await expect(cell(canvas, "2026-10-10", "cod_amount")).toBe(20_000);
    await expect(cell(canvas, "2026-10-11", "cancel_count")).toBe(10);
    for (const f of A_WAREHOUSES) await expect({ f, value: headline(canvas, f) }).toEqual({ f, value: TOTALS[f] });
    await sumsToHeadline(canvas, A_WAREHOUSES);
  },
};

// THE OLD WAREHOUSE SEES IT LEAVE — Gudang Cabang: R2 created for it on the 12th, taken away on the 13th with its
// transaction; over the two days it nets nothing.
export const TheOldWarehouseSeesItLeave: Story = {
  name: "The old warehouse sees it leave",
  render: () => <CabangsTwoDays />,
  beforeEach: [asTeam(14n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(cell(canvas, "2026-10-12", "ordered_count")).toBe(10);
    await expect(cell(canvas, "2026-10-13", "ordered_count")).toBe(-10);
    await expect(cell(canvas, "2026-10-12", "created_transaction_count")).toBe(1);
    await expect(cell(canvas, "2026-10-13", "created_transaction_count")).toBe(-1);
    await expect(headline(canvas, "ordered_count")).toBe(0);
    await expect(headline(canvas, "created_transaction_count")).toBe(0);
    await showsNoValue(canvas, VALUES);
  },
};

// A LINK RANKED BY AN AMOUNT, OPENED BY A WAREHOUSE — it opens on its default (created count) instead of the server's
// refusal, and never asks to rank by an amount.
export const AWarehouseOpensAValueSortedLink: Story = {
  name: "A warehouse opens a value-sorted link",
  render: () => <RestockByProductByValue />,
  beforeEach: [asTeam(11n)],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    const units = column(canvas, "ordered_count");
    await expect([...units].sort((a, b) => b - a)).toEqual(units);
    await showsNoValue(canvas, VALUES);
    const searches = inventoryMetricCalls.filter((c) => c.rpc === "metricSearch");
    await expect(searches.length).toBeGreaterThan(0);
    await expect(searches.every((c) => c.sortField === "ordered_count")).toBe(true);
  },
};

// ── the graph and the phone ──────────────────────────────────────────────────────────────────────

// BY MONTH — August to October; the headline the sum of the months, the transactions too (a time row).
export const RestockMonthlyStory: Story = {
  name: "By month",
  render: () => <RestockMonthly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(rowKeys(canvas)).toEqual(["2026-10-01", "2026-09-01", "2026-08-01"]);
    await expect(cell(canvas, "2026-09-01", "ordered_count")).toBeGreaterThan(0);
    await expect(cell(canvas, "2026-09-01", "created_transaction_count")).toBeGreaterThan(0);
    await sumsToHeadline(canvas, FIELDS);
  },
};

// BY DAY AS A GRAPH — the counts and transactions in one graph, the money in another: the created spikes on the create
// days, the edits as small steps, the cancel on its day, the accepts and their COD.
export const RestockDailyGraphStory: Story = {
  name: "Graph by day",
  render: () => <RestockDailyGraph />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-count")).toBeVisible(), { timeout: 6000 });
    await expect(canvas.getByTestId("analytic-graph-count")).toHaveTextContent("Cancel count");
    await expect(canvas.getByTestId("analytic-graph-count")).toHaveTextContent("Created transaction");
    await expect(canvas.getByTestId("analytic-graph-money")).toHaveTextContent("Created amount");
    await expect(canvas.getByTestId("analytic-graph-money")).toHaveTextContent("Cancel amount");
    await expect(canvas.getByTestId("analytic-graph-count")).not.toHaveTextContent(/lost/i);
  },
};

export const RestockGraph: Story = {
  name: "Graph by month",
  render: () => <RestockMonthlyGraph />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-count")).toBeVisible(), { timeout: 6000 });
    await expect(canvas.getByTestId("analytic-graph-count")).toHaveTextContent("Created count");
    await expect(canvas.getByTestId("analytic-graph-money")).toHaveTextContent("Accepted COD amount");
  },
};

// ON A PHONE — each product a block of its figures.
export const RestockOnAPhone: Story = {
  name: "Phone",
  render: () => <RestockByProduct />,
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Sepatu Kanvas"));
    await expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Created count");
    await expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Accepted COD amount");
    await expect(canvas.getByTestId("analytic-row-205")).toHaveTextContent("Cancel transaction");
  },
};
