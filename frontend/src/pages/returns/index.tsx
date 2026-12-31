import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Heading, Icon, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { Clock, Info, List, PackageCheck, PackageOpen, SearchX, Store, Truck, Undo2, Users } from "lucide-react";

import { CopyText } from "../../components/chrome/CopyText";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { HoldHint } from "../../components/chrome/HoldHint";
import { SearchMark } from "../../components/chrome/SearchMark";
import { SectionNav } from "../../components/chrome/SectionNav";
import { type AppliedFilter, FilterBar, FilterField, FilterMore, SettledSearch } from "../../components/chrome/FilterBar";
import { FilterChips } from "../../components/chrome/FilterChips";
import { FilterGroup } from "../../components/chrome/FilterPanel";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { ALL_DATES, dateRangeLabel, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { OrderCourierBadge } from "../../features/orders/OrderCourierBadge";
import { Nothing } from "../../features/orders/OrderRowCells";
import type { OrderFilters } from "../../features/orders/queries";
import { NO_ORDER_FILTERS, useOrders, useOrderStat } from "../../features/orders/queries";
import { ReceiveReturnDialog } from "../../features/orders/ReceiveReturnDialog";
import { acceptsReturnHere, useOpenReturnAccept } from "../../features/orders/returnAccept";
import { RETURN_LATE_AFTER_SECONDS, type ReturnElsewhere, ReturnGoesTo, ReturnStateBadge } from "../../features/orders/ReturnBadges";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { summariseOrderStat } from "../../features/orders/stat";
import { useShipmentChannelOptions } from "../../features/shipment/queries";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderDateField, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { ROW_OPENS } from "../../lib/motion";
import { dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import {
  ReturnAcceptButton,
  ReturnBlock,
  ReturnDateCell,
  ReturnItemsCell,
  ReturnNumber,
} from "./components/ReturnRow";
import { RETURNS_PENDING } from "./pending";
import { useReturnProducts } from "./returnProducts";

// BARANG MASUK › RETUR — THE WAREHOUSE'S REAL LIST OF RETURNS (the-retur-menu-is-the-warehouses-return-list, accepted as
// drawn in the-retur-list-prototype-is-accepted, docs/business/inventory/return_decision.md). Every return of the
// warehouse is handled HERE — the list, Terima Retur, and the accept page under this path — and not on the warehouse's
// order list (returns-are-handled-by-retur-not-the-order-list). Built on the order reads
// the warehouse list already makes — `OrderList` / `OrderStat`, no new request:
//
//   OrderList(team_id = this warehouse,
//             filter { statuses: [RETURN] | [RETURN_COMPLETED] | both      ← the tab
//                      date_field: ORDER_DATE_FIELD_ENTERED_RETURN         ← always: fills the row's `date_entered_at_unix`
//                                                                            (when the return was ASKED); the window reads it
//                      created_from/to_unix, search, seller_team_id, marketplace, shipment_channel_id },
//             page)
//   OrderStat(team_id, the team filter alone)                              → the two cards: waiting, and past a week
//
// THE SCOPE IS THE SERVER'S (`orderReaders`, selling_v1/order_list.go): the orders this warehouse SHIPS and — for a return
// only — those of the selling teams whose configured return warehouse it is (a-return-may-land-in-another-warehouse).
// With the two return statuses that is exactly *shipped from here or returning here*. A return that never arrives goes
// `lost` (a-return-that-never-arrives-goes-lost) and leaves this list. No money (a-warehouse-sees-no-seller-money).
//
// WHERE A ROW GOES: the return's own page, `/inventories/returns/:id`, waiting or accepted. The accept page is reached by a
// button only — the row's Terima, or the header's — and both carry the list's address, so Back and Accept come back to the
// same narrowed list.

type StateTab = "waiting" | "accepted" | "all";

const STATE_TABS: { id: StateTab; labelKey: string; icon: LucideIcon; statuses: OrderStatus[] }[] = [
  { id: "waiting", labelKey: "returnList.tab.waiting", icon: Clock, statuses: [OrderStatus.RETURN] },
  { id: "accepted", labelKey: "returnList.tab.accepted", icon: PackageCheck, statuses: [OrderStatus.RETURN_COMPLETED] },
  { id: "all", labelKey: "returnList.tab.all", icon: List, statuses: [OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED] },
];

const TAB_CODEC = oneOfCodec(STATE_TABS.map((tab) => tab.id));

// WHICH DATE THE WINDOW READS, named as the tabs (retur-dates-follow-the-tabs): Menunggu — the day the order first entered
// `return`, the default — or Diterima, the day it was accepted. ⚠ Diterima is not read yet (RETURNS_PENDING acceptedDate):
// picked, the window is left out.
type ReturnDateField = "waiting" | "accepted";
const DATE_FIELD_CODEC = oneOfCodec<ReturnDateField>(["waiting", "accepted"]);
const MARKETPLACE_CODEC = enumCodec(MARKETPLACES);
const PAGE_SIZE_OPTIONS = [10, 20, 50];

/** What the Filter panel holds (retur-filters-are-the-order-lists) — its draft, applied on Terapkan. */
interface FoldedFilters {
  marketplace: Marketplace;
  courier: bigint;
}

const NO_FOLDED: FoldedFilters = { marketplace: Marketplace.UNSPECIFIED, courier: 0n };
const NO_COURIERS: ShipmentChannel[] = [];

export function ReturnsPage() {
  const { current } = useTeam();
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const mobile = useIsMobile();
  const openAccept = useOpenReturnAccept();

  // THE STATE TAB AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — Back from the accept page or an
  // order, or a reload, opens the same narrowed list. The page does not.
  const [tab, setTab] = useUrlState<StateTab>("state", "waiting", TAB_CODEC);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [range, setRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [dateField, setDateField] = useUrlState<ReturnDateField>("date", "waiting", DATE_FIELD_CODEC);
  const [sellerId, setSellerId] = useUrlState("team", 0n, idCodec);
  const [marketplace, setMarketplace] = useUrlState("marketplace", Marketplace.UNSPECIFIED, MARKETPLACE_CODEC);
  const [courier, setCourier] = useUrlState("courier", 0n, idCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [receiving, setReceiving] = useState(false);
  // The couriers, for the Filter panel's chips — the courier picker's own feed.
  const couriers = useShipmentChannelOptions().data ?? NO_COURIERS;

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // The warehouse's Owner, Admin and Staff accept and receive; a monitoring team reads only (the-admin-team-monitors-read-only).
  const mayWrite = canWrite(current);

  // Settled by the search box itself (SettledSearch, #500): a word is one read, and a key draws the box alone, never
  // this page.
  const settledSearch = search.trim();
  const filters: OrderFilters = useMemo(() => {
    // ⚠ With Diterima picked the window is thrown away (RETURNS_PENDING acceptedDate) — never read against Menunggu
    // under a trigger that says Diterima.
    const { fromUnix, toUnix } = resolveRange(dateField === "accepted" ? ALL_DATES : range);
    return {
      search: settledSearch,
      shopId: 0n,
      fromUnix,
      toUnix,
      sellerTeamId: sellerId,
      marketplace,
      shipmentChannelId: courier,
      // ALWAYS when the order entered `return`: it fills the row's Menunggu date, and the window reads it.
      dateField: OrderDateField.ENTERED_RETURN,
    };
  }, [settledSearch, range, dateField, sellerId, marketplace, courier]);
  const filterKey = [settledSearch, JSON.stringify(range), dateField, sellerId, marketplace, courier].join("|");
  const filterCount = [search.trim() !== "", !isAllDates(range), sellerId > 0n, marketplace !== Marketplace.UNSPECIFIED, courier > 0n].filter(
    Boolean,
  ).length;
  const filtered = filterCount > 0;
  // The ones behind the desktop's Filter button (retur-filters-are-the-order-lists) — its number, what is APPLIED (the
  // panel's draft is not counted until Terapkan).
  const moreCount = [marketplace !== Marketplace.UNSPECIFIED, courier > 0n].filter(Boolean).length;

  const activeTab = STATE_TABS.find((item) => item.id === tab) ?? STATE_TABS[0]!;

  // OrderList — the tab is `statuses`; `status` stays unset (UNSPECIFIED is no filter). Paged (HARD RULE 9).
  const query = useOrders({
    teamId: warehouseId,
    page,
    pageSize,
    status: OrderStatus.UNSPECIFIED,
    statuses: activeTab.statuses,
    filters,
  });

  // THE CARDS (a-list-counts-the-statuses-still-open) — every return still waiting, and of those the ones past a week. They
  // follow the Team filter alone, as the order list's; the tabs carry no count of their own. The moment is taken once, on
  // opening, so the read keeps one key.
  const [lateBefore] = useState(() => BigInt(Math.floor(Date.now() / 1000)) - RETURN_LATE_AFTER_SECONDS);
  const owed = useMemo<OrderFilters>(
    () => ({ ...NO_ORDER_FILTERS, dateField: OrderDateField.ENTERED_RETURN, sellerTeamId: sellerId }),
    [sellerId],
  );
  const waitingStat = useOrderStat({ teamId: warehouseId, filters: owed }).data;
  const lateFilters = useMemo<OrderFilters>(() => ({ ...owed, toUnix: lateBefore }), [owed, lateBefore]);
  const lateStat = useOrderStat({ teamId: warehouseId, filters: lateFilters }).data;
  const waitingCount = waitingStat ? summariseOrderStat(waitingStat).count(OrderStatus.RETURN) : undefined;
  const lateCount = lateStat ? summariseOrderStat(lateStat).count(OrderStatus.RETURN) : undefined;
  const isLate = (order: Order) =>
    order.status === OrderStatus.RETURN && order.dateEnteredAtUnix > 0n && order.dateEnteredAtUnix < lateBefore;

  const orders = query.data?.orders ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending && warehouseId !== undefined;
  const productsOf = useReturnProducts({ warehouseId, orderIds: orders.map((order) => order.id) });
  // The sellers and the return warehouses the page names — and the team filtered by — in one TeamByIds.
  const names = useTeamsByIds({
    ids: [...orders.flatMap((order) => [order.teamId, order.returnWarehouseId]), ...(sellerId > 0n ? [sellerId] : [])],
  }).data;
  const teamName = (id: bigint) => names?.[id.toString()]?.name ?? (id > 0n ? `#${id}` : "");

  function pickTab(next: string) {
    setTab(next as StateTab);
    setPage(1);
  }

  // EVERY ROW OPENS THE RETURN'S OWN PAGE, a waiting one too (a-retur-row-opens-the-order-terima-is-its-button,
  // a-return-has-its-own-address).
  function openRow(order: Order) {
    navigate(`/inventories/returns/${order.id}`, { state: fromHere(location) });
  }

  /** Where a return of this order goes, when it is not here — the team's return warehouse, read now (none set: no name). */
  function goesTo(order: Order): ReturnElsewhere | undefined {
    if (order.returnWarehouseId === warehouseId) return undefined;
    return {
      warehouse: order.returnWarehouseId === 0n ? undefined : teamName(order.returnWarehouseId),
      seller: teamName(order.teamId),
    };
  }

  /** The row's Terima — only where this warehouse may accept it (only-the-return-warehouse-accepts-a-return). */
  const acceptsHere = (order: Order) => acceptsReturnHere(order, warehouseId, mayWrite);

  /** Why a return has no act here — for whoever may act on the others; a reader is offered none. */
  function noActOf(order: Order): string | undefined {
    if (!mayWrite || acceptsHere(order)) return undefined;
    if (order.status === OrderStatus.RETURN_COMPLETED) return t("returnList.noAct.accepted");
    const elsewhere = goesTo(order);

    return elsewhere?.warehouse
      ? t("returnList.noAct.elsewhere", { warehouse: elsewhere.warehouse })
      : t("returnList.noAct.noWarehouse", { seller: teamName(order.teamId) });
  }

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  function clearFilters() {
    refilter(() => {
      setSearch("");
      setRange(ALL_DATES);
      setDateField("waiting");
      setSellerId(0n);
      setMarketplace(Marketplace.UNSPECIFIED);
      setCourier(0n);
    });
  }

  // THE FILTER PANEL'S DRAFT, as the order list's (retur-filters-are-the-order-lists): on a desktop the panel's chips
  // change this, not the list — Terapkan applies it, Reset empties it, and opening the panel copies what is applied into it.
  const [draft, setDraft] = useState<FoldedFilters>(NO_FOLDED);
  const seedDraft = () => setDraft({ marketplace, courier });
  const applyDraft = () =>
    refilter(() => {
      setMarketplace(draft.marketplace);
      setCourier(draft.courier);
    });

  // WHAT THE PANEL IS NARROWING, NAMED (active-filters-are-a-line-of-chips-under-the-strip) — only the panel's two, each a
  // chip with an × that sets it back at once. The search, the date and the team show what they hold themselves.
  const group = (key: string) => t(`warehouseOrders.filter.group.${key}`);
  const pickedCourier = couriers.find((c) => c.id === courier);
  const applied: AppliedFilter[] = [
    // On a phone the team and the date are in the sheet too, so the line under the search names them as well.
    ...(mobile && sellerId > 0n
      ? [{ id: "team", group: t("returnList.col.seller"), label: teamName(sellerId), onRemove: () => refilter(() => setSellerId(0n)) }]
      : []),
    ...(mobile && !isAllDates(range)
      ? [
          {
            id: "date",
            group: t(`returnList.tab.${dateField}`),
            label: dateRangeLabel(range, t, i18n.language),
            onRemove: () => refilter(() => setRange(ALL_DATES)),
          },
        ]
      : []),
    ...(marketplace !== Marketplace.UNSPECIFIED
      ? [
          {
            id: "marketplace",
            group: group("marketplace"),
            label: marketplaceLabel(marketplace),
            leading: <BrandLogo marketplace={marketplace} />,
            onRemove: () => refilter(() => setMarketplace(Marketplace.UNSPECIFIED)),
          },
        ]
      : []),
    ...(courier > 0n
      ? [
          {
            id: "courier",
            group: group("courier"),
            label: pickedCourier?.name ?? `#${courier}`,
            leading: pickedCourier ? <BrandLogo courier={pickedCourier.code} /> : undefined,
            onRemove: () => refilter(() => setCourier(0n)),
          },
        ]
      : []),
  ];

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("returnList.title")}</Heading>
        <Text color="fg.muted">{t("returns.selectTeam")}</Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("returnList.title")}</Heading>
        <Text color="fg.muted" data-testid="returns-not-warehouse">
          {t("returns.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  const showAccepted = activeTab.id !== "waiting";
  // An accepted return has no step left, and a monitor takes none.
  const showActions = mayWrite && activeTab.id !== "accepted";

  return (
    <Stack gap="section" animationStyle="enter" data-testid="return-list-page">
      {/* THE PAGE NAMES ITSELF (the-desktop-shell-has-no-top-bar) and no team — the switcher does. Receive a Return is the
          crew's way in for a parcel at the door (search, force if needed, accept), through HeaderActions: a full-size button
          on a desktop (retur-header-actions-are-full-size), an icon on a phone (a-phone-header-action-is-an-icon). */}
      <Flex align="flex-start" justify="space-between" gap="card" data-testid="return-list-header">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("returnList.title")}</Heading>
          {/* On a phone one line — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={mobile}>
            {t(mobile ? "returnList.subtitleShort" : "returnList.subtitle")}
          </Text>
        </Stack>
        <HeaderActions
          menuLabel={t("orders.actions")}
          menuTestId="return-list-actions"
          actions={[
            mayWrite && {
              id: "receive",
              label: t("picking.action.receiveReturn"),
              icon: PackageOpen,
              primary: true,
              testId: "return-list-receive",
              onClick: () => setReceiving(true),
            },
          ]}
        />
      </Flex>

      {/* WHAT RETUR CANNOT DO YET (features/pending) — the folded strip; each part's ⚠ sits on its control. */}
      <NotImplementedSummary list={RETURNS_PENDING} />

      <Stack gap="1.5">
        <SummaryStrip testId="return-list-summary">
          <SummaryCard
            emphasis
            large
            small={mobile}
            icon={Undo2}
            label={t("returnList.stat.waiting")}
            value={waitingCount?.toString() ?? "—"}
            unit={t("returnList.stat.unit")}
            note={t("returnList.stat.waitingNote")}
            testId="return-list-stat-waiting"
          />
          <SummaryCard
            large
            small={mobile}
            icon={Clock}
            tone={lateCount ? "error" : undefined}
            label={t("returnList.stat.late")}
            value={lateCount?.toString() ?? "—"}
            unit={t("returnList.stat.unit")}
            note={t("returnList.stat.lateNote")}
            testId="return-list-stat-late"
          />
        </SummaryStrip>
        <Flex align="center" gap="1.5" color="fg.muted" data-testid="return-list-summary-caption">
          <Icon as={Info} boxSize="3.5" flexShrink={0} />
          <Text fontSize="xs">{t("warehouseOrders.stat.caption")}</Text>
        </Flex>
      </Stack>

      {/* THE CREW'S FILTERS, laid out as the warehouse order list's (retur-filters-are-the-order-lists): the search fills
          the strip, then the team, the date, and the Filter panel holding marketplace and courier. The date window reads
          when the return started waiting, or was accepted, and its trigger says which. A phone keeps its sheet
          (a-phone-filters-from-a-sheet). */}
      <FilterBar active={filtered} count={filterCount} applied={applied} testId="return-list-filters" onClear={clearFilters}>
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("returnList.searchPlaceholder")}
          testId="return-list-search"
          fill
        />
        <FilterField w="15rem" testId="return-list-team-filter">
          <TeamSelect
            icon={Users}
            teamType={TeamType.SELLING}
            value={sellerId > 0n ? sellerId : undefined}
            placeholder={t("warehouseOrders.filter.team")}
            showType={false}
            optionCode
            onChange={(id) => refilter(() => setSellerId(id))}
          />
        </FilterField>
        <FilterField w="auto">
          <DateRangePicker
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={[
              { value: "waiting", label: t("returnList.col.asked") },
              {
                value: "accepted",
                label: t("returnList.col.accepted"),
                mark: <NotImplemented list={RETURNS_PENDING} id="acceptedDate" />,
              },
            ]}
            field={dateField}
            onFieldChange={(v) => refilter(() => setDateField(v))}
            sheetOnPhone
            testId="return-list-date"
          />
        </FilterField>
        <FilterMore count={moreCount} onOpen={seedDraft} onApply={applyDraft} onReset={() => setDraft(NO_FOLDED)}>
          {mobile ? (
            // A PHONE'S SHEET — the pickers, each applied as it changes (a-phone-filters-from-a-sheet).
            <>
              <FilterField w="15rem" testId="return-list-marketplace-filter">
                <MarketplaceSelect
                  icon={Store}
                  value={marketplace}
                  placeholder={t("orders.marketplaceAll")}
                  onChange={(m) => refilter(() => setMarketplace(m))}
                />
              </FilterField>
              <FilterField w="15rem" testId="return-list-courier-filter">
                <ShipmentChannelSelect
                  icon={Truck}
                  value={courier}
                  placeholder={t("warehouseOrders.filter.courier")}
                  onChange={(channelId) => refilter(() => setCourier(channelId))}
                />
              </FilterField>
            </>
          ) : (
            // A DESKTOP'S PANEL — every option a chip, one click; the pick is the draft until Terapkan.
            <>
              <FilterGroup label={group("marketplace")} testId="return-list-marketplace-filter">
                <FilterChips
                  value={draft.marketplace}
                  all={Marketplace.UNSPECIFIED}
                  allLabel={t("common.all")}
                  options={MARKETPLACES.map((m) => ({
                    value: m,
                    label: marketplaceLabel(m),
                    leading: <BrandLogo marketplace={m} />,
                  }))}
                  ariaLabel={group("marketplace")}
                  onChange={(m) => setDraft((d) => ({ ...d, marketplace: m }))}
                  testId="return-list-marketplace-chip"
                />
              </FilterGroup>
              <FilterGroup label={group("courier")} testId="return-list-courier-filter">
                <FilterChips
                  value={draft.courier.toString()}
                  all="0"
                  allLabel={t("common.all")}
                  options={couriers.map((c) => ({
                    value: c.id.toString(),
                    label: c.name,
                    leading: <BrandLogo courier={c.code} />,
                  }))}
                  ariaLabel={group("courier")}
                  onChange={(id) => setDraft((d) => ({ ...d, courier: BigInt(id) }))}
                  testId="return-list-courier-chip"
                />
              </FilterGroup>
            </>
          )}
        </FilterMore>
      </FilterBar>

      {/* THE STATE IS THE TAB — waiting first, the work. Pills on a phone, a tab row on a desktop, no count on either: the
          cards count. */}
      {mobile ? (
        <SectionNav
          compact
          wrap
          select
          sections={STATE_TABS.map((item) => ({ key: item.id, label: t(item.labelKey), icon: item.icon }))}
          ariaLabel={t("returnList.tab.nav")}
          active={activeTab.id}
          onSelect={pickTab}
          testIdOf={(id) => `return-list-tab-${id}`}
        />
      ) : (
        <Tabs.Root value={tab} onValueChange={(e) => pickTab(e.value)}>
          <Tabs.List overflowX="auto" overflowY="hidden" css={{ scrollbarWidth: "none" }}>
            {STATE_TABS.map((item) => (
              <Tabs.Trigger key={item.id} value={item.id} flexShrink="0" whiteSpace="nowrap" data-testid={`return-list-tab-${item.id}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
            <Tabs.Indicator />
          </Tabs.List>
        </Tabs.Root>
      )}

      <Stack gap="card">
        {loading ? (
          <ListSkeleton testId="return-list-loading" />
        ) : (
          <RefreshOverlay busy={query.isFetching && !query.isPending}>
            {mobile ? (
              <Stack gap="3" data-testid="return-list-blocks">
                {/* A card draws no button: held, it opens its acts — so the line says so, where a card has one. */}
                {orders.some(acceptsHere) && <HoldHint testId="return-list-hold-hint" />}
                {orders.map((order) => (
                  <ReturnBlock
                    key={String(order.id)}
                    order={order}
                    team={teamName(order.teamId)}
                    products={productsOf(order.id)}
                    goesTo={goesTo(order)}
                    onAccept={acceptsHere(order) ? () => openAccept(order.id) : undefined}
                    noAct={noActOf(order)}
                    late={isLate(order)}
                    term={settledSearch}
                    onOpen={() => openRow(order)}
                  />
                ))}
              </Stack>
            ) : (
              orders.length > 0 && (
                <Box overflowX="auto" w="full" maxW="full" minW="0">
                  <Table.Root size="sm" data-testid="return-list-table">
                    <Table.Header>
                      <Table.Row>
                        {/* The number's heading is spoken, not drawn, as every list's. */}
                        <Table.ColumnHeader aria-label={t("returnList.col.order")} />
                        <Table.ColumnHeader>{t("returnList.col.seller")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("orders.shipping")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("returnList.col.orderId")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("orders.customer")}</Table.ColumnHeader>
                        <Table.ColumnHeader>
                          <Flex align="center" gap="1.5">
                            {t("productLines.title")}
                            <NotImplemented list={RETURNS_PENDING} id="lines" />
                          </Flex>
                        </Table.ColumnHeader>
                        <Table.ColumnHeader>
                          <Flex align="center" gap="1.5">
                            {t("picking.table.status")}
                            {/* Only where an accepted return can be in the list. */}
                            {showAccepted && <NotImplemented list={RETURNS_PENDING} id="count" />}
                          </Flex>
                        </Table.ColumnHeader>
                        <Table.ColumnHeader>{t("returnList.col.asked")}</Table.ColumnHeader>
                        {showAccepted && <Table.ColumnHeader>{t("returnList.col.accepted")}</Table.ColumnHeader>}
                        {showActions && <Table.ColumnHeader textAlign="end">{t("orders.actions")}</Table.ColumnHeader>}
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {orders.map((order) => {
                        const id = order.id.toString();
                        const sellerCode = names?.[order.teamId.toString()]?.teamCode;
                        const resi = order.receiptCode.trim();
                        const ref = order.orderExternalRefId.trim();
                        const late = isLate(order);

                        return (
                          <Table.Row
                            key={id}
                            {...ROW_OPENS}
                            // Past a week of waiting the row is pale red, a step darker under the pointer, as a late order's.
                            {...(late ? { bg: "error.subtle", _hover: { "& > td": { bg: "error.muted" } } } : {})}
                            data-late={late || undefined}
                            onClick={() => openRow(order)}
                            data-testid={`return-list-row-${id}`}
                          >
                            <Table.Cell>
                              <Span fontWeight="medium" whiteSpace="nowrap" data-testid={`return-list-order-${id}`}>
                                <ReturnNumber id={order.id} term={settledSearch} />
                              </Span>
                            </Table.Cell>
                            <Table.Cell minW="6.375rem" maxW="11rem" data-testid={`return-list-seller-${id}`}>
                              <Stack gap="1" align="start" minW="0">
                                <Span lineClamp={1}>{teamName(order.teamId)}</Span>
                                {sellerCode && (
                                  <Badge colorPalette="gray" variant="subtle" data-testid={`return-list-seller-code-${id}`}>
                                    {sellerCode}
                                  </Badge>
                                )}
                              </Stack>
                            </Table.Cell>
                            <Table.Cell>
                              <Stack gap="0" align="start" minW="0">
                                {order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : <Nothing />}
                                {resi !== "" && (
                                  <CopyText value={resi} mono maxW="10rem" highlight={settledSearch} testId={`return-list-receipt-${id}`} />
                                )}
                              </Stack>
                            </Table.Cell>
                            {/* Under the order id, where the parcel goes when it is not here. */}
                            <Table.Cell maxW="13rem">
                              <Stack gap="1" align="start" minW="0">
                                {ref === "" ? (
                                  <Nothing />
                                ) : (
                                  <CopyText value={ref} fontSize="0.8125rem" maxW="10rem" highlight={settledSearch} testId={`return-list-ref-${id}`} />
                                )}
                                <ReturnGoesTo order={order} goesTo={goesTo(order)} />
                              </Stack>
                            </Table.Cell>
                            <Table.Cell maxW="14rem">
                              <Stack gap="0" minW="0">
                                <Span lineClamp={1} title={order.customerName} data-testid={`return-list-customer-${id}`}>
                                  {order.customerName ? <SearchMark text={order.customerName} term={settledSearch} /> : "—"}
                                </Span>
                                {order.customerPhone && (
                                  <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={`return-list-phone-${id}`}>
                                    <SearchMark text={order.customerPhone} term={settledSearch} />
                                  </Span>
                                )}
                              </Stack>
                            </Table.Cell>
                            <Table.Cell>
                              <ReturnItemsCell order={order} products={productsOf(order.id)} picturesFor={current.teamId} />
                            </Table.Cell>
                            <Table.Cell>
                              <ReturnStateBadge order={order} />
                            </Table.Cell>
                            <Table.Cell>
                              <ReturnDateCell unix={order.dateEnteredAtUnix} late={late} testId={`return-list-asked-${id}`} />
                            </Table.Cell>
                            {showAccepted && (
                              <Table.Cell>
                                {order.status === OrderStatus.RETURN_COMPLETED ? (
                                  <ReturnDateCell unix={order.statusAtUnix} testId={`return-list-accepted-${id}`} />
                                ) : (
                                  <Nothing />
                                )}
                              </Table.Cell>
                            )}
                            {showActions && (
                              <Table.Cell textAlign="end">
                                {acceptsHere(order) && <ReturnAcceptButton order={order} onAccept={() => openAccept(order.id)} />}
                              </Table.Cell>
                            )}
                          </Table.Row>
                        );
                      })}
                    </Table.Body>
                  </Table.Root>
                </Box>
              )
            )}
          </RefreshOverlay>
        )}

        {/* WHICH EMPTINESS (an-empty-list-shows-a-hint): a filter that matches nothing clears from here; an empty tab says
            what fills it. */}
        {!loading && orders.length === 0 && (
          <EmptyHint
            icon={filtered ? SearchX : Undo2}
            title={
              filtered
                ? t("orders.noOrdersMatching")
                : activeTab.id === "waiting"
                  ? t("returnList.empty.waiting")
                  : activeTab.id === "accepted"
                    ? t("returnList.empty.accepted")
                    : t("warehouseOrders.emptyReturns")
            }
            description={filtered ? t("emptyHint.noMatch") : t("returnList.empty.hint")}
            action={
              filtered ? (
                <Button variant="outline" colorPalette="gray" data-testid="return-list-empty-clear" onClick={clearFilters}>
                  {t("orders.clearFilters")}
                </Button>
              ) : undefined
            }
            testId="return-list-empty"
          />
        )}

        {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen (every-list-pages-with-the-growing-pager). */}
        {!loading && (
          <GrowingPager
            page={page}
            onPageChange={setPage}
            hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
            resetKey={[tab, filterKey, pageSize].join("|")}
            pageSize={pageSize}
            pageSizeOptions={PAGE_SIZE_OPTIONS}
            onPageSizeChange={(n) => {
              setPageSize(n);
              setPage(1);
            }}
            testId="return-list-pager"
          />
        )}
      </Stack>

      {mayWrite && <ReceiveReturnDialog open={receiving} onOpenChange={setReceiving} warehouseId={current.teamId} />}
    </Stack>
  );
}
