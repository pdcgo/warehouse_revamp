import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, spyOn, waitFor, within } from "storybook/test";

import { type HeldRpc, callsOf, holdRpc } from "../../../.storybook/holdRpc";
import { LocationProbe, asTeam, marker, routedPage } from "../../../.storybook/pageStory";
import { orders, shops, teams, users } from "../../../.storybook/fixtures";
import { asAdminTeam, orderExportScenario, orderStatScenario } from "../../../.storybook/sessionScenario";
import { closeShopForStory } from "../../../.storybook/shopStub";
import { orderClient, teamClient, userClient } from "../../api/clients";
import { toastSays } from "../../components/feedback/toastStory";
import { fillIn } from "../../components/inputs/fillInStory";
import { searchTeamCode } from "../../components/teams/teamSearchStory";
import { OrderExportView, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { userEvent } from "../../lib/userEventStory";
import { OrdersPage } from "./index";
import { aWordIsOneRead } from "../../components/chrome/settledSearchStory";

// THE ORDER LIST AS THE SELLING TEAM SEES IT — Toko Melati, standing in front of the orders it took.
//
// OrderList is read from BOTH ENDS (#151): `team_id` means "the team you hold a role in", and the server matches it
// against the order's selling team OR its warehouse. A warehouse's orders are its own screen at `/warehouse-orders`
// (Pages/Warehouse Order/List); a warehouse team that opens `/orders` is sent there (the-old-warehouse-list-is-retired,
// the story `AWarehouseOnOrdersLandsOnItsList` below).
//
// The team is chosen by planting the current-team key before the providers mount (`asTeam`), which
// is the same thing the team switcher does — the page itself has no prop for it, and should not.

const TEAM = teams[1]!; // Toko Melati (12)

const Routed = routedPage(
  [
    { path: "/orders", element: <OrdersPage /> },
    marker("/orders/new", "at-order-create"),
    marker("/orders/:orderId", "at-order-detail"),
    marker("/order-drafts", "at-order-drafts"),
    marker("/warehouse-orders", "at-warehouse-orders"),
  ],
  "/orders",
);

/**
 * WHERE THE FILTER CONTROLS ARE. On a phone every control but the search lives in a bottom sheet behind
 * the Filter button (`FilterBar`, rule 4) — and the story runner's canvas IS phone-width — so open it
 * when it is there and hand back its scope. On a desktop canvas the controls are inline.
 */
async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("orders-filters-open");

  if (!open) {
    return canvas;
  }

  await userEvent.click(open);
  const sheet = await screen.findByTestId("orders-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());

  return within(sheet);
}

const meta = {
  title: "Pages/Selling/Orders/List",
  component: OrdersPage,
  parameters: {
    // `useTeam()` throws outside a TeamProvider, and this page reads the current team on every path.
    signedIn: true,
    // The page builds its own data router (see pageStory.tsx), so the shared one stands down.
    dataRouter: true,
    layout: "fullscreen",
  },
  beforeEach: asTeam(TEAM.id),
  render: () => <Routed />,
} satisfies Meta<typeof OrdersPage>;

export default meta;
type Story = StoryObj<typeof meta>;

// The fixture orders this team placed, and the one it must never see.
const OWN = orders.filter((o) => o.teamId === TEAM.id);
const SOMEONE_ELSES = orders.find((o) => o.teamId !== TEAM.id)!;
// 109 ships from the OTHER warehouse (Gudang Cabang). It is still Melati's order, so it belongs here
// — which is the half of the two-sided read that a selling-team-only stub would still get right, and
// the reason the warehouse story checks the mirror of it.
const SHIPPED_FROM_ELSEWHERE = OWN.find((o) => o.warehouseId !== teams[0]!.id)!;

// ── The states worth looking at ─────────────────────────────────────────────────────────────────

export const Default: Story = {};

// THE SAME LIST, ON A PHONE-SHAPED CANVAS (owner). What to look at: the stat tiles stacking, the
// filter strip wrapping rather than squeezing its pickers (FilterBar's rule), and the TABLE — a
// row of columns written for a desktop, on a screen that cannot hold them.
//
// ⚠ No `play()`: the `viewport` global resizes the WORKBENCH canvas only, and the story runner has one
// fixed viewport (MobileLayout.stories), so an assertion here would describe a width nothing renders
// at. This is for looking. The shell around it is Layouts/Mobile/AppShell.
export const Mobile: Story = {
  globals: { viewport: { value: "mobile2" } },
};

// ── The rules worth failing on ──────────────────────────────────────────────────────────────────

// THE SCOPE IS THE TEAM, whichever warehouse the goods leave from. A selling team's list is every
// order it took and nothing else — another team's orders are not "not shown yet", they are not this
// team's business at all.
/**
 * A WAREHOUSE ON `/orders` LANDS ON ITS OWN LIST (the-old-warehouse-list-is-retired) — the old warehouse list is gone; an
 * old bookmark or a pasted link opens `/warehouse-orders` instead of a screen nobody maintains.
 */
export const AWarehouseOnOrdersLandsOnItsList: Story = {
  beforeEach: asTeam(teams[0]!.id),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("at-warehouse-orders")).toBeInTheDocument();
    await expect(canvas.queryByTestId("orders-table")).toBeNull();
  },
};

// THE TEAM KNOWN LATE (#351): until the memberships answer there is no team, so the page draws nothing and asks
// nothing — never the seller's screen for a beat, whose Tim column's team names (TeamList over every type) went out
// with no team (`rowShowsShop` reads false then): the speed audit's orders sent one TeamList too many on some loads.
// The warehouse filter's own TeamList (warehouses only) is the screen's, and still goes out once the team is known.
let membershipsHeld: HeldRpc | undefined;

function holdMemberships() {
  membershipsHeld = holdRpc(userClient, "teamAccessList");
  const teamList = spyOn(teamClient, "teamList");

  return () => {
    membershipsHeld?.restore();
    teamList.mockRestore();
  };
}

/** The Tim column's names — the TeamList over every team type; the warehouse filter asks for warehouses only. */
const timColumnReads = () =>
  callsOf(teamClient.teamList).filter(
    ([req]) => ((req as { filter?: { teamType?: TeamType } }).filter?.teamType ?? TeamType.UNSPECIFIED) === TeamType.UNSPECIFIED,
  );

/** While the memberships are held: they are asked, nothing else of the team's is, and neither screen draws. */
async function nothingBeforeTheTeam(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);

  await waitFor(() => expect(callsOf(userClient.teamAccessList)).toHaveLength(1), { timeout: 5000 });
  await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  await expect(canvas.queryByTestId("orders-no-team")).toBeNull();
  await expect(canvas.queryByTestId("orders-search")).toBeNull();
  await expect(canvas.queryByTestId("at-warehouse-orders")).toBeNull();
}

export const TheTeamKnownLate: Story = {
  name: "Team known late",
  beforeEach: holdMemberships,
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("orders-table")).toBeVisible(), { timeout: 5000 });
    await expect(canvas.queryByTestId("orders-no-team")).toBeNull();
    // A selling team's rows name SHOPS: the team names are never asked.
    await expect(timColumnReads()).toHaveLength(0);
  },
};

/** …and a warehouse that opens the address waits for its team too, then lands on its own list — never the seller's
 * screen, nor its team names, on the way. */
export const AWarehouseKnownLateLandsOnItsList: Story = {
  name: "Team known late — a warehouse",
  beforeEach: () => {
    asTeam(teams[0]!.id)();

    return holdMemberships();
  },
  play: async ({ canvasElement }) => {
    await nothingBeforeTheTeam(canvasElement);

    membershipsHeld?.release();
    const canvas = within(canvasElement);

    await expect(await canvas.findByTestId("at-warehouse-orders", {}, { timeout: 5000 })).toBeInTheDocument();
    await expect(canvas.queryByTestId("orders-table")).toBeNull();
    await expect(callsOf(teamClient.teamList)).toHaveLength(0);
  },
};

export const ShowsEveryOrderThisTeamPlacedAndNobodyElses: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument());

    for (const o of OWN) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }

    // Toko Kenanga's order, sitting in the same warehouse — invisible from here.
    await expect(canvas.queryByTestId(`order-row-${SOMEONE_ELSES.id}`)).toBeNull();
    // …and an order of ours that ships from a different building is still ours.
    await expect(canvas.getByTestId(`order-row-${SHIPPED_FROM_ELSEWHERE.id}`)).toBeInTheDocument();
  },
};

// The header carries the team, so somebody looking at two tabs on two teams can tell which is which
// without reading the rows.
export const TheHeaderNamesTheTeamAndOffersANewOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByText(TEAM.name)).toBeInTheDocument());

    await userEvent.click(canvas.getByTestId("open-create-order"));
    await waitFor(() => expect(screen.getByTestId("at-order-create")).toBeInTheDocument());
  },
};

// ⚠ THE SHOP FILTER IS THE VISIBLE DIFFERENCE BETWEEN THE TWO VERSIONS. A shop belongs to a SELLING
// team, so it is offered here — and picking one narrows the table server-side, because the list is
// paginated and a client-side filter would narrow the loaded page while the pager kept counting the
// whole set.
export const TheShopFilterIsOfferedAndNarrowsTheTable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const shop = shops[1]!; // Melati Store — orders 102, 105, 108
    const onThatShop = OWN.filter((o) => o.shopId === shop.id);
    const elsewhere = OWN.find((o) => o.shopId !== shop.id)!;

    // ShopSelect renders INLINE (it has to work inside modal Dialogs), so its options are beside it —
    // in the canvas on a desktop, in the filter sheet on a phone.
    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("shop-select"));
    const option = await controls.findByTestId(`shop-select-option-${shop.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${elsewhere.id}`)).toBeNull());
    for (const o of onThatShop) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }
  },
};

// A CLOSED SHOP STAYS A FILTER (report-filters-offer-closed-shops): Melati Store, closed, is offered after the open
// shops, badged Closed — picked, its orders are the table, and the field keeps the badge.
export const TheShopFilterOffersAClosedShopLastBadged: Story = {
  beforeEach: () => {
    closeShopForStory(shops[1]!.id);
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const shop = shops[1]!; // Melati Store — orders 102, 105, 108
    const onThatShop = OWN.filter((o) => o.shopId === shop.id);
    const elsewhere = OWN.find((o) => o.shopId !== shop.id)!;

    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("shop-select"));
    const option = await controls.findByTestId(`shop-select-option-${shop.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await expect(within(option).getByTestId(`shop-select-closed-${shop.id}`)).toHaveTextContent("Closed");
    // LAST — after every open shop.
    const listed = within(option.closest('[role="listbox"]') as HTMLElement)
      .getAllByRole("option")
      .map((o) => o.getAttribute("data-testid"));
    await expect(listed.length).toBeGreaterThan(1);
    await expect(listed[listed.length - 1]).toBe(`shop-select-option-${shop.id}`);

    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${elsewhere.id}`)).toBeNull());
    for (const o of onThatShop) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }
    await expect(controls.getByTestId("shop-select")).toHaveValue(shop.name);
    await expect(controls.getByTestId("shop-select-value-closed")).toBeVisible();
  },
};

// a-who-filter-lists-the-people-on-its-rows: the creator filter offers who typed THIS team's orders in — Eko, Budi,
// and Citra, suspended and kept with a badge (a-filter-keeps-former-and-suspended-people) — and never Ani, who typed
// only another team's. Picking one narrows the table to theirs, and each row names who typed it in.
export const TheCreatorFilterOffersWhoTypedTheOrdersIn: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const eko = users[4]!;
    const citra = users[2]!;
    const ani = users[0]!;
    const ekos = OWN.filter((o) => o.createdByUserId === eko.id);
    const notEkos = OWN.find((o) => o.createdByUserId !== eko.id)!;

    const row = await canvas.findByTestId(`order-row-${ekos[0]!.id}`);
    await waitFor(() => expect(within(row).getByTestId("order-placed-by")).toHaveTextContent(eko.name));

    const controls = await filterControls(canvasElement);
    await userEvent.click(within(controls.getByTestId("orders-creator-filter")).getByRole("combobox"));

    const option = await screen.findByTestId(`person-filter-option-${eko.id}`);
    await waitFor(() => expect(option).toBeVisible());
    await expect(screen.getByTestId(`person-filter-suspended-${citra.id}`)).toBeInTheDocument();
    await expect(screen.queryByTestId(`person-filter-option-${ani.id}`)).toBeNull();

    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${notEkos.id}`)).toBeNull());
    for (const o of ekos) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }
  },
};

// Search covers the customer's name and their phone — the two things a CS person has in front of
// them when the buyer rings. Nothing else on screen is narrowed by it except the counts, which is
// the next rule.
export const SearchingByCustomerNarrowsTheTable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const wanted = OWN[0]!;
    const other = OWN[1]!;

    // The list first: both rows on screen, so the narrowing below is the search's and not a list still loading.
    await canvas.findByTestId(`order-row-${other.id}`);
    // In one input event (`fillIn`, #482) — one event drops no character either. Typed key by key at a person's speed,
    // every key drew the list again and held this story near its 15 s on a busy run.
    await fillIn(canvas.getByTestId("orders-search"), wanted.customerName);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${other.id}`)).toBeNull());
    await expect(canvas.getByTestId(`order-row-${wanted.id}`)).toBeInTheDocument();
  },
};

// ⚠ THE FILTER BAR NARROWS THE WHOLE SCREEN — THE STAT INCLUDED. A header computed without the
// filters would sit above a table describing a smaller set: "To confirm 2" over one visible row,
// with nothing on screen explaining the gap.
export const TheSummaryFollowsTheFilterBar: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 }));

    // `pending` is the owner's name for what the contract still calls PLACED.
    const placed = OWN.filter((o) => o.status === OrderStatus.PENDING);
    await waitFor(() =>
      expect(canvas.getByTestId("order-summary-row-pending")).toHaveTextContent(
        `${placed.length} tx`,
      ),
    );

    await fillIn(canvas.getByTestId("orders-search"), placed[0]!.customerName);

    // One buyer searched for, so one order left to confirm.
    await waitFor(
      () => expect(canvas.getByTestId("order-summary-row-pending")).toHaveTextContent("1 tx"),
      { timeout: 3000 },
    );
  },
};

// THE STATISTICS ARE SHUT, AND UNREAD, UNTIL ASKED (the-statistics-are-shut-and-read-when-opened). Entering the page asks
// for the list and not for the census; opening the strip asks, and it then follows the filters; shut, nothing is drawn.
// And the tabs carry no counts (the-status-tabs-carry-no-counts) — how many sit in each status is the strip's to say.
export const TheStatisticsAreShutAndUnreadUntilOpened: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("order-summary")).toBeNull();
    await expect(canvas.queryByTestId(/^orders-tab-count-/)).toBeNull();
    await expect(orderStatScenario.calls).toBe(0);

    const toggle = canvas.getByTestId("order-summary-toggle");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(toggle);

    await waitFor(() => expect(canvas.getByTestId("order-summary")).toBeInTheDocument());
    await expect(orderStatScenario.calls).toBe(1);
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.queryByTestId("order-summary")).toBeNull());
  },
};

// THE STATISTIK BUTTON ENDS THE TAB ROW (owner: *"samakan"*, a-statistics-button-ends-the-tab-row) — level with the tabs,
// at the row's right end, while the thirteen tabs scroll in the width left to them. No row of its own.
export const TheStatisticsButtonEndsTheTabRow: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 });
    const row = canvas.getByRole("tablist").getBoundingClientRect();
    const button = toggle.getBoundingClientRect();

    await expect(button.top).toBeGreaterThanOrEqual(row.top - 1);
    await expect(button.bottom).toBeLessThanOrEqual(row.bottom + 1);
    await expect(button.left).toBeGreaterThanOrEqual(row.right);
  },
};

// …on a phone it is an icon beside Filter.
export const OnAPhoneTheStatisticsButtonSitsBesideFilter: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = await canvas.findByTestId("order-summary-toggle", {}, { timeout: 4000 });

    await expect(canvas.getByTestId("orders-filters")).toContainElement(toggle);
    await expect(toggle).toHaveAccessibleName("Statistics");
    await userEvent.click(toggle);
    await waitFor(() => expect(canvas.getByTestId("order-summary")).toBeInTheDocument());
  },
};

// …and the TAB narrows the table only.
export const ATabNarrowsTheTable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await userEvent.click(await canvas.findByTestId("orders-tab-shipping", {}, { timeout: 4000 }));

    const handedOver = OWN.find((o) => o.status === OrderStatus.SHIPPING)!;
    const placed = OWN.find((o) => o.status === OrderStatus.PENDING)!;
    // Read once the tab's own list has drawn: the handed-over order was in the table before the click too.
    await waitFor(() => {
      expect(canvas.queryByTestId(`order-row-${placed.id}`)).toBeNull();
      expect(canvas.getByTestId(`order-row-${handedOver.id}`)).toBeInTheDocument();
    });
  },
};

// EVERY TAB NARROWS TO ITS ONE STATUS (one-tab-per-status). This replaced a test pinned to a gap on
// purpose: "Diproses" used to sum three old statuses and could not narrow, so a step filter did it — the
// enum now has one `PROCESSED`, the test failed as it promised to, and the step filter went.
export const EveryTabNarrowsToItsStatus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const processed = OWN.find((o) => o.status === OrderStatus.PROCESSED)!;
    const placed = OWN.find((o) => o.status === OrderStatus.PENDING)!;

    await userEvent.click(canvas.getByTestId("orders-tab-processed"));

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${placed.id}`)).toBeNull());
    await expect(canvas.getByTestId(`order-row-${processed.id}`)).toBeInTheDocument();
  },
};

// The date window is what an old order is hidden by. The quick ranges are RELATIVE and live, so this
// asserts against the clock the story runs on rather than a date typed into a fixture.
export const TheDateWindowHidesTheOldOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const old = OWN.find((o) => o.id === 108n)!; // 120 days back — outside every quick range
    const recent = OWN[0]!;

    await waitFor(() => expect(canvas.getByTestId(`order-row-${old.id}`)).toBeInTheDocument());

    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("orders-date"));
    const last30 = await screen.findByTestId("orders-date-quick-1m");
    await waitFor(() => expect(last30).toBeVisible());
    await userEvent.click(last30);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${old.id}`)).toBeNull());
    await expect(canvas.getByTestId(`order-row-${recent.id}`)).toBeInTheDocument();
  },
};

// THE WINDOW CAN MEAN SEVEN DATES, AND READS EACH (the-order-list-filters-by-seven-dates). Picked inside the panel
// (a-date-type-is-picked-inside-the-range-panel), a status date keeps the panel open, is named on the trigger, kept in
// the URL and given its date column — and narrows by the FIRST time each order entered that status: a pending order
// cancelled before it was ever processed goes, a packed one that was processed last week stays, dated on the day it was processed.
const AtOrdersWithUrl = routedPage(
  [{ path: "/orders", element: <><OrdersPage /><LocationProbe /></> }],
  "/orders",
);

export const AStatusDateNarrowsByItsFirstEntry: Story = {
  render: () => <AtOrdersWithUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const old = OWN.find((o) => o.id === 108n)!; // shipping, placed 120 days back
    const neverProcessed = OWN.find((o) => o.id === 107n)!; // cancelled from pending 7 days back — never processed
    const packedSince = OWN.find((o) => o.id === 105n)!; // packed, placed 5 days back — so processed then too

    await waitFor(() => expect(canvas.getByTestId(`order-row-${old.id}`)).toBeInTheDocument(), { timeout: 4000 });

    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("orders-date"));
    const lastMonth = await screen.findByTestId("orders-date-quick-1m");
    await waitFor(() => expect(lastMonth).toBeVisible());
    await userEvent.click(lastMonth);
    await waitFor(() => expect(canvas.queryByTestId(`order-row-${old.id}`)).toBeNull(), { timeout: 4000 });
    await waitFor(() => expect(canvas.getByTestId(`order-row-${neverProcessed.id}`)).toBeInTheDocument());

    await userEvent.click(controls.getByTestId("orders-date"));
    const processed = await screen.findByTestId("orders-date-field-processed");
    await waitFor(() => expect(processed).toBeVisible());
    // Every date is real now: no ⚠ on any of the seven.
    await expect(within(processed).queryByTestId(/^not-implemented-/)).toBeNull();
    await userEvent.click(processed);

    await expect(screen.getByTestId("orders-date-quick-1m")).toBeVisible();
    await waitFor(() => expect(controls.getByTestId("orders-date")).toHaveTextContent("Processed · Last 1 month"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("date=processed"));

    // Never processed: gone. Processed 120 days back: still gone. Processed last week and packed since: here.
    await waitFor(() => expect(canvas.queryByTestId(`order-row-${neverProcessed.id}`)).toBeNull(), { timeout: 4000 });
    await expect(canvas.queryByTestId(`order-row-${old.id}`)).toBeNull();

    const row = await canvas.findByTestId(`order-row-${packedSince.id}`);
    await waitFor(() => expect(canvas.getByRole("columnheader", { name: /processed on/i })).toBeInTheDocument());
    // Dated on the day it was processed, though it is no longer in that status.
    await expect(within(row).getByTestId("order-placed-stage")).toHaveTextContent(/\d/);
  },
};

// Clear appears only when something is actually narrowing the list — and it says so the moment
// somebody types, not after the debounce, because it reads the live control rather than the filter
// the query was built from.
export const ClearAppearsOnlyWhileFilteringAndRestoresEverything: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.queryByTestId("orders-filters-clear")).toBeNull();

    await fillIn(await canvas.findByTestId("orders-search", {}, { timeout: 4000 }), "Ani");

    // On a phone Clear is in the sheet's footer, beside Done.
    const controls = await filterControls(canvasElement);
    await waitFor(() => expect(controls.getByTestId("orders-filters-clear")).toBeInTheDocument());

    await userEvent.click(controls.getByTestId("orders-filters-clear"));

    await waitFor(() => expect(controls.queryByTestId("orders-filters-clear")).toBeNull());
    // The narrowed rows stay on screen while the whole list is read again (keepPreviousData), so the rows are WAITED
    // for — under a loaded runner that read is slower than the click.
    await waitFor(
      () => {
        for (const o of OWN) expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
  },
};

// A search that matches nothing says WHICH emptiness this is. "No orders yet" is a statement about
// the team; this one is a statement about what was asked for, and saying the first while a filter is
// narrowing the list would tell somebody their orders are gone when they are one Clear away.
export const AnEmptySearchSaysNothingMatchedRatherThanNoOrders: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The words in one input event (`fillIn`, #482): 14 keys, each drawing the list again, held this story at its 15 s.
    await fillIn(canvas.getByTestId("orders-search"), "Pak Zulkarnain");

    // The search's answer, waited for with a check that costs nothing while it fails (#482). A `findBy…` builds a dump of
    // the whole page each time it misses — on every change the list makes and every 50 ms — and on a busy run that dump
    // held back the very read and redraw it waited for: red after its 5 s in 3 runs of 3, where this wait ends the story
    // in 5.6 s. Typed key by key, a prefix's read ("Pak Z…") had usually drawn the empty list before the last key, so the
    // find never missed.
    await waitFor(() => expect(canvas.queryByTestId("orders-empty")).not.toBeNull());
    await expect(canvas.getByTestId("orders-empty")).toHaveTextContent(/match these filters/i);
  },
};

// THE WHOLE ROW OPENS THE ORDER, as every other list in the app does. The click target used to be
// the `#id` text alone — a few characters wide — so a row that looked clickable everywhere else did
// nothing when you clicked the shop or the total.
//
// ⚠ IT CLICKS THE DATE, WHICH IS THE POINT: a cell with nothing interactive in it, far from the two
// copy buttons and the kebab. Those three stop the click on purpose (copying a number must not also
// navigate), and a story that clicked one of them would pass while the rest of the row was dead.
export const ClickingAnywhereOnARowOpensTheOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await canvas.findByTestId(`order-row-${OWN[0]!.id}`);
    await userEvent.click(within(row).getByTestId("order-placed-at"));

    await waitFor(() => expect(screen.getByTestId("at-order-detail")).toBeInTheDocument());
  },
};

// …and the two COPY buttons do NOT open it. Carrying a tracking number to a courier's site is the
// commonest thing anybody does on this screen, and doing it must not also leave the page — the copy
// would succeed and nobody would see it happen.
export const CopyingAReferenceDoesNotOpenTheOrder: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const row = await canvas.findByTestId(`order-row-${OWN[0]!.id}`);
    await userEvent.click(within(row).getByTestId("order-receipt"));

    await expect(screen.queryByTestId("at-order-detail")).toBeNull();
  },
};

// THE FILTERS AND THE STAGE TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the
// search are its own; a tab click is written back with the search kept. `?status=` is also how the Drafts tab returns.
const AtFilteredUrl = routedPage(
  [{ path: "/orders", element: <><OrdersPage /><LocationProbe /></> }],
  "/orders?status=shipped&q=Ani",
);

export const FiltersLiveInTheUrl: Story = {
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("orders-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("Ani");
    await expect(canvas.getByTestId("orders-tab-shipped")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(canvas.getByTestId("orders-tab-pending"));
    await waitFor(() => expect(location).toHaveTextContent("status=pending"));
    await expect(location).toHaveTextContent("q=Ani");
  },
};

// NO DRAFTS TAB — the drafts are a list of their own, reached from the menu (the-drafts-are-a-list-of-their-own). The
// strip is the stages, and only the stages.
export const NoDraftsTab: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId("orders-tab-all")).toBeInTheDocument());
    await expect(canvas.queryByTestId("orders-tab-drafts")).toBeNull();
  },
};

/**
 * ⚠ ON A PHONE THE FILTERS ARE A SHEET (owner: *"bentuk filter di order list cukup berantakan pada
 * tampilan mobile"*). The search stays in the row; the pickers are behind the Filter button, which counts
 * what is narrowing the list. Six ragged rows of controls were ~280px of the screen before the tabs.
 */
export const OnAPhoneTheFiltersAreASheet: Story = {
  globals: { viewport: { value: "mobile2" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await expect(canvas.getByTestId("orders-search")).toBeVisible();
    await expect(canvas.queryByTestId("shop-select")).toBeNull();
    await expect(canvas.queryByTestId("orders-filters-count")).toBeNull();

    await fillIn(canvas.getByTestId("orders-search"), "Ani");
    await waitFor(() => expect(canvas.getByTestId("orders-filters-count")).toHaveTextContent("1"));

    const controls = await filterControls(canvasElement);
    await expect(controls.getByTestId("shop-select")).toBeVisible();
    await expect(controls.getByTestId("orders-date")).toBeVisible();

    await userEvent.click(controls.getByTestId("orders-filters-done"));
    await waitFor(() => expect(screen.queryByTestId("orders-filters-sheet")).toBeNull());
  },
};

// THE LIST AS A FILE (one-export-is-the-list-as-a-file): Export sends the list's own tab in the seller's columns, and
// says when the file is on its way.
export const ExportSendsTheListAsAFile: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument());
    await userEvent.click(canvas.getByTestId("orders-export"));

    await toastSays("Export ready — the file is downloading");

    const asked = orderExportScenario.last!;
    await expect(asked.view).toBe(OrderExportView.SELLER);
    await expect(asked.orderIds).toHaveLength(0);
    await expect(asked.rows).toBe(OWN.length);
  },
};

// THE WAREHOUSE FILTER NARROWS THE TABLE — "only the ones leaving Gudang Cabang". It reaches the server
// (`OrderListFilter.warehouse_id`), so the rows that ship from Gudang Pusat leave and the two that ship from Cabang stay.
export const TheWarehouseFilterNarrowsTheTable: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const cabang = teams.find((team) => team.teamCode === "WH-02")!;
    const fromCabang = OWN.filter((o) => o.warehouseId === cabang.id);
    const fromPusat = OWN.find((o) => o.warehouseId !== cabang.id)!;

    await waitFor(() => expect(canvas.getByTestId(`order-row-${fromPusat.id}`)).toBeInTheDocument());

    // TeamSelect portals, so its option is on the screen whether the picker is inline or in the phone's sheet.
    const controls = await filterControls(canvasElement);
    const input = within(controls.getByTestId("orders-warehouse-filter")).getByRole("combobox");
    // The code in one go, then the list narrowed to Gudang Cabang (searchTeamCode: typed key by key, the box can drop a
    // key on a loaded PC and match nothing).
    await searchTeamCode(input, "WH-02");
    const option = screen.getByTestId("team-select-option-WH-02");
    await waitFor(() => expect(option).toBeVisible());
    await userEvent.click(option);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${fromPusat.id}`)).toBeNull());
    for (const o of fromCabang) {
      await expect(canvas.getByTestId(`order-row-${o.id}`)).toBeInTheDocument();
    }
  },
};

// THE TRACKING NUMBER IS THE ORDER'S OWN — `receipt_code`, the number typed at create, copyable from the row.
export const TheRowShowsTheOrdersOwnTrackingNumber: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const order = OWN[0]!;

    const row = await canvas.findByTestId(`order-row-${order.id}`);
    await expect(within(row).getByTestId("order-receipt")).toHaveTextContent(order.receiptCode);
  },
};

// THE DATE FILTER SWITCHES WHICH DATE IT READS (the-date-filter-switches-created-or-platform), picked as a pill inside the
// range panel (a-date-type-is-picked-inside-the-range-panel). On *Dibuat*, the default, the last month holds #107, typed in
// 8 days ago; on *Tanggal order* it leaves, because #107 carries no marketplace date to fall inside the window. An order
// with one stays either way.
export const TheDateSwitchReadsTheMarketplaceDate: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const noPlatformDate = OWN.find((o) => o.id === 107n)!;
    const recent = OWN[0]!;

    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("orders-date"));
    const lastMonth = await screen.findByTestId("orders-date-quick-1m");
    await waitFor(() => expect(lastMonth).toBeVisible());
    await userEvent.click(lastMonth);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${noPlatformDate.id}`)).toBeInTheDocument());

    // Picking a range closes the panel; the pill is inside it.
    await userEvent.click(controls.getByTestId("orders-date"));
    const platform = await screen.findByTestId("orders-date-field-mp");
    await waitFor(() => expect(platform).toBeVisible());
    await userEvent.click(platform);

    await waitFor(() => expect(canvas.queryByTestId(`order-row-${noPlatformDate.id}`)).toBeNull());
    await expect(canvas.getByTestId(`order-row-${recent.id}`)).toBeInTheDocument();
  },
};

// the-admin-team-monitors-read-only — the admin team READING Toko Melati's orders: every row, and none of the three
// header actions — New Order (the form entry), Import, and Export, which stores a file. The rows still open.
export const MonitoringOffersNoWrite: Story = {
  beforeEach: asAdminTeam(),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await waitFor(() => expect(canvas.getByTestId(`order-row-${OWN[0]!.id}`)).toBeInTheDocument(), { timeout: 4000 });
    await expect(canvas.queryByTestId("open-create-order")).toBeNull();
    await expect(canvas.queryByTestId("orders-import")).toBeNull();
    await expect(canvas.queryByTestId("orders-export")).toBeNull();
    await expect(canvas.queryByTestId("orders-actions")).toBeNull();
  },
};

// THE PAGE'S PEOPLE ARE NAMED ONCE (#133, the-speed-audits-old-findings-are-fixed-smallest-first) — whoever typed each row
// in and the "created by" filter's people come from ONE UserByIDs of both id sets; a read each was UserByIDs twice a load.
export const ThePeopleAreNamedOnce: Story = {
  name: "People named once",
  beforeEach: () => {
    const spy = spyOn(userClient, "userByIDs");

    return () => spy.mockRestore();
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const eko = users[4]!;
    const ekos = OWN.find((o) => o.createdByUserId === eko.id)!;

    const row = await canvas.findByTestId(`order-row-${ekos.id}`, {}, { timeout: 4000 });
    await waitFor(() => expect(within(row).getByTestId("order-placed-by")).toHaveTextContent(eko.name));

    const controls = await filterControls(canvasElement);
    await userEvent.click(within(controls.getByTestId("orders-creator-filter")).getByRole("combobox"));
    await waitFor(() => expect(screen.getByTestId(`person-filter-option-${eko.id}`)).toBeVisible(), { timeout: 5000 });
    await expect(screen.getByTestId(`person-filter-option-${eko.id}`)).toHaveTextContent(eko.name);

    const calls = (userClient.userByIDs as unknown as { mock: { calls: [{ filter?: { ids?: bigint[] } }][] } }).mock.calls;
    await expect(calls).toHaveLength(1);
    // Both sets in the one read: everyone who typed this team's orders in, the rows' typists among them.
    const typists = [...new Set(OWN.map((o) => o.createdByUserId).filter((id) => id > 0n))].map(String).sort();
    await expect((calls[0]![0].filter?.ids ?? []).map(String).sort()).toEqual(typists);
  },
};

// A TYPED WORD IS ONE READ, AND ITS KEYS DRAW THE SEARCH BOX ALONE (#501,
// the-list-searches-settle-in-their-box-warehouse-first): the box holds the word while it is typed (SettledSearch) and
// hands the list the word once typing pauses — no key draws the strip, so none draws the page or a row, and no prefix
// of the word is ever asked.
export const ATypedWordIsOneRead: Story = {
  name: "A typed word is one read",
  play: async ({ canvasElement }) => {
    await aWordIsOneRead(canvasElement, {
      search: "orders-search",
      strip: "orders-filters",
      word: "proc",
      reads: [[orderClient, "orderList"]],
    });
  },
};
