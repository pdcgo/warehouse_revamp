import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";

import { asPlatformOnly, asRole } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { liabilityAnalyticCalls, liabilityReport } from "../../../../.storybook/liabilityAnalyticStub";
import { toaster } from "../../../components/feedback/Toaster";
import { ROOT_TEAM_ID } from "../../../features/team/TeamContext";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import {
  BySeller,
  ByTimUnsorted,
  ByWarehouse,
  FIELDS,
  LIABILITY_META,
  MELATI,
  PHONE,
  PUSAT,
  TODAY,
  WEEK_FROM,
  WithOrders,
  cell,
  headline,
  loaded,
  openMenu,
  readsTheRule,
} from "./liabilityKit";

// HUTANG & PIUTANG › THE TIM GROUP — *Tim* / *Team*, its own entry in *Kelompokkan per* (the-hutang-piutang-prototype-is-
// accepted, *the team group* row): a row is the OTHER team of each of the reader's pairs — a seller's warehouses, a
// warehouse's sellers — named like the seller and warehouse groups; the root team reads every team, a row per team with
// its own totals. With nothing chosen the rows rank by the first field (*sort* row), and the line above them says a quiet
// or settled pair is a row too (*the rows line under Tim* row).

const meta = {
  title: "Pages/Every Team/Analytic/Hutang & Piutang/Tim group",
  ...LIABILITY_META,
} satisfies Meta<typeof BySeller>;

export default meta;
type Story = StoryObj<typeof meta>;

const rowIds = (canvas: ReturnType<typeof within>) =>
  canvas.getAllByTestId(/^analytic-row-/).map((r: HTMLElement) => r.getAttribute("data-testid"));

// PER TIM, A SELLING TEAM — Toko Melati's rows are its WAREHOUSES, named. Gudang Cabang's row is acceptance given 4 to
// the rupiah; Gudang Pusat's Hutang Akhir is given 1's 1.200.000. Toko Kenanga's debt to Gudang Pusat is no row and no
// part of the headline (given 9) — in what the stub SENT, not only on screen. Positions add up across teams.
export const ByTeamSelling: Story = {
  name: "A selling team — its warehouses",
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowIds(canvas)).toEqual(["analytic-row-11", "analytic-row-14"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat"));
    await expect(canvas.getByTestId("analytic-row-14")).toHaveTextContent("Gudang Cabang");

    const rows = await readsTheRule(canvas, MELATI, "counterparty", WEEK_FROM, TODAY);
    await expect([...rows.keys()]).toEqual(["11", "14"]);

    await expect(cell(canvas, "14", "payable_opening")).toBe(300_000);
    await expect(cell(canvas, "14", "payable_closing")).toBe(0);
    await expect(cell(canvas, "14", "payable_change")).toBe(-300_000);
    await expect(cell(canvas, "14", "receivable_opening")).toBe(0);
    await expect(cell(canvas, "14", "receivable_closing")).toBe(200_000);
    await expect(cell(canvas, "14", "receivable_change")).toBe(200_000);
    await expect(cell(canvas, "11", "payable_closing")).toBe(1_200_000);

    await expect(headline(canvas, "payable_closing")).toBe(1_200_000);
    await expect(headline(canvas, "receivable_closing")).toBe(200_000);
    for (const [field] of FIELDS.filter(([f]) => !f.endsWith("change"))) {
      await expect(headline(canvas, field)).toBe(cell(canvas, "11", field) + cell(canvas, "14", field));
    }
    await expect(canvas.getByTestId("analytic-rows-line")).toHaveTextContent(i18n.t("analytic.rowsLineCounterparty.team"));
    await expect(liabilityAnalyticCalls.some((c) => c.rpc === "metricSearch")).toBe(true);
    await expect(liabilityAnalyticCalls.every((c) => c.teamId === MELATI)).toBe(true);
  },
};

// PER TIM, A WAREHOUSE — Gudang Pusat's rows are the SELLERS that owe it, ranked by Piutang Akhir; Toko Anggrek's quiet
// pair (nothing moved in two months) is a row with its position, its Perubahan 0.
export const ByTeamWarehouse: Story = {
  name: "A warehouse — its sellers",
  beforeEach: [asTeam(PUSAT), asRole(Role.WAREHOUSE_OWNER)],
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(rowIds(canvas)).toEqual(["analytic-row-12", "analytic-row-13", "analytic-row-15"]);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-12")).toHaveTextContent("Toko Melati"));
    await expect(canvas.getByTestId("analytic-row-15")).toHaveTextContent("Toko Anggrek");

    await readsTheRule(canvas, PUSAT, "counterparty", WEEK_FROM, TODAY);
    await expect(cell(canvas, "12", "receivable_closing")).toBe(1_200_000);
    await expect(cell(canvas, "15", "receivable_opening")).toBe(450_000);
    await expect(cell(canvas, "15", "receivable_closing")).toBe(450_000);
    await expect(cell(canvas, "15", "receivable_change")).toBe(0);
    await expect(headline(canvas, "payable_closing")).toBe(0);
    await expect(liabilityAnalyticCalls.every((c) => c.teamId === PUSAT)).toBe(true);
  },
};

// THE ROOT TEAM, PER TIM — every team a row with its OWN totals (the 🔄 owner B): each selling team and warehouse with a
// pair. Every team's Hutang together is every team's Piutang together (acceptance given 11) — the headline shows it.
export const RootByTeam: Story = {
  name: "Root — every team",
  beforeEach: [asTeam(ROOT_TEAM_ID), asPlatformOnly(Role.ROOT)],
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getAllByTestId(/^analytic-row-/)).toHaveLength(5);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-12")).toHaveTextContent("Toko Melati"));
    await expect(canvas.getByTestId("analytic-row-11")).toHaveTextContent("Gudang Pusat");

    const rows = await readsTheRule(canvas, ROOT_TEAM_ID, "counterparty", WEEK_FROM, TODAY);
    await expect([...rows.keys()]).toEqual(["11", "12", "13", "14", "15"]);
    // Toko Melati's row is its own totals: what it owes Gudang Pusat, and what Gudang Cabang owes it.
    await expect(cell(canvas, "12", "payable_closing")).toBe(1_200_000);
    await expect(cell(canvas, "12", "receivable_closing")).toBe(200_000);

    await expect(headline(canvas, "payable_closing")).toBe(headline(canvas, "receivable_closing"));
    await expect(headline(canvas, "payable_opening")).toBe(headline(canvas, "receivable_opening"));
    await expect(headline(canvas, "payable_closing")).toBeGreaterThan(0);
    await expect(liabilityAnalyticCalls.every((c) => c.teamId === ROOT_TEAM_ID)).toBe(true);
  },
};

// NOTHING CHOSEN, THE SCREEN'S OWN RULE — the first field of the first metric, Hutang Awal, largest first (the accept's
// *sort* row: not Akhir, though the prototype's pictures were sorted by it; never a default of these metrics' own). The
// rows come in that order, its heading shows the sort and no other does, and the link stays without a sort.
export const DefaultSortIsTheFirstField: Story = {
  name: "Nothing chosen — Hutang Awal sorts",
  render: () => <ByTimUnsorted />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    const byFirstField = [...liabilityReport(MELATI, "counterparty", WEEK_FROM, TODAY).entries()]
      .sort(([ka, a], [kb, b]) => b.payableOpening - a.payableOpening || Number(kb) - Number(ka))
      .map(([key]) => `analytic-row-${key}`);
    await waitFor(() => expect(rowIds(canvas)).toEqual(byFirstField));
    await expect(canvas.getByTestId("analytic-sort-payable_opening")).toHaveAttribute("data-sort", "desc");
    for (const [field] of FIELDS.filter(([f]) => f !== "payable_opening")) {
      await expect(canvas.getByTestId(`analytic-sort-${field}`)).not.toHaveAttribute("data-sort");
    }
    // Ranked by liability_service, as Hutang's own rows: the search asked it for Hutang.
    await expect(liabilityAnalyticCalls.filter((c) => c.rpc === "metricSearch").map((c) => c.metricIds[0])).toEqual([
      "metrics/liabilities/payable",
    ]);
  },
};

// THE ROWS LINE UNDER TIM, A TEAM'S OWN VIEW — worded for this group (the accept's *rows line* row): a quiet or settled
// pair is a row too — Toko Anggrek's quiet debt here — so the line never says the teams that owe; and it is not the
// line every other group keeps ("<group> yang punya <metric> di periode ini").
export const RowsLineUnderTimATeam: Story = {
  name: "Rows line — a team",
  beforeEach: [asTeam(PUSAT), asRole(Role.WAREHOUSE_OWNER)],
  render: () => <ByWarehouse />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-row-15")).toBeVisible();
    const line = canvas.getByTestId("analytic-rows-line");
    await expect(line).toHaveTextContent(i18n.t("analytic.rowsLineCounterparty.team"));
    await expect(line).not.toHaveTextContent(i18n.t("analytic.rowsLineCounterparty.root"));
    const everyOtherGroups = i18n.t("analytic.rowsLine", {
      group: i18n.t("analytic.groupPlural.counterparty"),
      metric: i18n.t("analytic.metric.receivable").toLowerCase(),
    });
    await expect(line).not.toHaveTextContent(everyOtherGroups);
  },
};

// THE ROWS LINE UNDER TIM, THE ROOT TEAM — it reads every team (a row is a team with its own totals), so the line says
// every team with a record, not the teams with yours.
export const RowsLineUnderTimRoot: Story = {
  name: "Rows line — root",
  beforeEach: [asTeam(ROOT_TEAM_ID), asPlatformOnly(Role.ROOT)],
  render: () => <BySeller />,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    const line = canvas.getByTestId("analytic-rows-line");
    await expect(line).toHaveTextContent(i18n.t("analytic.rowsLineCounterparty.root"));
    await expect(line).not.toHaveTextContent(i18n.t("analytic.rowsLineCounterparty.team"));
  },
};

// ON A PHONE, PER TIM — each warehouse a block.
export const PhoneByTeam: Story = {
  name: "Phone · Tim",
  render: () => <BySeller />,
  globals: PHONE,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(within(canvas.getByTestId("analytic-table")).queryAllByRole("columnheader")).toHaveLength(0);
    await waitFor(() => expect(canvas.getByTestId("analytic-row-14")).toHaveTextContent("Gudang Cabang"));
    await expect(cell(canvas, "14", "receivable_closing")).toBe(200_000);
  },
};

// BESIDE AN ORDER METRIC — Hutang with Orders created by day; grouped by Tim, Orders created cannot follow, so it is
// dropped and the screen says so (a-group-change-drops-the-columns-that-cannot-follow), and the picker then greys it
// with the reason (a-metric-that-cannot-group-is-greyed). Hutang stays.
export const MixedWithOrders: Story = {
  name: "Beside Orders created",
  render: () => <WithOrders />,
  play: async ({ canvasElement }) => {
    toaster.remove();
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();

    await userEvent.click(canvas.getByTestId("analytic-group"));
    await waitFor(() => expect(canvas.getByTestId("analytic-group-option-counterparty")).toBeVisible());
    await userEvent.click(canvas.getByTestId("analytic-group-option-counterparty"));

    await waitFor(() => expect(canvas.queryByTestId("analytic-chip-metrics-orders-created")).toBeNull());
    await expect(canvas.getByTestId("analytic-chip-metrics-liabilities-payable")).toBeVisible();
    const removed = i18n.t("analytic.toast.metricRemoved", { count: 1, metrics: i18n.t("analytic.metric.ordersCreated") });
    await waitFor(() => expect(within(document.body).getByText(removed)).toBeVisible(), { timeout: 5000 });
    await waitFor(() => expect(rowIds(canvas)).toEqual(["analytic-row-11", "analytic-row-14"]));

    const menu = await openMenu(canvas);
    await userEvent.click(menu.getByTestId("analytic-category-order"));
    await expect(menu.getByTestId("analytic-metric-metrics-orders-created")).toHaveAttribute("data-disabled");
    await expect(menu.getByTestId("analytic-metric-metrics-orders-created-reason")).toHaveTextContent(
      i18n.t("analytic.cannotGroup", { group: i18n.t("analytic.groupPlural.counterparty") }),
    );
  },
};
