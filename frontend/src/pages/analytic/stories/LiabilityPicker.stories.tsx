import type { Meta, StoryObj } from "@storybook/react-vite";
import { Code } from "@connectrpc/connect";
import { expect, waitFor, within } from "storybook/test";

import { PAYABLE, RECEIVABLE } from "../../../../.storybook/liabilityAnalyticStub";
import { asRole } from "../../../../.storybook/sessionScenario";
import { asTeam } from "../../../../.storybook/pageStory";
import { liabilityAnalyticClient } from "../../../api/clients";
import {
  ASSET_METRICS,
  FINANCE_METRICS,
  LIABILITY_METRICS,
  METRICS,
  METRIC_CATEGORIES,
  PROTOTYPE_CATEGORIES,
  PROTOTYPE_GROUPS,
  PROTOTYPE_METRICS,
  TABLE_GROUPS,
  catalogueMetrics,
  metricCategories,
  tableGroups,
} from "../../../features/analytic/catalogue";
import { GroupType } from "../../../gen/warehouse/analytic_base/v1/analytic_pb";
import { Role } from "../../../gen/warehouse/role_base/v1/role_pb";
import i18n from "../../../i18n/config";
import { userEvent } from "../../../lib/userEventStory";
import {
  LIABILITY_META,
  LIVE_CATEGORIES,
  MELATI,
  Nothing,
  PUSAT,
  TODAY,
  WEEK_FROM,
  categoriesIn,
  notOffered,
  openMenu,
} from "./liabilityKit";

// HUTANG & PIUTANG › THE PICKER — acceptance analytic/liability_metric.md given 12 (`frontend`): `selling:owner`, group
// daily, *add analytic metric* → the category Hutang & Piutang comes after Finance · it holds Hutang and Piutang. Read
// off the LIVE catalogue — no prototype flag (the-hutang-piutang-prototype-is-accepted). A CS or a warehouse's staff, whom
// the request's policy refuses, is not offered it (liability-is-its-own-menu-of-three's readers).

const meta = {
  title: "Pages/Every Team/Analytic/Hutang & Piutang/Picker",
  ...LIABILITY_META,
} satisfies Meta<typeof Nothing>;

export default meta;
type Story = StoryObj<typeof meta>;

// GIVEN 12 — Hutang & Piutang comes RIGHT AFTER Finance, and holds Hutang then Piutang. The play ends with the category
// open: the picker's picture.
export const PickerOffersHutangAndPiutang: Story = {
  name: "12 · After Finance, Hutang and Piutang",
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });

    const menu = await openMenu(canvas);
    await expect(categoriesIn(menu)).toEqual(LIVE_CATEGORIES);
    const finance = menu.getByTestId("analytic-category-finance");
    const liability = menu.getByTestId("analytic-category-liability");
    await expect(finance.nextElementSibling).toBe(liability);
    await expect(liability).toHaveTextContent(i18n.t("analytic.category.liability"));

    await userEvent.click(liability);
    await expect(liability).toHaveAttribute("aria-pressed", "true");
    const list = within(menu.getByTestId("analytic-category-liability-metrics"));
    const metrics = list.getAllByTestId(/^analytic-metric-metrics-[a-z_-]+$/);
    await expect(metrics.map((m) => m.getAttribute("data-testid"))).toEqual([
      "analytic-metric-metrics-liabilities-payable",
      "analytic-metric-metrics-liabilities-receivable",
    ]);
    await expect(metrics[0]).toHaveTextContent(i18n.t("analytic.metric.payable"));
    await expect(metrics[1]).toHaveTextContent(i18n.t("analytic.metric.receivable"));
  },
};

// THE LIVE SCREEN OFFERS IT — the app as it always runs, with no prototype shown: Hutang & Piutang is in the live
// catalogue (its two metrics right after Finance's, the category after Finance), the prototype lists are empty again,
// and *Kelompokkan per* offers Tim after the live id groups and before the time groups.
export const TheLiveScreenOffersIt: Story = {
  name: "Live, no prototype flag",
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    // Compared as booleans: a failing match on a MetricDef would print its whole generated descriptor graph.
    await expect(catalogueMetrics() === METRICS).toBe(true);
    await expect(metricCategories() === METRIC_CATEGORIES).toBe(true);
    await expect(tableGroups() === TABLE_GROUPS).toBe(true);
    await expect(PROTOTYPE_METRICS.length + PROTOTYPE_CATEGORIES.length + PROTOTYPE_GROUPS.length).toBe(0);
    // Finance's two, then Hutang and Piutang, then Assets' two after them (the category after Hutang & Piutang, #518).
    await expect(METRICS.slice(-6).map((m) => m.metricId)).toEqual(
      [...FINANCE_METRICS, ...LIABILITY_METRICS, ...ASSET_METRICS].map((m) => m.metricId),
    );
    await expect(LIABILITY_METRICS.map((m) => m.metricId)).toEqual([PAYABLE, RECEIVABLE]);

    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });

    await userEvent.click(canvas.getByTestId("analytic-group"));
    await waitFor(() => expect(canvas.getByTestId("analytic-group-option-counterparty")).toBeVisible());
    await expect(canvas.getByTestId("analytic-group-option-counterparty")).toHaveTextContent(i18n.t("analytic.group.counterparty"));
    const options = canvas
      .getAllByTestId(/^analytic-group-option-[a-z_]+$/)
      .map((o: HTMLElement) => o.getAttribute("data-testid")!.slice("analytic-group-option-".length));
    await expect(options.slice(options.indexOf("change_type"), options.indexOf("daily") + 1)).toEqual(["change_type", "counterparty", "daily"]);
    await userEvent.keyboard("{Escape}");

    const menu = await openMenu(canvas);
    await expect(categoriesIn(menu)).toEqual(LIVE_CATEGORIES);
  },
};

// A CS IS NOT OFFERED IT (from the request's policy — liability-is-its-own-menu-of-three's readers): the category is gone
// from the picker and a search finds neither metric. And the stub — as the server — refuses a CS the DATA itself.
export const CsNotOffered: Story = {
  name: "CS — not offered",
  beforeEach: [asRole(Role.SELLING_CS)],
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    await notOffered(canvasElement);
    await expect(
      liabilityAnalyticClient.metricData({
        teamId: MELATI,
        groupBy: GroupType.SUMMARY,
        filters: [{ f: { case: "dateRangeFilter", value: { dateMin: WEEK_FROM, dateMax: TODAY } } }],
        metricIds: [PAYABLE],
      }),
    ).rejects.toMatchObject({ code: Code.PermissionDenied });
  },
};

// A WAREHOUSE'S STAFF IS NOT OFFERED IT either — its owner is (LiabilityTimGroup's ByTeamWarehouse).
export const StaffNotOffered: Story = {
  name: "Warehouse staff — not offered",
  beforeEach: [asTeam(PUSAT), asRole(Role.WAREHOUSE_STAFF)],
  render: () => <Nothing />,
  play: async ({ canvasElement }) => {
    await notOffered(canvasElement);
  },
};
