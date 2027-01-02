import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { shops, teams, users } from "../../../../.storybook/fixtures";
import { LocationProbe, routedPage } from "../../../../.storybook/pageStory";
import { closeShopForStory } from "../../../../.storybook/shopStub";
import { orderClient } from "../../../api/clients";
import { layerHears } from "../../../components/chrome/layerStory";
import { aWordIsOneRead } from "../../../components/chrome/settledSearchStory";
import { fillIn } from "../../../components/inputs/fillInStory";
import { searchTeamCode } from "../../../components/teams/teamSearchStory";
import { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import { userEvent } from "../../../lib/userEventStory";
import { OrdersPage } from "../index";
import { ORDERS_META, OWN, applyFilterPanel, filterControls, openFilterPanel, ownIds, rowIds } from "./kit";

// THE FILTER STRIP — the search, the warehouse, the shop, who typed it in, the dates, and the rest behind Filter
// (the-order-strip-is-search-warehouse-shop-and-person). Every one reaches the server: the list is paginated, so a
// client-side filter would narrow the loaded page alone.
const meta = {
  title: "Pages/Selling/Orders/List/Filters",
  ...ORDERS_META,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

// WHAT EVERY VISIT USES STANDS IN THE STRIP — the search first, then the warehouse, the shop, who typed it in, the dates; the
// Filter button and Reset end it.
export const TheStripsOrder: Story = {
  name: "What stands in the strip",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    await canvas.findByTestId("orders-warehouse-filter", {}, { timeout: 4000 });
    const strip = ["orders-search", "orders-warehouse-filter", "orders-shop-filter", "orders-creator-filter", "orders-date", "orders-filters-open", "orders-filters-clear"];
    for (const [at, id] of strip.entries()) {
      if (at === 0) continue;
      const before = canvas.getByTestId(strip[at - 1]!);
      await expect(before.compareDocumentPosition(canvas.getByTestId(id)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }
    await expect(within(canvas.getByTestId("orders-creator-filter")).getByRole("combobox")).toHaveAttribute("placeholder", "Created by");
    // The marketplace, the tags and the settlement are behind Filter.
    await expect(canvas.queryByTestId("orders-marketplace-filter")).toBeNull();
    await expect(canvas.queryByTestId("orders-tag-filter")).toBeNull();
  },
};

// THE PANEL IS A DRAFT — a marketplace picked in it changes nothing until Apply; then the list narrows, the button counts it
// and a chip under the strip names it, whose × takes it off.
export const ThePanelIsADraft: Story = {
  name: "Filter panel · a draft until Apply",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const onShopee = ownIds((o) => shops.find((shop) => shop.id === o.shopId)!.marketplace === Marketplace.SHOPEE);

    await canvas.findByTestId(`order-row-${OWN[0]!.id}`, {}, { timeout: 4000 });
    const panel = await openFilterPanel(canvasElement);
    await layerHears(screen.getByTestId("orders-filters-sheet"));
    await userEvent.click(panel.getByTestId(`orders-marketplace-chip-${Marketplace.SHOPEE}`));
    await expect(rowIds(canvasElement)).toEqual(ownIds());
    await expect(canvas.queryByTestId("orders-filters-count")).toBeNull();

    await applyFilterPanel();
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(onShopee));
    await expect(canvas.getByTestId("orders-filters-count")).toHaveTextContent("1");
    await expect(canvas.getByTestId("orders-filters-applied-marketplace")).toHaveTextContent("Marketplace: Shopee");

    await userEvent.click(canvas.getByTestId("orders-filters-applied-marketplace-remove"));
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(ownIds()));
    await expect(canvas.queryByTestId("orders-filters-applied")).toBeNull();
  },
};

// Search covers the customer's name and their phone — the two things a CS person has in front of
// them when the buyer rings. Nothing else on screen is narrowed by it except the counts, which is
// the next rule.
export const SearchingByCustomerNarrowsTheTable: Story = {
  name: "Search by customer",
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

// A search that matches nothing says WHICH emptiness this is. "No orders yet" is a statement about
// the team; this one is a statement about what was asked for, and saying the first while a filter is
// narrowing the list would tell somebody their orders are gone when they are one Clear away.
export const AnEmptySearchSaysNothingMatchedRatherThanNoOrders: Story = {
  name: "Nothing matches",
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

// THE WAREHOUSE FILTER NARROWS THE TABLE — "only the ones leaving Gudang Cabang". It reaches the server
// (`OrderListFilter.warehouse_id`), so the rows that ship from Gudang Pusat leave and the two that ship from Cabang stay.
export const TheWarehouseFilterNarrowsTheTable: Story = {
  name: "Warehouse",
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

// ⚠ THE SHOP FILTER IS THE VISIBLE DIFFERENCE BETWEEN THE TWO VERSIONS. A shop belongs to a SELLING
// team, so it is offered here — and picking one narrows the table server-side, because the list is
// paginated and a client-side filter would narrow the loaded page while the pager kept counting the
// whole set.
export const TheShopFilterIsOfferedAndNarrowsTheTable: Story = {
  name: "Shop",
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
  name: "Shop · a closed one last",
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
  name: "Created by",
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

// The date window is what an old order is hidden by. The quick ranges are RELATIVE and live, so this
// asserts against the clock the story runs on rather than a date typed into a fixture.
export const TheDateWindowHidesTheOldOrder: Story = {
  name: "Dates",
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

// THE DATE FILTER SWITCHES WHICH DATE IT READS (the-date-filter-switches-created-or-platform), picked as a pill inside the
// range panel (a-date-type-is-picked-inside-the-range-panel). On *Dibuat*, the default, the last month holds #107, typed in
// 8 days ago; on *Tanggal order* it leaves, because #107 carries no marketplace date to fall inside the window. An order
// with one stays either way.
export const TheDateSwitchReadsTheMarketplaceDate: Story = {
  name: "Dates · the marketplace's",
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

// THE WINDOW CAN MEAN SEVEN DATES, AND READS EACH (the-order-list-filters-by-seven-dates). Picked inside the panel
// (a-date-type-is-picked-inside-the-range-panel), a status date keeps the panel open, is named on the trigger, kept in
// the URL and given its date column — and narrows by the FIRST time each order entered that status: a pending order
// cancelled before it was ever processed goes, a packed one that was processed last week stays, dated on the day it was processed.
const AtOrdersWithUrl = routedPage(
  [{ path: "/orders", element: <><OrdersPage /><LocationProbe /></> }],
  "/orders",
);

export const AStatusDateNarrowsByItsFirstEntry: Story = {
  name: "Dates · a status's first entry",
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
    await waitFor(() => expect(controls.getByTestId("orders-date")).toHaveTextContent("Picking · Last 1 month"));
    await waitFor(() => expect(canvas.getByTestId("location-search")).toHaveTextContent("date=processed"));

    // Never processed: gone. Processed 120 days back: still gone. Processed last week and packed since: here.
    await waitFor(() => expect(canvas.queryByTestId(`order-row-${neverProcessed.id}`)).toBeNull(), { timeout: 4000 });
    await expect(canvas.queryByTestId(`order-row-${old.id}`)).toBeNull();

    const row = await canvas.findByTestId(`order-row-${packedSince.id}`);
    await waitFor(() => expect(canvas.getByRole("columnheader", { name: /picking on/i })).toBeInTheDocument());
    // Dated on the day it was processed, though it is no longer in that status.
    await expect(within(row).getByTestId("order-placed-stage")).toHaveTextContent(/\d/);
  },
};

// RESET STANDS IN THE STRIP FROM THE START, disabled while nothing narrows the list — so the first filter never moves the
// strip — and takes every filter off at once.
export const ResetWaitsUntilSomethingNarrowsAndRestoresEverything: Story = {
  name: "Reset",
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    const reset = await canvas.findByTestId("orders-filters-clear", {}, { timeout: 4000 });
    await expect(reset).toHaveTextContent("Reset");
    await expect(reset).toBeDisabled();

    await fillIn(canvas.getByTestId("orders-search"), "Ani");
    await waitFor(() => expect(reset).toBeEnabled());
    await userEvent.click(reset);

    await waitFor(() => expect(reset).toBeDisabled());
    await expect(canvas.getByTestId("orders-search")).toHaveValue("");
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

// THE FILTERS AND THE STAGE TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — opened at a URL, the tab and the
// search are its own; a tab click is written back with the search kept. `?status=` is also how the Drafts tab returns.
const AtFilteredUrl = routedPage(
  [{ path: "/orders", element: <><OrdersPage /><LocationProbe /></> }],
  "/orders?status=shipped&q=Ani",
);

export const FiltersLiveInTheUrl: Story = {
  name: "In the URL",
  render: () => <AtFilteredUrl />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = await canvas.findByTestId("orders-search", {}, { timeout: 4000 });
    const location = canvas.getByTestId("location-search");

    await expect(search).toHaveValue("Ani");
    await expect(canvas.getByTestId("orders-tab-shipped")).toHaveAttribute("aria-selected", "true");

    // A sub tab is written as its own status, under the tab it belongs to.
    await userEvent.click(canvas.getByTestId("orders-tab-warehouse"));
    await waitFor(() => expect(location).toHaveTextContent("status=warehouse"));
    await userEvent.click(canvas.getByTestId("orders-tab-pending"));
    await waitFor(() => expect(location).toHaveTextContent("status=pending"));
    await expect(location).toHaveTextContent("q=Ani");
  },
};

/**
 * ⚠ ON A PHONE THE FILTERS ARE A SHEET (owner: *"bentuk filter di order list cukup berantakan pada
 * tampilan mobile"*). The search stays in the row; the pickers are behind the Filter button, which counts
 * what is narrowing the list. Each one applies as it changes, the settlement's checkbox in a field's box like the rest, and
 * is named by a chip under the search.
 */
export const OnAPhoneTheFiltersAreASheet: Story = {
  name: "Phone · a sheet",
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
    const settlement = controls.getByTestId("orders-settlement-missing");
    await expect(settlement.offsetHeight).toBe(controls.getByTestId("orders-date").offsetHeight);

    await userEvent.click(within(settlement).getByText("Settlement not opened"));
    await waitFor(() => expect(canvas.getByTestId("orders-filters-count")).toHaveTextContent("2"));

    await userEvent.click(controls.getByTestId("orders-filters-done"));
    await waitFor(() => expect(screen.queryByTestId("orders-filters-sheet")).toBeNull());
    await expect(canvas.getByTestId("orders-filters-applied-settlement")).toHaveTextContent("Settlement account: Not opened");
  },
};
