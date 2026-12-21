import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Box, Flex, Heading, Icon, NativeSelect, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";

import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { SortableHeader } from "../../components/chrome/SortableHeader";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { ALL_DATES, DateRangePicker, isAllDates } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { OrderRefNone } from "../../features/orders/OrderRowCells";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import type { SettlementSort, SettlementSortKey } from "../../features/settlement/queries";
import { useIsMobile } from "../../layouts/shell";
import { formatRupiah, formatSignedRupiah } from "../../lib/money";
import { dateRangeCodec } from "../../lib/urlState";
import { netReceived, type OrderSettlement } from "./model";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { SettlementListBlock } from "./components/SettlementListBlock";
import { SETTLEMENT_TABS, type SettlementTab } from "./settlementTab";

// WHICH ORDERS LOST THE MOST AGAINST THEIR ESTIMATE — the settlement list.
//
// Takes its rows, sums, filters, tab, sort and pager as PROPS — `SettlementListRoute` feeds them from
// `OrderSettlementList` (all but the tab, which the contract does not carry yet) — so its stories pin the design
// without a server.
//
// ── What this screen is NOT, and both are decisions rather than omissions ────────────────────────
//
// It is **not a worklist**. `a-residual-balance-is-normal` says almost every order ends non-zero, so
// a queue of "unsettled" orders would contain all of them and mean nothing. Nothing here is ticked
// off, cleared or assigned.
//
// It is **not a debt list**. `hidden-cost-is-left-in-the-balance` says the gap is money the platform
// already took and nobody is going to collect. The column is therefore an **Adjustment**
// (`the-gap-is-an-adjustment`), never "outstanding" or "unpaid" — a label implying somebody owes us
// would be wrong on every row.
//
// ── What it IS ──────────────────────────────────────────────────────────────────────────────────
//
// A ranking. Sorted by loss, worst first by default, because the only action this screen supports is
// *look at the ones that went furthest wrong* — and re-sortable by its money headings
// (`the-settlement-list-sorts-by-its-headings`). The SERVER sorts: the rows arrive in their order.
//
// ⚠ NO DEDUCTIONS COLUMN, and no source badge. Both read an order's ENTRIES, which a list row does not
// carry — they were only ever right in a story, whose sample rows carry theirs (owner: *"hilangkan
// potongan karena memang tidak ada"*). Both show in the order's ledger, where the entries are.

/**
 * The summary of the WHOLE filtered set — the server's sums, never this page's
 * (`the-settlement-list-summary-is-the-order-lists-cards`). The sums skip an unrecorded sale, which
 * is counted instead.
 */
export interface SettlementTotals {
  /** Every account the filters match. */
  count: number;
  initialTotal: number;
  lastBalance: number;
  /**
   * The create deductions' sum, in the marketplace's sign (−12.000 for an order whose marketplace keeps 12.000) — part
   * of the estimate, so the Received card leaves it out (an-order-carries-its-marketplace-deductions).
   */
  deductionTotal: number;
  /** Accounts with no recorded sale — in `count`, out of the sums. */
  unrecorded: number;
}

/** The server's sums, computed from rows — the same rules, for a caller holding every row (a story). */
export function settlementTotalsOf(orders: OrderSettlement[]): SettlementTotals {
  const recorded = orders.filter((o) => o.initialTotal !== 0);
  return {
    count: orders.length,
    initialTotal: recorded.reduce((sum, o) => sum + o.initialTotal, 0),
    lastBalance: recorded.reduce((sum, o) => sum + o.lastBalance, 0),
    deductionTotal: recorded.reduce((sum, o) => sum + o.deductionTotal, 0),
    unrecorded: orders.length - recorded.length,
  };
}

export interface OrderSettlementSorting extends SettlementSort {
  onChange: (sort: SettlementSort) => void;
}
export interface OrderSettlementPaging {
  page: number;
  pageSize: number;
  /** Every order the filters match, across all pages — the server's `total_items`. */
  count: number;
  onPageChange: (page: number) => void;
  /**
   * The per-page choices. Required: on a desktop the selector is on screen even when one page holds everything; a
   * phone draws none (a-phone-pager-is-centred-without-a-page-size).
   */
  pageSizeOptions: number[];
  onPageSizeChange: (size: number) => void;
}

/**
 * THE TAB ROW (the-settlement-list-prototype-is-accepted): which orders by their adjustment. Optional, like `filters`:
 * omitted, no row is drawn. The rows, the cards and the pager follow it — the caller narrows them (the server live,
 * `settlementTabOf` in a story).
 */
export interface OrderSettlementTabs {
  value: SettlementTab;
  onChange: (tab: SettlementTab) => void;
}

/**
 * The three narrowings the contract can actually do (`the-settlement-list-filters-what-the-contract-can`):
 * the order id, one shop, and the window the account last MOVED in. Controlled — the route holds the
 * state and the server does the narrowing, so the rows that come in are already the filtered set.
 */
export interface OrderSettlementFilters {
  /** The selling team whose shops the picker offers. */
  teamId: bigint;
  search: string;
  onSearchChange: (value: string) => void;
  /** 0n = every shop. */
  shopId: bigint;
  onShopChange: (shopId: bigint) => void;
  range: DateRange;
  onRangeChange: (range: DateRange) => void;
}

export interface OrderSettlementPageProps {
  orders: OrderSettlement[];
  onOpenOrder?: (orderId: bigint) => void;
  /**
   * The pager under the table. Optional so the component still renders from rows alone; the route
   * passes it from the query. When given it is ALWAYS on screen, on one page and on none
   * (`the-settlement-list-always-shows-its-pager`).
   */
  paging?: OrderSettlementPaging;
  /** The filter bar. Optional so the component still renders from rows alone. */
  filters?: OrderSettlementFilters;
  /** The tab row between the filter bar and the cards. Omitted, no row is drawn. */
  tabs?: OrderSettlementTabs;
  /** The sort the rows arrived in, and how to ask for another. Optional: without it no heading sorts. */
  sort?: OrderSettlementSorting;
  /** The server's sums over the filtered set. Omitted, they are computed from the rows given. */
  totals?: SettlementTotals;
  /**
   * A refetch is running over rows already on screen (HARD RULE 10: `isFetching && !isPending`).
   * Dims the card and the table only — never the filter bar, which is what somebody is using while
   * the next rows load, and which the overlay would otherwise make unclickable.
   */
  busy?: boolean;
  /**
   * The first page has not arrived — there are no rows to keep (HARD RULE 10), so the card and the table show their
   * shape instead of zeroes over an empty table (motion-is-small-quick-and-shared).
   */
  loading?: boolean;
}

export function OrderSettlementPage({
  orders,
  onOpenOrder,
  paging,
  filters,
  tabs,
  sort,
  totals,
  busy = false,
  loading = false,
}: OrderSettlementPageProps) {
  const { t } = useTranslation();
  // A PHONE READS EACH ORDER AS A BLOCK (the-settlement-list-is-blocks-on-a-phone) — a JS breakpoint, never CSS hiding.
  const isMobile = useIsMobile();

  // ⚠ NOT re-sorted here. The server ranks the whole set (`the-settlement-list-sorts-by-its-headings`)
  // and a page re-sorted on the client would undo a heading the moment it was clicked.
  const rows = orders;
  const summary = useMemo(() => totals ?? settlementTotalsOf(orders), [totals, orders]);

  // WHAT THE PAGES MEAN — a new filter, sort, tab or page size starts the pager's trail over
  // (every-list-pages-with-the-growing-pager). Read off the props the route already passes, so the route is unchanged.
  const pagerKey = [
    filters?.search.trim() ?? "",
    String(filters?.shopId ?? 0n),
    filters ? dateRangeCodec.encode(filters.range) : "",
    sort ? `${sort.by}:${sort.dir}` : "",
    tabs?.value ?? "",
    String(paging?.pageSize ?? 0),
  ].join("|");

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="order-settlement-page">
      <Heading size="md">{t("orderSettlement.listTitle")}</Heading>

      <Text fontSize="sm" color="fg.muted">
        {t("orderSettlement.listSubtitle")}
      </Text>

      {filters && <SettlementFilterBar filters={filters} sort={sort} />}

      {tabs && <SettlementTabRow tabs={tabs} phone={isMobile} />}

      {loading ? (
        <ListSkeleton testId="settlement-list-loading" />
      ) : (
      <RefreshOverlay busy={busy}>
        {/* The rows fade in where the skeleton was, once. */}
        <Stack gap="section" animationStyle="swap">
          <SettlementSummary totals={summary} />

          {isMobile ? (
            // ON A PHONE each order is a BLOCK the whole of which opens it (a-phone-reads-each-line-as-a-block): the
            // table scrolled sideways with Penyesuaian — the figure the list sorts by — past the right edge. The list
            // keeps the table's test id, marked as the phone's (as the import detail's lines do). No headings to tap:
            // the phone sorts from the picker in the filter sheet (the-settlement-list-sorts-by-its-headings).
            <Stack
              gap="0"
              minW="0"
              borderTopWidth="1px"
              borderColor="border"
              data-testid="settlement-list-table"
              data-layout="phone"
            >
              {rows.map((order) => (
                <SettlementListBlock key={String(order.orderId)} order={order} onOpen={onOpenOrder} />
              ))}
            </Stack>
          ) : (
          <Box overflowX="auto">
            <Table.Root size="sm" data-testid="settlement-list-table">
              <Table.Header>
                <Table.Row>
                  <SortHeader by="orderId" sort={sort} label={t("orderSettlement.col.order")} />
                  {/* Not sortable: the server knows a shop's id, not its name, so the order would not
                      be alphabetical — narrowing to one shop is the filter's job. */}
                  <Table.ColumnHeader>{t("orderSettlement.col.shop")}</Table.ColumnHeader>
                  <SortHeader by="sold" sort={sort} label={t("orderSettlement.col.estimate")} end />
                  <SortHeader by="received" sort={sort} label={t("orderSettlement.col.received")} end />
                  <SortHeader by="loss" sort={sort} label={t("orderSettlement.col.lost")} end />
                </Table.Row>
              </Table.Header>
              <Table.Body>
                {rows.map((order) => (
                  <ListRow key={String(order.orderId)} order={order} onOpen={onOpenOrder} />
                ))}
              </Table.Body>
            </Table.Root>
          </Box>
          )}
        </Stack>
      </RefreshOverlay>
      )}

      {/* THE GROWING PAGER (every-list-pages-with-the-growing-pager — this list was the last on `Pagination`), ALWAYS on
          screen, on one page and on none (the-settlement-list-always-shows-its-pager) — so it is given no `total`,
          which would let it step aside. The per-page selector on a desktop; on a phone the buttons centred and no
          selector, which GrowingPager does itself (a-phone-pager-is-centred-without-a-page-size). `hasNext` from the
          server's count; unknown while a refetch runs over kept rows, so the trail waits for the answer. */}
      {paging && (
        <GrowingPager
          page={paging.page}
          onPageChange={paging.onPageChange}
          hasNext={busy ? undefined : paging.page * paging.pageSize < paging.count}
          resetKey={pagerKey}
          pageSize={paging.pageSize}
          pageSizeOptions={paging.pageSizeOptions}
          onPageSizeChange={paging.onPageSizeChange}
        />
      )}
    </Stack>
  );
}

// ── The tab row ─────────────────────────────────────────────────────────────────────────────────

// WHICH ORDERS, BY THEIR ADJUSTMENT (the-settlement-list-prototype-is-accepted): the order list's line tabs
// in the order list's place, between the filter bar and the cards (StageTabs' look: one row, the picked tab bold and in
// rose — a-selected-tab-is-bold — under one sliding line). NO COUNTS on the tabs — the cards say how many
// (the-status-tabs-carry-no-counts, read the same way). The cards stay open: no Statistik button joins the row
// (the-settlement-list-summary-is-the-order-lists-cards).
//
// ON A PHONE the row slides inside its own width, a tab never shrinks and no bar is drawn under it
// (nothing-runs-past-a-phones-edge — the transfer lists' and the import detail's row). `overflowY` hidden on both
// shells: an `auto` x makes y auto too and draws a stray vertical bar at the row's end.
function SettlementTabRow({ tabs, phone }: { tabs: OrderSettlementTabs; phone: boolean }) {
  const { t } = useTranslation();
  // Each label a literal key, so the locale check (i18n/keys.test.ts) sees every one.
  const label: Record<SettlementTab, string> = {
    all: t("orderSettlement.listTab.all"),
    awaiting: t("orderSettlement.listTab.awaiting"),
    minus: t("orderSettlement.listTab.minus"),
    plus: t("orderSettlement.listTab.plus"),
    unrecorded: t("orderSettlement.listTab.unrecorded"),
  };

  return (
    <Tabs.Root
      value={tabs.value}
      onValueChange={(e) => tabs.onChange(e.value as SettlementTab)}
      minW="0"
      data-testid="settlement-tabs"
    >
      <Tabs.List
        flexWrap="nowrap"
        overflowX="auto"
        overflowY="hidden"
        maxW="full"
        {...(phone ? { css: { scrollbarWidth: "none" } } : {})}
      >
        {SETTLEMENT_TABS.map((value) => (
          <Tabs.Trigger
            key={value}
            value={value}
            flexShrink="0"
            whiteSpace="nowrap"
            data-testid={`settlement-tab-${value}`}
          >
            {label[value]}
          </Tabs.Trigger>
        ))}
        {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). */}
        <Tabs.Indicator />
      </Tabs.List>
    </Tabs.Root>
  );
}

// ── The summary ─────────────────────────────────────────────────────────────────────────────────

// THE ORDER LIST'S CARDS (owner: *"aku ingin statistik designnya seperti di order list"*) — the same
// `SummaryStrip` and `SummaryCard`, so the two lists read alike: a label, one figure, a quiet line.
//
// Every figure is the WHOLE filtered set. There is NO deductions card: `sale − Σ payout` cannot be summed
// without the payouts, which the server does not sum and the page does not hold — so it was removed
// rather than filled from this page (owner: *"kalau tidak statnya hilangkan saja"*).
function SettlementSummary({ totals }: { totals: SettlementTotals }) {
  const { t } = useTranslation();
  // The ADJUSTMENT (owner: *"untuk konteks order biasanya paling tepat adalah adjustment atau
  // penyesuaian"*) — what reached us less the selling price, signed: −10.000 is 10.000 short.
  const adjustment = totals.lastBalance;
  // What reached us — every row but the estimate: the sale AND the create deductions (`netReceived`, summed).
  const received = totals.initialTotal + totals.lastBalance + totals.deductionTotal;

  // Two decimals, ROUNDED — so a share under 1% does not read "0%", and Received and Lost, which are
  // the two halves of the same sales, add up to 100% instead of 99.99%.
  const ofSales = (part: number) =>
    totals.initialTotal > 0
      ? t("orderSettlement.stat.ofSales", {
          pct: ((part * 100) / totals.initialTotal).toFixed(2),
        })
      : "—";

  return (
    <SummaryStrip testId="settlement-summary">
      <SummaryCard
        label={t("orderSettlement.stat.orders")}
        value={totals.count.toLocaleString()}
        line={
          totals.unrecorded > 0
            ? t("orderSettlement.stat.unrecorded", { count: totals.unrecorded })
            : t("orderSettlement.stat.allRecorded")
        }
        testId="settlement-stat-orders"
      />
      <SummaryCard
        label={t("orderSettlement.stat.sold")}
        value={formatRupiah(totals.initialTotal)}
        line={t("orderSettlement.stat.soldLine", { count: totals.count - totals.unrecorded })}
        testId="settlement-stat-sold"
      />
      <SummaryCard
        label={t("orderSettlement.stat.received")}
        value={formatRupiah(received)}
        line={ofSales(received)}
        testId="settlement-stat-received"
      />
      <SummaryCard
        label={t("orderSettlement.stat.lost")}
        value={
          <Text as="span" color={adjustment < 0 ? "fg.error" : adjustment > 0 ? "fg.success" : undefined}>
            {formatSignedRupiah(adjustment)}
          </Text>
        }
        line={ofSales(Math.abs(adjustment))}
        testId="settlement-stat-lost"
      />
    </SummaryStrip>
  );
}

// ── The sortable heading ────────────────────────────────────────────────────────────────────────

// The shared `SortableHeader` (`a-table-sorts-from-its-headings`): LARGEST first, then flips — no third click
// back to the default (owner: *"cukup bolak-balik"*).
function SortHeader({
  by,
  sort,
  label,
  end = false,
}: {
  by: SettlementSortKey;
  sort?: OrderSettlementSorting;
  label: string;
  end?: boolean;
}) {
  return (
    <SortableHeader
      column={by}
      label={label}
      sort={sort ? { by: sort.by, dir: sort.dir } : null}
      onSortChange={sort?.onChange}
      end={end}
      testId={`settlement-sort-${by}`}
    />
  );
}

// ── One row ─────────────────────────────────────────────────────────────────────────────────────

function ListRow({
  order,
  onOpen,
}: {
  order: OrderSettlement;
  onOpen?: (orderId: bigint) => void;
}) {
  const { t } = useTranslation();
  const unknown = order.initialTotal === 0;
  const adjustment = order.lastBalance;

  return (
    <Table.Row
      cursor={onOpen ? "pointer" : undefined}
      onClick={() => onOpen?.(order.orderId)}
      data-testid={`settlement-row-${order.orderId}`}
    >
      {/* The order's current marketplace ref (the-settlement-list-reads-each-orders-ref-and-shop) — its id until the
          list's one ref read answers, and the order list's own em-dash for an order with none. */}
      <Table.Cell data-testid={`settlement-cell-ref-${order.orderId}`}>
        {order.orderRef === "" ? <OrderRefNone /> : <Text fontSize="sm">{order.orderRef}</Text>}
        {/* ⚠ NO SOURCE BADGE ON THE ROW (owner: *"hilangkan sama sekali"*). Whether an order holds a
            hand-typed entry needs its entries, which a list row does not carry — so a Manual mark here
            could only ever be right in a story. The source shows on each entry in the order's ledger. */}
      </Table.Cell>
      {/* The shop's name, from the team's shops the shop filter reads; a shop not among them leaves the cell empty. */}
      <Table.Cell data-testid={`settlement-cell-shop-${order.orderId}`}>
        <Text fontSize="sm">{order.shopName}</Text>
      </Table.Cell>

      {unknown ? (
        // ⚠ No estimate means no denominator, so every figure on this row would be a fiction.
        // The row refuses rather than printing one — see fixtures.noEstimate.
        <Table.Cell colSpan={3} data-testid="row-no-estimate">
          <Flex align="center" gap="2">
            <Icon as={TriangleAlert} boxSize="4" color="warning.fg" />
            <Text fontSize="sm" color="fg.muted">
              {t("orderSettlement.rowNoEstimate")}
            </Text>
          </Flex>
        </Table.Cell>
      ) : (
        <>
          <Table.Cell textAlign="end">
            <Text fontSize="sm">{formatRupiah(order.initialTotal)}</Text>
          </Table.Cell>
          <Table.Cell textAlign="end" data-testid={`settlement-cell-received-${order.orderId}`}>
            <Text fontSize="sm">{formatRupiah(netReceived(order))}</Text>
          </Table.Cell>
          <Table.Cell textAlign="end">
            <Text
              fontSize="sm"
              fontWeight="medium"
              color={adjustment < 0 ? "fg.error" : adjustment > 0 ? "fg.success" : undefined}
            >
              {formatSignedRupiah(adjustment)}
            </Text>
          </Table.Cell>
        </>
      )}
    </Table.Row>
  );
}

// Every sort the headings offer, as the phone's one control lists them — the headings' order, each
// measure largest first then smallest.
const SORT_OPTIONS: [SettlementSortKey, "desc" | "asc"][] = [
  ["loss", "desc"],
  ["loss", "asc"],
  ["sold", "desc"],
  ["sold", "asc"],
  ["received", "desc"],
  ["received", "asc"],
  ["orderId", "desc"],
  ["orderId", "asc"],
];

// ── The filters ─────────────────────────────────────────────────────────────────────────────────

// The shared FilterBar (search in the row, the rest in a sheet on a phone), in reading order: the order
// id, the shop, then the date.
function SettlementFilterBar({
  filters,
  sort,
}: {
  filters: OrderSettlementFilters;
  sort?: OrderSettlementSorting;
}) {
  const { t } = useTranslation();
  // A phone reads the list without headings to tap, so the sort moves into the sheet
  // (`the-settlement-list-sorts-by-its-headings`). A JS breakpoint, never CSS hiding.
  const isMobile = useIsMobile();
  const count = [filters.search.trim() !== "", filters.shopId > 0n, !isAllDates(filters.range)].filter(
    Boolean,
  ).length;

  return (
    <FilterBar
      active={count > 0}
      count={count}
      testId="settlement-filters"
      onClear={() => {
        filters.onSearchChange("");
        filters.onShopChange(0n);
        filters.onRangeChange(ALL_DATES);
      }}
    >
      {/* ⚠ THE ORDER ID, not the marketplace's reference: settlement keys on our id and never sees
          the platform's, so the server matches `CAST(order_id AS TEXT) LIKE %q%` and nothing else. The
          placeholder says so, or somebody types a resi and concludes the order has no account. */}
      <FilterSearch
        value={filters.search}
        onChange={filters.onSearchChange}
        placeholder={t("orderSettlement.searchPlaceholder")}
        testId="settlement-search"
      />

      <FilterField testId="settlement-shop-filter">
        <ShopSelect
          // Closed shops too, after the open ones, badged (report-filters-offer-closed-shops).
          asFilter
          teamId={filters.teamId}
          value={filters.shopId > 0n ? filters.shopId : undefined}
          placeholder={t("orderSettlement.allShops")}
          onChange={filters.onShopChange}
        />
      </FilterField>

      {/* The order list's picker (owner), with ONE field segment that names the date: it is when the
          account last MOVED — its latest entry — not when the order was placed. A plain picker would
          read as the order date and quietly answer a different question. The segment is also where an
          order-date choice goes the day the contract can filter on it. */}
      <FilterField w="auto">
        <DateRangePicker
          value={filters.range}
          onChange={filters.onRangeChange}
          fields={[{ value: "moved", label: t("orderSettlement.lastMoved") }]}
          field="moved"
          testId="settlement-date"
        />
      </FilterField>

      {isMobile && sort && (
        <FilterField testId="settlement-sort-field">
          <NativeSelect.Root>
            <NativeSelect.Field
              aria-label={t("orderSettlement.sortLabel")}
              data-testid="settlement-sort-select"
              value={`${sort.by}:${sort.dir}`}
              onChange={(e) => {
                const [by, dir] = e.target.value.split(":") as [SettlementSortKey, "desc" | "asc"];
                sort.onChange({ by, dir });
              }}
            >
              {SORT_OPTIONS.map(([by, dir]) => (
                <option key={`${by}:${dir}`} value={`${by}:${dir}`}>
                  {t(`orderSettlement.sortOption.${by}.${dir}`)}
                </option>
              ))}
            </NativeSelect.Field>
            <NativeSelect.Indicator />
          </NativeSelect.Root>
        </FilterField>
      )}
    </FilterBar>
  );
}
