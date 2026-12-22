import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { liabilityAnalyticCalls } from "../../../../.storybook/liabilityAnalyticStub";
import { timeSpine } from "../../../features/analytic/provider";
import i18n from "../../../i18n/config";
import {
  Daily,
  DailyGraph,
  LIABILITY_META,
  MELATI,
  MONTHS_FROM,
  Monthly,
  PHONE,
  TODAY,
  WEEKS_FROM,
  WEEK_FROM,
  Weekly,
  YEAR_FROM,
  Yearly,
  cell,
  loaded,
  periodsChain,
  readsTheRule,
} from "./liabilityKit";

// HUTANG & PIUTANG › THE TIME GROUPS — Harian · Mingguan · Bulanan · Tahunan (analytic-gains-a-hutang-and-piutang-category
// and its *weekly too* 🔄), Toko Melati's owner, both metrics: each period opens where the one before it closed, a period
// cut by the range has its edges at the range, and the headline is the window's edges — positions, never summed.

const meta = {
  title: "Pages/Every Team/Analytic/Hutang & Piutang/Time groups",
  ...LIABILITY_META,
} satisfies Meta<typeof Daily>;

export default meta;
type Story = StoryObj<typeof meta>;

// HARIAN — a week of Toko Melati, both metrics. Each day opens where the day before closed; the headline is the week's
// edges. Today reads like the acceptance: Gudang Pusat's Rp 1.000.000 gains a Rp 200.000 fee (given 1) while the pair
// with Gudang Cabang turns over — Melati owed it Rp 300.000 and is owed Rp 200.000 tonight (given 4), so today's Hutang
// goes 1.300.000 → 1.200.000 and its Piutang 0 → 200.000: a pair counts on one side only, never netted.
export const DailyAWeek: Story = {
  name: "Daily, a week",
  render: () => <Daily />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(7);

    const rows = await readsTheRule(canvas, MELATI, "daily", WEEK_FROM, TODAY);
    await periodsChain(canvas, [...rows.keys()]);

    await expect(cell(canvas, TODAY, "payable_opening")).toBe(1_300_000);
    await expect(cell(canvas, TODAY, "payable_closing")).toBe(1_200_000);
    await expect(cell(canvas, TODAY, "payable_change")).toBe(-100_000);
    await expect(cell(canvas, TODAY, "receivable_opening")).toBe(0);
    await expect(cell(canvas, TODAY, "receivable_closing")).toBe(200_000);
    await expect(cell(canvas, TODAY, "receivable_change")).toBe(200_000);

    // Each metric heads its three fields in their short words (the-analytic-table-heads-each-metric-over-its-fields).
    await expect(canvas.getByTestId("analytic-head-metric-metrics-liabilities-payable")).toHaveTextContent(i18n.t("analytic.metric.payable"));
    await expect(canvas.getByTestId("analytic-sort-payable_opening")).toHaveTextContent(i18n.t("analytic.fieldShort.payable.payable_opening"));
    await expect(canvas.getByTestId("analytic-headline-payable_closing")).toHaveTextContent(
      i18n.t("analytic.fieldOf.payable.payable_closing"),
    );
    await expect(liabilityAnalyticCalls.every((c) => c.teamId === MELATI)).toBe(true);
  },
};

// MINGGUAN — five weeks and a cut one, Monday to Sunday: the oldest week cut by the range opens at the range's first day.
export const Weekly5Weeks: Story = {
  name: "Weekly, five weeks",
  render: () => <Weekly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(WEEKS_FROM, TODAY, "weekly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);

    await readsTheRule(canvas, MELATI, "weekly", WEEKS_FROM, TODAY);
    await periodsChain(canvas, keys);
    for (const key of keys) await expect(new Date(`${key}T00:00:00Z`).getUTCDay()).toBe(1);
  },
};

// BULANAN — four months and the cut ones at each end.
export const MonthlyFourMonths: Story = {
  name: "Monthly, four months",
  render: () => <Monthly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(MONTHS_FROM, TODAY, "monthly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);

    await readsTheRule(canvas, MELATI, "monthly", MONTHS_FROM, TODAY);
    await periodsChain(canvas, keys);
  },
};

// TAHUNAN — the last 365 days: the year it started in, cut at the range, and this year.
export const YearlyTheLastYear: Story = {
  name: "Yearly, the last year",
  render: () => <Yearly />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const keys = timeSpine(YEAR_FROM, TODAY, "yearly");
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(keys.length);

    await readsTheRule(canvas, MELATI, "yearly", YEAR_FROM, TODAY);
    await periodsChain(canvas, keys);
  },
};

// THE GRAPH — Awal and Akhir in a graph of their own, Posisi (Rp); Perubahan with the money that moved, Nilai (Rp)
// (a-position-is-its-own-stat-type).
export const GraphPositionsApart: Story = {
  name: "Graph, positions apart",
  render: () => <DailyGraph />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-graph-position")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("analytic-graph-money")).toBeVisible();
    await expect(canvas.getByTestId("analytic-graph-position")).toHaveTextContent(i18n.t("analytic.graph.position"));
    await expect(canvas.getByTestId("analytic-graph-money")).toHaveTextContent(i18n.t("analytic.graph.money"));
  },
};

// ON A PHONE, HARIAN — each day a block of its lines, under each metric's name.
export const PhoneDaily: Story = {
  name: "Phone · Daily",
  render: () => <Daily />,
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await expect(canvas.getByTestId(`analytic-row-${TODAY}`)).toHaveTextContent(i18n.t("analytic.metric.receivable"));
    await expect(cell(canvas, TODAY, "payable_closing")).toBe(1_200_000);
  },
};
