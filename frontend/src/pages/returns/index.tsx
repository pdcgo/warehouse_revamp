import { useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Heading, Spacer, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { PackageOpen, SearchX, Undo2 } from "lucide-react";

import { HeaderActions } from "../../components/chrome/HeaderActions";
import { type AppliedFilter, FilterBar, FilterField, FilterMore, FilterSearch } from "../../components/chrome/FilterBar";
import { FilterChips } from "../../components/chrome/FilterChips";
import { FilterGroup } from "../../components/chrome/FilterPanel";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { ALL_DATES, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { TeamItem } from "../../components/entity/TeamItem";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { AwbCell, DateAgoCell, ShopRefCell } from "../../features/orders/OrderRowCells";
import type { OrderFilters } from "../../features/orders/queries";
import { useOrders, useOrderStat } from "../../features/orders/queries";
import { ReceiveReturnDialog } from "../../features/orders/ReceiveReturnDialog";
import { useOpenReturnAccept } from "../../features/orders/returnAccept";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { summariseOrderStat } from "../../features/orders/stat";
import { NO_SHOPS, useShopsByIds } from "../../features/shops/queries";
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
import { useDebounced } from "../../lib/useDebounced";
import { dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import { ReturnAcceptButton, ReturnBlock, ReturnStateCell, type ReturnElsewhere } from "./components/ReturnRow";
import { RETURNS_PENDING } from "./pending";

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
//   OrderStat(team_id, the same filter)                                    → the tabs' counts (return, return_completed)
//
// THE SCOPE IS THE SERVER'S (`orderReaders`, selling_v1/order_list.go): the orders this warehouse SHIPS and — for a return
// only — those of the selling teams whose configured return warehouse it is (a-return-may-land-in-another-warehouse).
// With the two return statuses that is exactly *shipped from here or returning here*. A return that never arrives goes
// `lost` (a-return-that-never-arrives-goes-lost) and leaves this list. No money (a-warehouse-sees-no-seller-money).
//
// WHERE A ROW GOES:
//   waiting  → the accept page (the-return-accept-page-is-accepted), carrying the list's address so its Back and its
//              Accept come back to the same narrowed list; a return addressed elsewhere opens it too, and the page says
//              where it goes
//   accepted → the order's page (`/warehouse-orders/:id/detail`), where the accept's note names what was broken or missing
//   a monitor (no writes) → the order's page always: the accept page is a write, turned away at its door

type StateTab = "waiting" | "accepted" | "all";

const STATE_TABS: { id: StateTab; labelKey: string; statuses: OrderStatus[] }[] = [
  { id: "waiting", labelKey: "returnList.tab.waiting", statuses: [OrderStatus.RETURN] },
  { id: "accepted", labelKey: "returnList.tab.accepted", statuses: [OrderStatus.RETURN_COMPLETED] },
  { id: "all", labelKey: "returnList.tab.all", statuses: [OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED] },
];

const TAB_CODEC = oneOfCodec(STATE_TABS.map((tab) => tab.id));

// WHICH DATE THE WINDOW READS, named as the tabs (owner: "Diminta itu lebih cocok diproses dan ada tipe diterima", then
// "atau sesuai tab saja, menjadi menunggu", retur-dates-follow-the-tabs): Menunggu — the day the order first entered
// `return` (it was *Diminta*), the default — or Diterima, the day it was accepted. ⚠ Diterima is not read yet (RETURNS_PENDING acceptedDate): picked, the
// window is left out.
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
  const { t } = useTranslation();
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

  const debouncedSearch = useDebounced(search.trim());
  // ONE filter for the list and the counts, so a tab's number describes the rows under it.
  const filters: OrderFilters = useMemo(() => {
    // ⚠ With Diterima picked the window is thrown away (RETURNS_PENDING acceptedDate) — never read against Menunggu
    // under a trigger that says Diterima.
    const { fromUnix, toUnix } = resolveRange(dateField === "accepted" ? ALL_DATES : range);
    return {
      search: debouncedSearch,
      shopId: 0n,
      fromUnix,
      toUnix,
      sellerTeamId: sellerId,
      marketplace,
      shipmentChannelId: courier,
      // ALWAYS when the order entered `return`: it fills the row's Menunggu date, and the window reads it.
      dateField: OrderDateField.ENTERED_RETURN,
    };
  }, [debouncedSearch, range, dateField, sellerId, marketplace, courier]);
  const filterKey = [debouncedSearch, JSON.stringify(range), dateField, sellerId, marketplace, courier].join("|");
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
  // OrderStat — the tabs' counts, over the filters but never the tab.
  const statQuery = useOrderStat({ teamId: warehouseId, filters });
  const stat = statQuery.data ? summariseOrderStat(statQuery.data) : undefined;

  const orders = query.data?.orders ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending && warehouseId !== undefined;
  const shopNames = useShopsByIds({ shopIds: orders.map((order) => order.shopId) }).data ?? NO_SHOPS;
  // The sellers and the return warehouses the page names, in one TeamByIds.
  const names = useTeamsByIds({ ids: orders.flatMap((order) => [order.teamId, order.returnWarehouseId]) }).data;
  const teamName = (id: bigint) => names?.[id.toString()]?.name ?? (id > 0n ? `#${id}` : "");

  function tabCount(item: (typeof STATE_TABS)[number]): number | undefined {
    if (!stat) return undefined;
    return item.statuses.reduce((n, s) => n + stat.count(s), 0);
  }

  // EVERY ROW OPENS THE RETURN'S OWN PAGE, `/inventories/returns/:id` (owner: *"klik di tabel buka detail, terima cuma dari
  // button"*, *"buat routenya sendiri di /inventories/returns/:id"* — a-retur-row-opens-the-order-terima-is-its-button,
  // a-return-has-its-own-address) — a waiting one too. The accept page is reached only by a button: the row's Terima,
  // the return page's Terima Retur, the header's Receive a Return.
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
  const acceptsHere = (order: Order) =>
    mayWrite && order.status === OrderStatus.RETURN && warehouseId !== undefined && order.returnWarehouseId === warehouseId;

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

  return (
    <Stack gap="section" animationStyle="enter" data-testid="return-list-page">
      {/* ONE HEADER ROW (the-phone-header-is-one-row): the title, the team, and Receive a Return — the crew's way in for a
          parcel at the door (search, force if needed, accept). Through HeaderActions, as every page header: a full-size
          button on a desktop, not a small one (owner: "button action di atas, retur tidak small",
          retur-header-actions-are-full-size), an icon on a phone (a-phone-header-action-is-an-icon). */}
      <Flex align="center" gap="card" wrap={mobile ? "nowrap" : "wrap"} data-testid="return-list-header">
        <Heading size="md" flexShrink={0}>
          {t("returnList.title")}
        </Heading>
        <Badge colorPalette="brand" truncate minW="0">
          {current.teamName}
        </Badge>
        <Spacer />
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

      {/* THE CREW'S FILTERS, laid out as the warehouse order list's (owner: "marketplace dan jasa kirim kaya order, masuk
          filter panel, tombol resetnya ada, dan searchnya panjang", retur-filters-are-the-order-lists): the search fills
          the strip, the date and the team stay in it, marketplace and courier fold behind one Filter button — chips,
          applied on Terapkan, named under the strip — and Reset is there from the start. The date window reads when the
          return started waiting — or was accepted, retur-dates-follow-the-tabs — and the trigger says which. A phone
          keeps its sheet of pickers (a-phone-filters-from-a-sheet). */}
      <FilterBar active={filtered} count={filterCount} applied={applied} testId="return-list-filters" onClear={clearFilters}>
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("returnList.searchPlaceholder")}
          testId="return-list-search"
          fill
        />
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
            testId="return-list-date"
          />
        </FilterField>
        <FilterField w="15rem" testId="return-list-team-filter">
          <TeamSelect
            teamType={TeamType.SELLING}
            value={sellerId > 0n ? sellerId : undefined}
            placeholder={t("warehouseOrders.filter.team")}
            showType={false}
            onChange={(id) => refilter(() => setSellerId(id))}
          />
        </FilterField>
        <FilterMore count={moreCount} onOpen={seedDraft} onApply={applyDraft} onReset={() => setDraft(NO_FOLDED)}>
          {mobile ? (
            // A PHONE'S SHEET — the pickers, each applied as it changes (a-phone-filters-from-a-sheet).
            <>
              <FilterField w="15rem" testId="return-list-marketplace-filter">
                <MarketplaceSelect
                  value={marketplace}
                  placeholder={t("orders.marketplaceAll")}
                  onChange={(m) => refilter(() => setMarketplace(m))}
                />
              </FilterField>
              <FilterField w="15rem" testId="return-list-courier-filter">
                <ShipmentChannelSelect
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

      {/* THE STATE IS THE TAB — waiting first, the work; each counted over the filters. */}
      <Tabs.Root
        value={tab}
        onValueChange={(e) => {
          setTab(e.value as StateTab);
          setPage(1);
        }}
      >
        <Tabs.List overflowX="auto" overflowY="hidden" css={{ scrollbarWidth: "none" }}>
          {STATE_TABS.map((item) => {
            const count = tabCount(item);

            return (
              <Tabs.Trigger
                key={item.id}
                value={item.id}
                flexShrink="0"
                whiteSpace="nowrap"
                data-testid={`return-list-tab-${item.id}`}
              >
                {t(item.labelKey)}
                {count !== undefined && (
                  <Badge size="xs" variant="subtle" data-testid={`return-list-tab-count-${item.id}`}>
                    {count}
                  </Badge>
                )}
              </Tabs.Trigger>
            );
          })}
          <Tabs.Indicator />
        </Tabs.List>
      </Tabs.Root>

      <Stack gap="card">
        {loading ? (
          <ListSkeleton testId="return-list-loading" />
        ) : (
          <RefreshOverlay busy={query.isFetching && !query.isPending}>
            {mobile ? (
              <Stack gap="2" data-testid="return-list-blocks">
                {orders.map((order) => (
                  <ReturnBlock
                    key={String(order.id)}
                    order={order}
                    team={teamName(order.teamId)}
                    shops={shopNames}
                    goesTo={goesTo(order)}
                    accept={acceptsHere(order) ? <ReturnAcceptButton order={order} onAccept={() => openAccept(order.id)} /> : undefined}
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
                        <Table.ColumnHeader>{t("returnList.col.order")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("returnList.col.seller")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseOrders.col.shop")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseOrders.col.awb")}</Table.ColumnHeader>
                        <Table.ColumnHeader textAlign="end">{t("orders.qty")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("picking.table.status")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("returnList.col.asked")}</Table.ColumnHeader>
                        {showAccepted && <Table.ColumnHeader>{t("returnList.col.accepted")}</Table.ColumnHeader>}
                        <Table.ColumnHeader w="1" />
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {orders.map((order) => {
                        const shop = shopNames.get(order.shopId.toString());

                        return (
                          <Table.Row
                            key={String(order.id)}
                            cursor="pointer"
                            onClick={() => openRow(order)}
                            data-testid={`return-list-row-${order.id}`}
                          >
                            <Table.Cell>
                              <Stack gap="0.5" minW="0">
                                <Text fontWeight="bold" whiteSpace="nowrap" data-testid={`return-list-order-${order.id}`}>
                                  #{order.id.toString()}
                                </Text>
                                <Text fontSize="xs" color="fg.muted" lineClamp={1}>
                                  {order.customerName || "—"}
                                </Text>
                              </Stack>
                            </Table.Cell>
                            <Table.Cell data-testid={`return-list-seller-${order.id}`}>
                              <TeamItem
                                size="xs"
                                team={{ teamName: teamName(order.teamId), teamType: TeamType.SELLING, teamId: order.teamId }}
                              />
                            </Table.Cell>
                            <Table.Cell>
                              <ShopRefCell shop={shop} orderRefId={order.orderExternalRefId} />
                            </Table.Cell>
                            <Table.Cell>
                              <AwbCell channelId={order.shipmentChannelId} code={order.receiptCode} />
                            </Table.Cell>
                            <Table.Cell textAlign="end" data-testid={`return-list-qty-${order.id}`}>
                              {Number(order.itemQuantity)}
                            </Table.Cell>
                            <Table.Cell>
                              <ReturnStateCell order={order} goesTo={goesTo(order)} />
                            </Table.Cell>
                            <Table.Cell>
                              <DateAgoCell unix={order.dateEnteredAtUnix} testId={`return-list-asked-${order.id}`} />
                            </Table.Cell>
                            {showAccepted && (
                              <Table.Cell>
                                {order.status === OrderStatus.RETURN_COMPLETED ? (
                                  <DateAgoCell unix={order.statusAtUnix} testId={`return-list-accepted-${order.id}`} />
                                ) : (
                                  <Text color="fg.subtle">—</Text>
                                )}
                              </Table.Cell>
                            )}
                            <Table.Cell textAlign="end" onClick={(e) => e.stopPropagation()}>
                              {acceptsHere(order) && <ReturnAcceptButton order={order} onAccept={() => openAccept(order.id)} />}
                            </Table.Cell>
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
                <Button size="xs" variant="outline" data-testid="return-list-empty-clear" onClick={clearFilters}>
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
