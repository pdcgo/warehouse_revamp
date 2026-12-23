import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, screen, waitFor, within } from "storybook/test";

import { ALL_DATES } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import {
  DEFAULT_SETTLEMENT_SORT,
  type SettlementSort,
  type SettlementSortKey,
} from "../../features/settlement/queries";
import { PHONE_VIEWPORTS, tabsDoNotOverlap } from "../../features/warehouseTransfer/storyPhone";
import i18n from "../../i18n/config";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { formatRupiah, formatSignedRupiah } from "../../lib/money";
import { userEvent } from "../../lib/userEventStory";
import { OrderSettlementPage, settlementTotalsOf, type OrderSettlementPageProps } from "./index";
import { SETTLEMENT_PAGE_SIZE_OPTIONS } from "./SettlementListRoute";
import { allOrders, awaiting, noEstimate, shortNoBreakdown, withDeductions, worked } from "./fixtures";
import { hiddenCost, loss, netReceived, type OrderSettlement } from "./model";
import { SETTLEMENT_TABS, inSettlementTab, type SettlementTab } from "./settlementTab";

// THE SETTLEMENT LIST — orders ranked by how much of what the buyer paid never reached us.
//
// Rows come in as a prop — `SettlementListRoute` passes them from the query — so every story here
// pins the design without a server. Each one renders as the route mounts it: the filter bar
// (`the-settlement-list-filters-what-the-contract-can`) and the pager, which the page always has
// (`the-settlement-list-always-shows-its-pager`).
//
// The screen exists to answer one question — *which orders went furthest wrong* — and to NOT answer
// two it would be natural to expect of it:
//
//   - it is not a worklist. `a-residual-balance-is-normal` means almost every order ends non-zero, so
//     a queue of "unsettled" orders would contain all of them.
//   - it is not a debt list. `hidden-cost-is-left-in-the-balance` means the gap is already gone and
//     nobody is collecting it. The column is **Lost**, never "outstanding".
// The selling team the fixtures' shops belong to in the stub (Melati Official 21, Melati Store 22).
const TEAM_ID = 12n;

// When an account last MOVED — its latest entry's posted day, which is what the server's
// `updated_at` window reads.
function lastMoved(order: OrderSettlementPageProps["orders"][number]): string {
  return order.entries.reduce((latest, e) => (e.postedOn > latest ? e.postedOn : latest), "");
}

const MEASURE: Record<SettlementSortKey, (o: OrderSettlement) => number> = {
  orderId: (o) => Number(o.orderId),
  sold: (o) => o.initialTotal,
  // What reached us — the server's `last_balance + initial_total + deduction_total` (settlement_list.go).
  received: (o) => netReceived(o),
  loss: (o) => -o.lastBalance,
};

const cmp = (a: bigint | number, b: bigint | number) => (a < b ? -1 : a > b ? 1 : 0);

// The server's ORDER BY: an unrecorded sale last under a money measure whichever way, the measure in
// the chosen direction, the order id breaking ties in the same direction.
function sortLikeTheServer(rows: OrderSettlement[], sort: SettlementSort): OrderSettlement[] {
  const dir = sort.dir === "desc" ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (sort.by !== "orderId") {
      const unA = a.initialTotal === 0;
      const unB = b.initialTotal === 0;
      if (unA !== unB) return unA ? 1 : -1;
    }
    return cmp(MEASURE[sort.by](a), MEASURE[sort.by](b)) * dir || cmp(a.orderId, b.orderId) * dir;
  });
}

/**
 * The list as the route mounts it — filters, sort, tab and pager with their own state — and a stand-in for
 * the SERVER: it narrows the rows the way `OrderSettlementList` does (id substring, one shop, the
 * last-moved window — and the tab, by `settlementTabOf`, which the server mirrors in settlement_list.go), sorts them by
 * its ORDER BY, and sums them by its rules, so a story can watch a filter, a tab or a heading actually take effect.
 */
function ListAsRouted(props: OrderSettlementPageProps) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState("");
  const [shopId, setShopId] = useState(0n);
  const [range, setRange] = useState<DateRange>(ALL_DATES);
  const [sort, setSort] = useState<SettlementSort>(DEFAULT_SETTLEMENT_SORT);
  const [tab, setTab] = useState<SettlementTab>("all");

  const { from, to } = jakartaWindowOf(range);
  const q = search.trim();
  const rows = sortLikeTheServer(
    props.orders.filter(
      (o) =>
        inSettlementTab(o, tab) &&
        (q === "" || String(o.orderId).includes(q)) &&
        (shopId === 0n || o.shopId === shopId) &&
        (from === "" || lastMoved(o) >= from) &&
        (to === "" || lastMoved(o) <= to),
    ),
    sort,
  );

  return (
    <OrderSettlementPage
      {...props}
      orders={rows}
      sort={{ ...sort, onChange: setSort }}
      totals={settlementTotalsOf(rows)}
      tabs={{
        value: tab,
        onChange: (next) => {
          setTab(next);
          setPage(1);
        },
      }}
      filters={{
        teamId: TEAM_ID,
        search,
        onSearchChange: setSearch,
        shopId,
        onShopChange: setShopId,
        range,
        onRangeChange: setRange,
      }}
      paging={{
        page,
        pageSize,
        count: rows.length,
        onPageChange: setPage,
        pageSizeOptions: SETTLEMENT_PAGE_SIZE_OPTIONS,
        onPageSizeChange: (size) => {
          setPageSize(size);
          setPage(1);
        },
      }}
    />
  );
}

/**
 * WHERE THE FILTER CONTROLS ARE. On a phone every control but the search sits in a bottom sheet behind
 * the Filter button. The runner's viewport is a desktop one, where they sit in the row — but the
 * workbench can be phone-width, so open the sheet whenever it is there.
 */
async function filterControls(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const open = canvas.queryByTestId("settlement-filters-open");
  if (!open) return canvas;

  await userEvent.click(open);
  const sheet = await screen.findByTestId("settlement-filters-sheet");
  await waitFor(() => expect(sheet).toBeVisible());
  return within(sheet);
}

async function closeFilters() {
  const done = screen.queryByTestId("settlement-filters-done");
  if (done) {
    await userEvent.click(done);
    await waitFor(() => expect(screen.queryByTestId("settlement-filters-sheet")).toBeNull());
  }
}

const meta = {
  title: "Pages/Selling/Settlement/List",
  component: OrderSettlementPage,
  // The 390px phone the list's blocks are drawn at — a story picks it with `globals.viewport`.
  parameters: { viewport: { options: PHONE_VIEWPORTS } },
  render: (args) => <ListAsRouted {...args} />,
} satisfies Meta<typeof OrderSettlementPage>;

export default meta;
type Story = StoryObj<typeof meta>;

/**
 * The order whose payout matched its selling price to the rupiah — Penyesuaian 0, an exact match: in *Semua* only
 * (the-settlement-list-has-adjustment-tabs, its ⚠ reading). Here only, beside the shared fixtures, for the tab stories.
 */
const exactMatch: OrderSettlement = {
  orderId: 7n,
  orderRef: "250102EXACT",
  shopId: 21n,
  shopName: "Melati Official",
  teamName: "Selling A",
  initialTotal: 150_000,
  deductionTotal: 0,
  lastBalance: 0,
  goodsCost: 90_000,
  entries: [
    {
      id: "e1",
      uniqueId: "sys:order:7",
      settlementType: "initial_total",
      change: -150_000,
      balance: -150_000,
      sourceType: "order",
      actorName: "Ani",
      occurredOn: "2026-01-02",
      postedOn: "2026-01-02",
      note: "On Order Created",
    },
    {
      id: "e2",
      uniqueId: "shopee:2026-01-05:payout:7",
      settlementType: "fund",
      change: 150_000,
      balance: 0,
      sourceType: "importer",
      actorName: "Ani",
      occurredOn: "2026-01-05",
      postedOn: "2026-01-05",
      note: "On Order Completed",
    },
  ],
};
const withAnExactMatch = [...allOrders, exactMatch];

const rowIds = (canvasElement: HTMLElement) =>
  within(canvasElement)
    .queryAllByTestId(/^settlement-row-\d+$/)
    .map((row) => row.getAttribute("data-testid")!.replace("settlement-row-", ""));

/**
 * The default view: every order, worst loss first.
 *
 * The ranking IS the design. There is no status column and nothing to tick off, so ordering by loss
 * is the only thing that makes the page actionable.
 */
export const Default: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = canvas.getAllByTestId(/^settlement-row-/);
    await expect(rows).toHaveLength(6);

    // Worst first — the awaiting order (85.000 of the sale still unreceived) leads.
    await expect(rows[0]).toHaveAttribute("data-testid", "settlement-row-2");

    // ⚠ And the no-estimate order sorts LAST despite a large number, because its number is not real.
    await expect(rows[rows.length - 1]).toHaveAttribute("data-testid", "settlement-row-6");

    // ⚠ The ranking comes from the SORT the list opens on — Lost, largest first — shown on its heading.
    await expect(canvas.getByTestId("settlement-sort-loss")).toHaveAttribute("data-sort", "desc");

    // The vocabulary check, on the whole page: nothing here may imply somebody owes us.
    await expect(canvasElement).not.toHaveTextContent(/outstanding|unpaid|overdue/i);

    // ⚠ The pager is there on ONE page (owner: always shown) — six orders fit, and it still reads ‹ [1] ›, both arrows
    // off, with the per-page selector beside it: the shared GrowingPager (every-list-pages-with-the-growing-pager), the
    // old `Pagination` gone.
    await expect(canvas.getByTestId("growing-pager")).toBeInTheDocument();
    await expect(canvas.queryAllByTestId(/^growing-pager-page-\d+$/).map((b) => b.textContent)).toEqual(["1"]);
    await expect(canvas.getByTestId("growing-pager-prev")).toBeDisabled();
    await expect(canvas.getByTestId("growing-pager-next")).toBeDisabled();
    await expect(canvas.getByTestId("growing-pager-size")).toHaveTextContent("20");
    await expect(canvas.queryByTestId("pagination-bar")).toBeNull();

    // The tab row (the-settlement-list-prototype-is-accepted), Semua picked.
    await expect(canvas.getByTestId("settlement-tab-all")).toHaveAttribute("aria-selected", "true");
  },
};

/**
 * THE SUMMARY IS THE ORDER LIST'S CARDS (owner: *"aku ingin statistik designnya seperti di order
 * list"*) — over the WHOLE filtered set, by the server's rules: an unrecorded sale is counted, and left
 * out of every sum. There is no deductions card: it cannot be summed without the payouts.
 */
export const TheSummaryIsTheOrderListsCards: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const strip = canvas.getByTestId("settlement-summary");

    await expect(within(strip).getAllByTestId(/^settlement-stat-[a-z]+$/)).toHaveLength(4);
    await expect(canvas.getByTestId("settlement-stat-orders")).toHaveTextContent("1 with no marketplace selling price");
    await expect(canvas.getByTestId("settlement-stat-sold-value")).toHaveTextContent("851.000");
    // An adjustment of −143.500 over a selling price of 851.000 — signed, so the minus is read first — and the
    // unrecorded order's +62.000 payout does NOT offset it.
    await expect(canvas.getByTestId("settlement-stat-lost-value")).toHaveTextContent("−Rp 143.500");
    await expect(canvas.getByTestId("settlement-stat-lost")).toHaveTextContent("16.86% of the selling price");
    await expect(canvas.getByTestId("settlement-stat-received-value")).toHaveTextContent("707.500");

    // The figure the server cannot sum is not on the strip at all — never summed from this page.
    await expect(canvas.queryByTestId("settlement-stat-hidden")).toBeNull();
    await expect(hiddenCost(noEstimate)).toBe(-62_000);
  },
};

/**
 * A HEADING SORTS (owner): the first click is the largest first, the next flips it — and back, never a
 * third state. The unrecorded sale stays at the bottom both ways: its figures are not real.
 */
export const AHeadingSortsAndFlips: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const sold = canvas.getByTestId("settlement-sort-sold");
    const rows = () => canvas.getAllByTestId(/^settlement-row-/);

    await userEvent.click(sold);
    await waitFor(() => expect(sold).toHaveAttribute("data-sort", "desc"));
    await expect(rows()[0]).toHaveAttribute("data-testid", "settlement-row-4"); // 310.000
    await expect(rows()[5]).toHaveAttribute("data-testid", "settlement-row-6");

    await userEvent.click(sold);
    await waitFor(() => expect(sold).toHaveAttribute("data-sort", "asc"));
    await expect(rows()[0]).toHaveAttribute("data-testid", "settlement-row-2"); // 85.000
    await expect(rows()[5]).toHaveAttribute("data-testid", "settlement-row-6");

    await userEvent.click(sold);
    await waitFor(() => expect(sold).toHaveAttribute("data-sort", "desc"));
    // Shop does not sort — no button on it.
    await expect(canvas.queryByTestId("settlement-sort-shop")).toBeNull();
  },
};

/**
 * ON A PHONE THE SORT IS IN THE SHEET — a list read as blocks has no heading to tap, so the Filter
 * sheet carries one more control, *Sort*, listing every heading's two directions.
 *
 * The workbench picture of the phone (no `play()`): open the Filter button here to review the sheet. The blocks, the tab
 * row and the pager on a phone are pinned by `OnAPhoneEachOrderIsABlock`, at 390px.
 */
export const Mobile: Story = {
  args: { orders: allOrders },
  globals: { viewport: { value: "mobile2" } },
};

/**
 * THE SHOP IS THE DESIGN SYSTEM'S `ShopSelect` (owner), over the team's real shops — not a list built
 * from the rows on this page, which could only ever offer the shops that happen to be on it. Choosing
 * one narrows the table and the card together: they are the same population.
 */
export const FilteredByShop: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const controls = await filterControls(canvasElement);

    await userEvent.click(controls.getByTestId("shop-select"));
    const store = await controls.findByTestId("shop-select-option-22");
    await waitFor(() => expect(store).toBeVisible());
    await userEvent.click(store);
    await closeFilters();

    await waitFor(async () => {
      await expect(canvas.getAllByTestId(/^settlement-row-/)).toHaveLength(3);
    });
    // The summary follows the filter, or it would describe a different set than the table.
    await expect(canvas.getByTestId("settlement-stat-orders-value")).toHaveTextContent("3");
  },
};

/**
 * THE SEARCH IS THE ORDER ID (owner), and says so: settlement keys on our id and never sees the
 * marketplace's reference, so that is the only thing the server can match.
 */
export const SearchByOrderId: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByTestId("settlement-search");

    await expect(search).toHaveAttribute("placeholder", expect.stringMatching(/order id/i));
    await userEvent.type(search, "4", { delay: 40 });

    await waitFor(async () => {
      await expect(canvas.getAllByTestId(/^settlement-row-/)).toHaveLength(1);
    });
    await expect(canvas.getByTestId("settlement-row-4")).toBeInTheDocument();
  },
};

/**
 * THE DATE IS THE ORDER LIST'S PICKER (owner), naming what it filters: when the account last MOVED,
 * not when the order was placed. Every fixture last moved in January 2026, so the last 7 days hold
 * none of them — and Clear brings every row back.
 */
export const TheDateIsWhenTheAccountLastMoved: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    let controls = await filterControls(canvasElement);

    // The trigger names the date it filters (a-date-type-is-picked-inside-the-range-panel).
    await expect(controls.getByTestId("settlement-date-field-label")).toHaveTextContent(/last moved/i);
    await userEvent.click(controls.getByTestId("settlement-date"));
    const week = await screen.findByTestId("settlement-date-quick-7");
    await waitFor(() => expect(week).toBeVisible());
    await userEvent.click(week);
    await closeFilters();

    await waitFor(async () => {
      await expect(canvas.queryAllByTestId(/^settlement-row-/)).toHaveLength(0);
    });

    controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("settlement-filters-clear"));
    await closeFilters();
    await waitFor(async () => {
      await expect(canvas.getAllByTestId(/^settlement-row-/)).toHaveLength(6);
    });
  },
};

/**
 * An order whose marketplace total was never recorded.
 *
 * ⚠ THE OPEN QUESTION AGAIN. Rather than printing a loss measured against zero — which would read as
 * enormous profit — the row says there is nothing to measure against, and spans the money columns so
 * no figure appears at all.
 */
export const RowWithNoEstimate: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByTestId("row-no-estimate")).toHaveTextContent(/no marketplace selling price recorded/i);
  },
};

/**
 * NO SOURCE BADGE AND NO DEDUCTIONS ON THE ROW (owner: *"hilangkan sama sekali"*, *"hilangkan potongan
 * karena memang tidak ada"*) — not even on the corrected-by-hand order. Both read an order's entries,
 * which a list row does not carry, so they could only be right here, never live. Both show in the
 * order's ledger.
 */
export const TheRowCarriesNoEntryFacts: Story = {
  args: { orders: allOrders },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const row = canvas.getByTestId("settlement-row-4");
    await expect(canvas.queryAllByTestId(/^source-badge-/)).toHaveLength(0);
    // Five columns — order, shop, sold for, received, adjustment — and no deductions.
    await expect(row.querySelectorAll("td")).toHaveLength(5);
    await expect(canvasElement).not.toHaveTextContent(/deductions|never itemised/i);
  },
};

/** Clicking a row opens the order — the list is a way in, not a destination. */
export const OpensAnOrder: Story = {
  args: { orders: allOrders },
  render: function Render(args) {
    const [opened, setOpened] = useState<bigint | null>(null);
    return (
      <>
        <ListAsRouted {...args} onOpenOrder={setOpened} />
        {opened !== null && <div data-testid="opened">{String(opened)}</div>}
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByTestId("settlement-row-1"));
    await waitFor(async () => {
      await expect(canvas.getByTestId("opened")).toHaveTextContent("1");
    });
  },
};

/** An empty list is a real state — a team whose orders have not settled yet. */
export const Empty: Story = {
  args: { orders: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryAllByTestId(/^settlement-row-/)).toHaveLength(0);
    // The summary still renders, at zero, rather than vanishing — a missing card reads as a broken page.
    await expect(canvas.getByTestId("settlement-summary")).toBeInTheDocument();
    // …and so does the pager with its per-page selector, for the same reason (owner: always shown) — ‹ [1] ›.
    await expect(canvas.getByTestId("growing-pager")).toBeInTheDocument();
    await expect(canvas.getByTestId("growing-pager-page-1")).toBeInTheDocument();
    await expect(canvas.getByTestId("growing-pager-size")).toBeInTheDocument();
    await expect(loss(worked)).toBe(10_000);
  },
};

// ── The tab row (the-settlement-list-prototype-is-accepted) ────────────────────────────────────────────────────────

/** What each tab holds of `withAnExactMatch`, worst first, and its cards — worked out by hand from the fixtures. */
const BY_TAB: Record<SettlementTab, { rows: string[]; count: number; sold: number; adjustment: number }> = {
  // Every order; the exact match (7) between the last minus and the plus, the unrecorded sale last.
  all: { rows: ["2", "3", "4", "1", "7", "5", "6"], count: 7, sold: 1_001_000, adjustment: -143_500 },
  // 🔄 OPTION A of the open point: the order with no payout entry yet, only here.
  awaiting: { rows: ["2"], count: 1, sold: 85_000, adjustment: -85_000 },
  // 240.000 + 310.000 + 120.000; −31.000 − 21.500 − 10.000.
  minus: { rows: ["3", "4", "1"], count: 3, sold: 670_000, adjustment: -62_500 },
  plus: { rows: ["5"], count: 1, sold: 96_000, adjustment: 4_000 },
  // Counted, never summed (the-settlement-list-summary-is-the-order-lists-cards).
  unrecorded: { rows: ["6"], count: 1, sold: 0, adjustment: 0 },
};

/**
 * THE TABS NARROW THE ROWS AND THE CARDS (owner: *"B"*, the-settlement-list-has-adjustment-tabs) — the order list's line
 * tabs between the filter bar and the cards, no counts on them (the cards say how many), the picked one bold. Each tab:
 * which orders, and the cards over exactly those. An unrecorded sale is only in *Tanpa harga jual*; an exact match (7)
 * only in *Semua*. 🔄 Drawn with option A of the open point: *Belum cair* second, minus and plus only orders paid out.
 */
export const TheTabsNarrowTheRowsAndTheCards: Story = {
  args: { orders: withAnExactMatch },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);

    // The five tabs in their order, each its label alone — no count.
    const tabs = [...canvasElement.querySelectorAll('[data-testid^="settlement-tab-"]')];
    await expect(tabs.map((tab) => tab.getAttribute("data-testid"))).toEqual(
      SETTLEMENT_TABS.map((tab) => `settlement-tab-${tab}`),
    );
    for (const tab of tabs) {
      await expect(tab.textContent).toBe(i18n.t(`orderSettlement.listTab.${tab.getAttribute("data-testid")!.slice(15)}`));
    }

    // Between the filter bar and the cards.
    const bar = canvas.getByTestId("settlement-filters").getBoundingClientRect();
    const row = canvas.getByTestId("settlement-tabs").getBoundingClientRect();
    await expect(row.top).toBeGreaterThanOrEqual(bar.bottom);
    await expect(canvas.getByTestId("settlement-summary").getBoundingClientRect().top).toBeGreaterThanOrEqual(row.bottom);

    for (const value of SETTLEMENT_TABS) {
      const tab = canvas.getByTestId(`settlement-tab-${value}`);
      await userEvent.click(tab);
      await waitFor(() => expect(tab).toHaveAttribute("aria-selected", "true"));
      // a-selected-tab-is-bold
      await expect(getComputedStyle(tab).fontWeight).toBe("700");

      const want = BY_TAB[value];
      await waitFor(() => expect(rowIds(canvasElement)).toEqual(want.rows));
      await expect(canvas.getByTestId("settlement-stat-orders-value").textContent).toBe(want.count.toLocaleString());
      await expect(canvas.getByTestId("settlement-stat-sold-value").textContent).toBe(formatRupiah(want.sold));
      await expect(canvas.getByTestId("settlement-stat-lost-value").textContent).toBe(formatSignedRupiah(want.adjustment));
    }
  },
};

/**
 * A TAB IS KEPT WHEN A FILTER CHANGES — the tab and the filters narrow together: Penyesuaian minus, then Melati Store,
 * leaves the one minus order of that shop, the tab still picked.
 */
export const ATabIsKeptWhenTheFilterChanges: Story = {
  args: { orders: withAnExactMatch },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const minus = canvas.getByTestId("settlement-tab-minus");
    await userEvent.click(minus);
    await waitFor(() => expect(rowIds(canvasElement)).toEqual(BY_TAB.minus.rows));

    const controls = await filterControls(canvasElement);
    await userEvent.click(controls.getByTestId("shop-select"));
    const store = await controls.findByTestId("shop-select-option-22");
    await waitFor(() => expect(store).toBeVisible());
    await userEvent.click(store);
    await closeFilters();

    await waitFor(() => expect(rowIds(canvasElement)).toEqual(["4"]));
    await expect(minus).toHaveAttribute("aria-selected", "true");
    await expect(canvas.getByTestId("settlement-stat-orders-value").textContent).toBe("1");
  },
};

/**
 * ON A PHONE EACH ORDER IS A BLOCK (the-settlement-list-is-blocks-on-a-phone) at 390px: the ref and
 * Penyesuaian, the shop, then *Harga jual … · Diterima …*; an order with no recorded selling price says so on line 3 and
 * carries no Penyesuaian. The whole block opens the order, under the row's own test id. Above it the tab row slides
 * inside the screen; under it the pager is centred with no per-page selector (a-phone-pager-is-centred-without-a-page-size).
 */
export const OnAPhoneEachOrderIsABlock: Story = {
  args: { orders: allOrders },
  globals: { viewport: { value: "phone390" } },
  render: function Render(args) {
    const [opened, setOpened] = useState<bigint | null>(null);
    return (
      <>
        <ListAsRouted {...args} onOpenOrder={setOpened} />
        {/* Hidden: what a click opened, for the play — not in the picture. */}
        <div hidden data-testid="opened">
          {opened === null ? "" : String(opened)}
        </div>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(window.innerWidth).toBeLessThanOrEqual(390);

    // Blocks, not the table — and no sideways scroll anywhere (nothing-runs-past-a-phones-edge).
    const list = canvas.getByTestId("settlement-list-table");
    await expect(list).toHaveAttribute("data-layout", "phone");
    await expect(canvasElement.querySelector("table")).toBeNull();
    await expect(rowIds(canvasElement)).toEqual(["2", "3", "4", "1", "5", "6"]);
    await expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(document.documentElement.clientWidth);
    for (const block of Array.from(list.children)) {
      await expect(block.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
      await expect(block.scrollWidth).toBeLessThanOrEqual(block.clientWidth);
    }

    // Line 1 the ref and Penyesuaian, signed, on the right; line 2 the shop; line 3 the row's own figures.
    const block = canvas.getByTestId("settlement-row-2");
    const ref = within(block).getByTestId("settlement-block-ref-2");
    const adjustment = within(block).getByTestId("settlement-block-adjustment-2");
    const shop = within(block).getByTestId("settlement-block-shop-2");
    const figures = within(block).getByTestId("settlement-block-figures-2");
    await expect(ref).toHaveTextContent(awaiting.orderRef);
    await expect(adjustment.textContent).toBe(formatSignedRupiah(-85_000));
    await expect(Math.abs(adjustment.getBoundingClientRect().right - block.getBoundingClientRect().right)).toBeLessThan(1);
    await expect(Math.abs(adjustment.getBoundingClientRect().bottom - ref.getBoundingClientRect().bottom)).toBeLessThan(4);
    await expect(shop).toHaveTextContent(awaiting.shopName);
    await expect(shop.getBoundingClientRect().top).toBeGreaterThanOrEqual(ref.getBoundingClientRect().bottom);
    await expect(figures).toHaveTextContent(
      `${i18n.t("orderSettlement.col.estimate")} ${formatRupiah(85_000)} · ${i18n.t("orderSettlement.col.received")} ${formatRupiah(0)}`,
    );
    await expect(figures.getBoundingClientRect().top).toBeGreaterThanOrEqual(shop.getBoundingClientRect().bottom);
    // Coloured by its sign, as the cell: the minus and the plus do not read alike.
    const plus = canvas.getByTestId("settlement-block-adjustment-5");
    await expect(plus.textContent).toBe(formatSignedRupiah(4_000));
    await expect(getComputedStyle(plus).color).not.toBe(getComputedStyle(adjustment).color);

    // No recorded selling price: the warning on line 3, and no Penyesuaian.
    const unknown = canvas.getByTestId("settlement-row-6");
    // Its fixture has no marketplace ref: the order list's own em-dash (the-settlement-list-reads-each-orders-ref-and-shop).
    await expect(within(within(unknown).getByTestId("settlement-block-ref-6")).getByTestId("order-ref-none")).toHaveTextContent("—");
    await expect(within(unknown).getByTestId("row-no-estimate")).toHaveTextContent(i18n.t("orderSettlement.rowNoEstimate"));
    await expect(within(unknown).queryByTestId("settlement-block-adjustment-6")).toBeNull();
    await expect(within(unknown).queryByTestId("settlement-block-figures-6")).toBeNull();

    // The tab row slides inside the screen, no bar drawn, a tab never shrinks.
    await tabsDoNotOverlap(canvasElement);

    // The pager: centred, no per-page selector.
    await expect(canvas.queryByTestId("growing-pager-size")).toBeNull();
    const pager = canvas.getByTestId("growing-pager").getBoundingClientRect();
    const prev = canvas.getByTestId("growing-pager-prev").getBoundingClientRect();
    const next = canvas.getByTestId("growing-pager-next").getBoundingClientRect();
    await expect(Math.abs(prev.left - pager.left - (pager.right - next.right))).toBeLessThan(4);

    // The whole block opens the order.
    await userEvent.click(canvas.getByTestId("settlement-row-1"));
    await waitFor(() => expect(canvas.getByTestId("opened")).toHaveTextContent("1"));
  },
};

// ── What reached us leaves the create deductions out (an-order-carries-its-marketplace-deductions — #497) ─────────────
//
// Order C (`withDeductions`): Harga jual Rp 100.000, its deductions −Rp 12.000, the payout Rp 88.000. Order B
// (`shortNoBreakdown`): no breakdown, sold Rp 102.000, Rp 95.000 arrived. What reached C is its payout, Rp 88.000 —
// never `lastBalance + initialTotal`, which reads Rp 100.000 — so B received MORE, and the Received sort says so.

/**
 * Order C's row reads Received Rp 88.000 and Penyesuaian Rp 0 (its payout matched the breakdown's total); the summary's
 * Received is C's 88.000 + B's 95.000 = Rp 183.000; sorted by Received, most first, B (95.000) leads C (88.000) — and
 * least first, C leads.
 */
export const DeductionsAreNotReceived: Story = {
  name: "Deductions · Received is the payout",
  args: { orders: [withDeductions, shortNoBreakdown] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rows = () => canvas.getAllByTestId(/^settlement-row-/).map((r) => r.getAttribute("data-testid"));

    await expect(canvas.getByTestId("settlement-cell-received-9")).toHaveTextContent(formatRupiah(88_000));
    await expect(canvas.getByTestId("settlement-cell-received-8")).toHaveTextContent(formatRupiah(95_000));
    await expect(within(canvas.getByTestId("settlement-row-9")).getByText(formatSignedRupiah(0))).toBeInTheDocument();

    await expect(canvas.getByTestId("settlement-stat-sold-value")).toHaveTextContent("202.000");
    await expect(canvas.getByTestId("settlement-stat-received-value")).toHaveTextContent("183.000");
    await expect(canvas.getByTestId("settlement-stat-lost-value")).toHaveTextContent(formatSignedRupiah(-7_000));

    const received = canvas.getByTestId("settlement-sort-received");
    await userEvent.click(received);
    await waitFor(() => expect(received).toHaveAttribute("data-sort", "desc"));
    await expect(rows()).toEqual(["settlement-row-8", "settlement-row-9"]);

    await userEvent.click(received);
    await waitFor(() => expect(received).toHaveAttribute("data-sort", "asc"));
    await expect(rows()).toEqual(["settlement-row-9", "settlement-row-8"]);
  },
};

/** On a phone, Order C's block reads its figures the same way: Harga jual Rp 100.000 · Received Rp 88.000. */
export const DeductionsAreNotReceivedOnAPhone: Story = {
  name: "Deductions · Received is the payout, on a phone",
  args: { orders: [withDeductions, shortNoBreakdown] },
  globals: { viewport: { value: "phone390" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(window.innerWidth).toBeLessThanOrEqual(390);

    await expect(canvas.getByTestId("settlement-block-figures-9")).toHaveTextContent(
      `${i18n.t("orderSettlement.col.estimate")} ${formatRupiah(100_000)} · ${i18n.t("orderSettlement.col.received")} ${formatRupiah(88_000)}`,
    );
    await expect(canvas.getByTestId("settlement-block-adjustment-9").textContent).toBe(formatSignedRupiah(0));
    await expect(canvas.getByTestId("settlement-stat-received-value")).toHaveTextContent("183.000");
  },
};
