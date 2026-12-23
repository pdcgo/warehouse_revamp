import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, spyOn, waitFor, within } from "storybook/test";

import { LocationProbe, asTeam, routedPage } from "../../../.storybook/pageStory";
import { callsOf } from "../../../.storybook/holdRpc";
import { ADMIN_TEAM, asAdminTeam, asPlatformOnly } from "../../../.storybook/sessionScenario";
import { orderAnalyticClient } from "../../api/clients";
import { GroupType as PbGroupType } from "../../gen/warehouse/analytic_base/v1/analytic_pb";
import { Role } from "../../gen/warehouse/role_base/v1/role_pb";
import { rememberedKey } from "../../features/analytic/remembered";
import { ROOT_TEAM_ID } from "../../features/team/TeamContext";
import { userEvent } from "../../lib/userEventStory";
import { AnalyticPage } from "./index";

// A BARE ANALYTIC OPENS ON THE TEAM'S DEFAULT, AND THE LAST REPORT IS REMEMBERED (owner, 2026-12-01 —
// docs/business/analytic/rpc_provide_decision.md analytic-opens-on-the-teams-default-report,
// the-last-report-is-remembered-on-the-device). `/analytic` with no report in it is the menu's entry:
//
//   a selling team (Toko Melati, 12)       Shop × Orders created, most orders first
//   a warehouse (Gudang Pusat, 11)         Seller × Orders created, most orders first — counts only
//                                          (🔄 owner "B", #188)
//   the root team (1)                      Daily × Orders created, every team's orders per day (🔄 owner "A", #189)
//   the admin team (Tim Admin Pusat, 9)    no default — the empty report and its hint
//   something remembered                   that report, for this person (Ani, 61) in this team
//   a link carrying a report               exactly that report — never overwritten by what is remembered
//
// The remembered report lives in local storage, per person per team; preview.tsx forgets it before every story.

const CREATED = "metrics/orders/created";
const KEY = rememberedKey(61n, 12n);
const WAREHOUSE_KEY = rememberedKey(61n, 11n);
const ROOT_KEY = rememberedKey(61n, ROOT_TEAM_ID);
const asRoot = [asTeam(ROOT_TEAM_ID), asPlatformOnly(Role.ROOT)];

const at = (search: string) =>
  routedPage(
    [
      {
        path: "/analytic",
        element: (
          <>
            <AnalyticPage />
            <LocationProbe hidden />
          </>
        ),
      },
    ],
    `/analytic${search}`,
  );

const FromTheMenu = at("");
const ALinkByUser = at(`?g=user&m=${CREATED}&r=7d`);

const meta = {
  title: "Pages/Every Team/Analytic/Remembered",
  component: FromTheMenu,
  parameters: { dataRouter: true, signedIn: true },
  beforeEach: asTeam(12n),
} satisfies Meta<typeof FromTheMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

async function loaded(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  await waitFor(() => expect(canvas.getByTestId("analytic-table")).toBeVisible(), { timeout: 4000 });

  return canvas;
}

/** Pick an option in one of the page's inline selects — the list animates in before it takes a click. */
async function pick(canvas: ReturnType<typeof within>, testId: string, value: string) {
  await userEvent.click(canvas.getByTestId(testId));
  const option = await canvas.findByTestId(`${testId}-option-${value}`);
  await waitFor(() => expect(option).toBeVisible());
  await userEvent.click(option);
}

const search = (canvas: ReturnType<typeof within>) => canvas.getByTestId("location-search").textContent ?? "";

// THE SELLER'S DEFAULT — the menu opens on Orders created by shop over 30 days, most orders first, never the empty hint;
// the link is rewritten to it, and nothing is stored: it is the default.
export const ASellerOpensOnOrdersByShop: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Shop");
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.getByTestId("analytic-range")).toHaveTextContent("Last 30 days");
    await expect(canvas.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "desc");
    await expect(canvas.queryByTestId("analytic-empty")).toBeNull();
    await waitFor(() => expect(search(canvas)).toBe("?g=shop&m=metrics%2Forders%2Fcreated&r=30d"));
    await expect(canvas.queryByTestId("analytic-reset")).toBeNull();
    await expect(localStorage.getItem(KEY)).toBeNull();
  },
};

// THE WAREHOUSE'S DEFAULT — the orders it ships, by the seller each is for, most orders first; counts only
// (a-warehouse-sees-no-seller-money). Owner "B", 🔄 2026-12-01 (#188) — it was Daily.
export const AWarehouseOpensOnOrdersBySeller: Story = {
  beforeEach: asTeam(11n),
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Seller");
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.getByTestId("analytic-sort-created_count")).toHaveAttribute("data-sort", "desc");
    await waitFor(() => expect(canvas.queryByTestId("analytic-headline-created_total")).toBeNull());
    await expect(canvas.getByTestId("analytic-headline-created_count")).toBeVisible();
    await waitFor(() => expect(search(canvas)).toBe("?g=team&m=metrics%2Forders%2Fcreated&r=30d"));
    await expect(canvas.queryByTestId("analytic-reset")).toBeNull();
    await expect(localStorage.getItem(WAREHOUSE_KEY)).toBeNull();
  },
};

// THE ROOT TEAM'S DEFAULT — every team's orders added up, one row a day, newest first, with the money root keeps
// (owner "A", 🔄 2026-12-01, #189: "all first, without team grouped"). Nothing is stored: it is the default.
export const TheRootTeamOpensOnEveryTeamsOrdersByDay: Story = {
  beforeEach: asRoot,
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Daily");
    await expect(canvas.getByTestId("analytic-chip-metrics-orders-created")).toBeVisible();
    await expect(canvas.getByTestId("analytic-range")).toHaveTextContent("Last 30 days");
    await expect(canvas.getByTestId("analytic-sort-key")).toHaveAttribute("data-sort", "desc");
    await waitFor(() => expect(canvas.getByTestId("analytic-headline-created_total")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("analytic-empty")).toBeNull();
    await waitFor(() => expect(search(canvas)).toBe("?g=daily&m=metrics%2Forders%2Fcreated&r=30d"));
    await expect(canvas.queryByTestId("analytic-reset")).toBeNull();
    await expect(localStorage.getItem(ROOT_KEY)).toBeNull();
  },
};

// THE ROOT TEAM'S DEFAULT IS ASKED FOR EVERY TEAM — the figures are read as the root team, with no seller or
// warehouse filter, so the server adds every team's orders into each day.
export const TheRootTeamsDefaultNamesNoTeam: Story = {
  beforeEach: [
    ...asRoot,
    () => {
      const figures = spyOn(orderAnalyticClient, "metricData");

      return () => figures.mockRestore();
    },
  ],
  play: async ({ canvasElement }) => {
    await loaded(canvasElement);

    await waitFor(() => expect(callsOf(orderAnalyticClient.metricData).length).toBeGreaterThan(0));
    for (const [req] of callsOf(orderAnalyticClient.metricData)) {
      const r = req as { teamId: bigint; filters: { f: { case?: string } }[] };
      await expect(r.teamId).toBe(ROOT_TEAM_ID);
      const teamFilters = r.filters.map((f) => f.f.case).filter((c) => c === "teamFilter" || c === "warehouseFilter");
      await expect(teamFilters).toEqual([]);
    }
  },
};

// RESET ON THE ROOT TEAM — back to every team's orders by day, not the empty report.
export const TheRootTeamsResetGoesBackToItsDefault: Story = {
  beforeEach: [
    ...asRoot,
    () => {
      localStorage.setItem(ROOT_KEY, `g=team&m=${CREATED}&r=7d`);
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Seller");

    await userEvent.click(canvas.getByTestId("analytic-reset"));

    await waitFor(() => expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Daily"));
    await waitFor(() => expect(search(canvas)).toBe("?g=daily&m=metrics%2Forders%2Fcreated&r=30d"));
    await expect(localStorage.getItem(ROOT_KEY)).toBeNull();
    await expect(canvas.queryByTestId("analytic-reset")).toBeNull();
  },
};

// THE ADMIN TEAM HAS NO DEFAULT — its own Analytic reads its own team only, so it keeps the empty report and its hint
// (⚠ the build's reading, recorded with #189).
export const TheAdminTeamStillOpensEmpty: Story = {
  beforeEach: [asTeam(ADMIN_TEAM.id), asAdminTeam()],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("analytic-empty")).toBeVisible(), { timeout: 4000 });
    await expect(canvas.queryByTestId("analytic-chip-metrics-orders-created")).toBeNull();
    await expect(search(canvas)).toBe("");
  },
};

// A CHANGE IS REMEMBERED, BY ITSELF — the group moved to Daily is stored for Ani in Toko Melati; moved back to Shop the
// report is the default again, and the stored one is forgotten.
export const AChangeIsRemembered: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await pick(canvas, "analytic-group", "daily");
    await waitFor(() => expect(localStorage.getItem(KEY)).toBe("g=daily&m=metrics%2Forders%2Fcreated&r=30d"));
    // The store is written in the click itself; the page redraws a moment later.
    await waitFor(() => expect(canvas.getByTestId("analytic-reset")).toBeVisible(), { timeout: 5000 });

    await pick(canvas, "analytic-group", "shop");
    await waitFor(() => expect(localStorage.getItem(KEY)).toBeNull());
    await waitFor(() => expect(canvas.queryByTestId("analytic-reset")).toBeNull());
  },
};

// THE MENU OPENS THE REMEMBERED REPORT — Orders created by person over 7 days, as Ani left it; the link carries it.
export const TheMenuOpensTheRememberedReport: Story = {
  beforeEach: () => {
    localStorage.setItem(KEY, `g=user&m=${CREATED}&r=7d`);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Created by");
    await expect(canvas.getByTestId("analytic-range")).toHaveTextContent("Last 7 days");
    await waitFor(() => expect(search(canvas)).toBe("?g=user&m=metrics%2Forders%2Fcreated&r=7d"));
    await expect(canvas.getByTestId("analytic-reset")).toBeVisible();
  },
};

// ONE TEAM'S REPORT IS NOT ANOTHER'S — what Ani left in Toko Melati does not open in Gudang Pusat.
export const AnotherTeamsReportIsNotOpened: Story = {
  beforeEach: [
    asTeam(11n),
    () => {
      localStorage.setItem(KEY, `g=user&m=${CREATED}&r=7d`);
    },
  ],
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Seller");
    await expect(localStorage.getItem(KEY)).toBe(`g=user&m=${CREATED}&r=7d`);
  },
};

// A LINK WINS — a link carrying a report opens exactly that report, and opening it overwrites nothing remembered.
export const ALinkWinsOverTheRememberedReport: Story = {
  render: () => <ALinkByUser />,
  beforeEach: () => {
    localStorage.setItem(KEY, "g=daily&m=metrics%2Forders%2Fcreated&r=7d");
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Created by");
    // The link as it was sent — not rewritten.
    await expect(search(canvas)).toBe(`?g=user&m=${CREATED}&r=7d`);
    await expect(localStorage.getItem(KEY)).toBe("g=daily&m=metrics%2Forders%2Fcreated&r=7d");
  },
};

// RESET TO DEFAULT — the team's default back, the remembered report forgotten, the button gone.
export const ResetToDefaultForgetsIt: Story = {
  beforeEach: () => {
    localStorage.setItem(KEY, `g=user&m=${CREATED}&r=7d`);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await userEvent.click(canvas.getByTestId("analytic-reset"));

    await waitFor(() => expect(canvas.getByTestId("analytic-group")).toHaveTextContent("Shop"));
    await expect(canvas.getByTestId("analytic-range")).toHaveTextContent("Last 30 days");
    await waitFor(() => expect(search(canvas)).toBe("?g=shop&m=metrics%2Forders%2Fcreated&r=30d"));
    await expect(localStorage.getItem(KEY)).toBeNull();
    await expect(canvas.queryByTestId("analytic-reset")).toBeNull();
  },
};

// IN INDONESIAN — the button reads Kembalikan default.
export const ResetInIndonesian: Story = {
  globals: { locale: "id" },
  beforeEach: () => {
    localStorage.setItem(KEY, `g=user&m=${CREATED}&r=7d`);
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);

    await expect(canvas.getByTestId("analytic-reset")).toHaveTextContent("Kembalikan default");
  },
};

// THE FIRST OPEN ASKS ONCE — the default is read in the first render and the link rewritten after it under the same
// query key, so the rewrite asks nothing again: one search, the rows' figures and the headline once each — as a link to
// the same report.
export const TheFirstOpenAsksOnce: Story = {
  beforeEach: () => {
    const searches = spyOn(orderAnalyticClient, "metricSearch");
    const figures = spyOn(orderAnalyticClient, "metricData");

    return () => {
      searches.mockRestore();
      figures.mockRestore();
    };
  },
  play: async ({ canvasElement }) => {
    const canvas = await loaded(canvasElement);
    await waitFor(() => expect(search(canvas)).toBe("?g=shop&m=metrics%2Forders%2Fcreated&r=30d"));
    // Settle: anything a second render would ask has had its chance.
    await new Promise((r) => setTimeout(r, 500));

    await expect(callsOf(orderAnalyticClient.metricSearch)).toHaveLength(1);
    const groups = callsOf(orderAnalyticClient.metricData).map(([req]) => (req as { groupBy: PbGroupType }).groupBy);
    await expect([...groups].sort()).toEqual([PbGroupType.SUMMARY, PbGroupType.SHOP].sort());
  },
};
