import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asTeam } from "../../../../.storybook/pageStory";
import { asRole } from "../../../../.storybook/sessionScenario";
import { PAYABLE, liabilityAnalyticCalls } from "../../../../.storybook/liabilityAnalyticStub";
import { rememberedKey } from "../../../features/analytic/remembered";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { BySeller, LIABILITY_META, PUSAT, TODAY, WEEK, at, cell, loaded } from "./liabilityKit";

// HUTANG & PIUTANG › A LINK A ROLE MAY NOT READ (the-hutang-piutang-prototype-is-accepted, its row of that name): a CS or
// a warehouse's staff opening a link — or a remembered report — that carries Hutang or Piutang gets the report WITHOUT
// that metric, read the way a metric the group cannot read is dropped and a hidden sort falls back: no red error, and
// liability_service is never asked (the stub records every call, a refused one too). The rest of the link still reads; a
// link of those metrics alone opens with no metric chosen. An owner opening the same link keeps it. The server's
// refusal stays (LiabilityPicker's CsNotOffered asks it directly).

const meta = {
  title: "Pages/Every Team/Analytic/Hutang & Piutang/Links",
  ...LIABILITY_META,
} satisfies Meta<typeof BySeller>;

export default meta;
type Story = StoryObj<typeof meta>;

const CREATED = "metrics/orders/created";

/** A seller's link: Orders created and Hutang by day, sorted by Hutang Akhir. */
const OrdersAndHutang = at(`?g=daily&m=${CREATED},${PAYABLE}&${WEEK}&s=${PAYABLE}:payable_closing:desc`);

/** The bare menu entry — opens the remembered report. */
const FromTheMenu = at("");

/** No red error, and not one call to liability_service — after a beat, so a late read would have landed. */
async function neverAsked(canvas: ReturnType<typeof within>) {
  await new Promise((resolve) => setTimeout(resolve, 300));
  await expect(canvas.queryByTestId("analytic-error")).toBeNull();
  await expect(liabilityAnalyticCalls.length).toBe(0);
}

// A CS OPENS THE SELLER'S LINK — Orders created reads, by day as the link says; Hutang is gone from the chips and the
// table, its sort with it (the days, newest first — the time group's own sort).
export const CsLinkDropsHutang: Story = {
  name: "CS — the link without Hutang",
  beforeEach: [asRole(Role.SELLING_CS)],
  render: () => <OrdersAndHutang />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.queryByTestId("analytic-chip-metrics-liabilities-payable")).toBeNull();
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(7);
    await expect(canvas.getByTestId(`analytic-cell-${TODAY}-created_count`)).toBeVisible();
    await expect(canvas.queryByTestId("analytic-sort-payable_closing")).toBeNull();
    await expect(canvas.queryByTestId("analytic-head-metric-metrics-liabilities-payable")).toBeNull();
    await expect(canvas.getByTestId("analytic-sort-key")).toHaveAttribute("data-sort", "desc");
    await neverAsked(canvas);
  },
};

// A CS OPENS A LINK OF HUTANG & PIUTANG ALONE — what the screen shows with no metric chosen: the hint to add one. The
// link's Tim group goes too (groupOffered — ⚠ my spec, #506): it opens as an unknown group does, by shop.
export const CsLinkOfHutangAloneShowsNoMetric: Story = {
  name: "CS — Hutang & Piutang alone, no metric",
  beforeEach: [asRole(Role.SELLING_CS)],
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("analytic-empty")).toHaveTextContent(
      i18n.t("analytic.empty.noMetric", { group: i18n.t("analytic.groupPlural.shop") }),
    );
    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent(i18n.t("analytic.group.shop"));
    await expect(canvas.queryByTestId("analytic-chip-metrics-liabilities-payable")).toBeNull();
    await expect(canvas.queryByTestId("analytic-chip-metrics-liabilities-receivable")).toBeNull();
    await neverAsked(canvas);
  },
};

// A WAREHOUSE'S STAFF WHOSE REMEMBERED REPORT CARRIES THEM (left there before the role changed) — the menu opens it
// without them, as a link: no metric, no Tim group, no error, no call.
export const StaffRememberedReportDropsThem: Story = {
  name: "Warehouse staff — a remembered report without them",
  beforeEach: [
    asTeam(PUSAT),
    asRole(Role.WAREHOUSE_STAFF),
    () => {
      localStorage.setItem(rememberedKey(61n, PUSAT), `g=counterparty&m=${encodeURIComponent(PAYABLE)}&r=7d`);
    },
  ],
  render: () => <FromTheMenu />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent(i18n.t("analytic.group.shop"));
    await expect(canvas.queryByTestId("analytic-chip-metrics-liabilities-payable")).toBeNull();
    await neverAsked(canvas);
  },
};

// THE OWNER OPENS THE SAME LINK — kept whole: both metrics on the table, sorted by Hutang Akhir as the link says.
export const OwnerLinkKeepsHutang: Story = {
  name: "Owner — the link kept",
  render: () => <OrdersAndHutang />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.getByTestId("analytic-chip-metrics-liabilities-payable")).toBeVisible();
    await waitFor(() => expect(cell(canvas, TODAY, "payable_closing")).toBe(1_200_000));
    await expect(canvas.getByTestId("analytic-sort-payable_closing")).toHaveAttribute("data-sort", "desc");
    await expect(canvas.queryByTestId("analytic-error")).toBeNull();
    await expect(liabilityAnalyticCalls.length).toBeGreaterThan(0);
  },
};
