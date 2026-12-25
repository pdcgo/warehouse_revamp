import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Box, Button, Collapsible, Flex, HStack, Heading, Icon, Skeleton, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import { ArrowLeftRight, ArrowRight, Info, List, Plus, Pointer, SearchX, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { WarehouseTransferStatus } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useWarehouseTransfers } from "../../features/warehouseTransfer/queries";
import { transferSummaryOf, type TransferSummaryData } from "../../features/warehouseTransfer/sellingStat";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { TRANSFER_STATUS_TABS, TRANSFER_TAB_ICON, transferTab } from "../../features/warehouseTransfer/statusTabs";
import { TRANSFER_PATH } from "../../features/warehouseTransfer/summary";
import { TransferItemsCell } from "../../features/warehouseTransfer/TransferItemsCell";
import { TransferProblemBadges } from "../../features/warehouseTransfer/TransferProblemBadges";
import { SellingTransferRowMenu, SellingTransferRowMenuDots } from "../../features/warehouseTransfer/SellingTransferActions";
import { useIsMobile } from "../../layouts/shell";
import { SellingTransferBlock } from "./components/SellingTransferBlock";
import { TransferSummary } from "./components/TransferSummary";
import { WAREHOUSE_TRANSFER_SELLING_PENDING } from "./pending";
import { CompactActions } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import { SearchMark } from "../../components/chrome/SearchMark";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import type { AppliedFilter } from "../../components/chrome/FilterBar";
import { ALL_DATES, DateRangePicker, dateRangeLabel, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { RootTeamBadge } from "../../components/entity/ActorName";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { personName } from "../../lib/users";
import { dateRangeCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The status tab as the URL carries it — only a tab this list offers is read back.
const STATUS_CODEC = oneOfCodec(TRANSFER_STATUS_TABS.map((item) => item.value));

// WarehouseTransferSellingPage — THE TEAM'S OWN TRANSFERS: stock it is moving between the warehouses that hold it
// (the-team-opens-the-sender-ships-the-receiver-accepts). It answers "where is my stock going, and has it got there":
//
//   - the ROUTE leads — from where to where, each warehouse its name over its code;
//   - the VALUE is the goods moved, filled by the system from A's batches (the-system-fills-a-transfers-prices), and
//     the shipping cost has a column of its own beside it, never inside (a-transfer-has-the-restocks-two-costs);
//   - units broken or missing at B are badged under the status — the loss is the team's
//     (the-selling-team-bears-broken-missing-and-lost);
//   - each row's ⋯ (a phone card HELD) offers what the status allows — no button: the next step is the warehouses'
//     (#208; SellingTransferActions holds the matrix).
//
// THE SELLING RESTOCK LIST'S SHAPE — the team's two lists of stock on the move read alike:
//
//   Transfer Stok                                                                       [+ Transfer Baru]
//   Stok tim ini yang dipindah antar gudang: …
//   [⌕ Cari …                                        ] [⌂ Semua gudang ⌄] [📅 Semua tanggal] [↺ Reset]
//   Semua Status · Dibuat · Selesai Diproses · Dikirim · Tiba · Diterima · Hilang · Dibatalkan        [▥ Statistik ⌄]
//   [Total 12 transfer] [Dibuat 2 transfer] …          ← the Statistik panel, shut on every visit (TransferSummary)
//   #603  Gudang Pusat → Gudang Cabang  [JNE]    3 produk · 64 pcs  1.250.000  18.000  [Diterima]  10 Nov 08:47  12 Nov 09:10  ⋯
//         [WH-01]        [WH-02]        JNE77…   SKU… +2 lainnya                       [kurang 2]  oleh Ani      oleh Budi
//
// EVERY FILTER IS SERVER-SIDE — the list is paginated, so a client-side filter would narrow one page and lie in the
// pager.
export function WarehouseTransferSellingPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  // A PHONE GETS ITS OWN ARRANGEMENT (the-transfer-lists-read-as-blocks-on-a-phone) — below `md`, a JS breakpoint, never
  // CSS hiding: the title row with its ＋, the filters a sheet, the statuses pills, a card per transfer.
  const phone = useIsMobile();

  // THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a
  // transfer, opens the same narrowed list. The page number stays on screen only.
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [warehouseFilter, setWarehouseFilter] = useUrlState("warehouse", 0n, idCodec);
  // When it was opened — every date from the start.
  const [range, setRange] = useUrlState<DateRange>("range", ALL_DATES, dateRangeCodec);
  // The Statistik panel — shut on every visit, page state only; its figures are read only while it is open.
  const [statsOpen, setStatsOpen] = useState(false);
  // Typed, then settled — the search box settles a word itself (SettledSearch, #500), so a key draws the box alone.
  const term = search.trim();
  const { fromUnix, toUnix } = resolveRange(range);

  const teamId = current?.teamId;
  const activeTab = transferTab(tab);
  const writable = current ? canWrite(current) : false;

  const query = useWarehouseTransfers({
    teamId,
    status: activeTab.status,
    warehouseId: warehouseFilter,
    q: term,
    fromUnix,
    toUnix,
    page,
    pageSize,
  });

  const transfers = query.data?.transfers ?? [];
  // The statistics count the rows on THIS page — the page the list shows, under every filter it follows — a pile per
  // status, the tab picks one. A count over the whole filter waits for a read of its own (./pending.ts).
  const stat = useMemo(() => (query.data ? transferSummaryOf(query.data.transfers) : undefined), [query.data]);
  const actors = query.data?.actors;
  const teams = useTeamsByIds({ ids: [...transfers.flatMap((r) => [r.fromWarehouseId, r.toWarehouseId]), warehouseFilter] });
  const couriers = useShipmentChannelsByIds(transfers.map((r) => r.shipmentId));

  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const filterCount = (search !== "" ? 1 : 0) + (warehouseFilter > 0n ? 1 : 0) + (isAllDates(range) ? 0 : 1);

  // Any filter change restarts at page 1 — the page number belongs to the old question.
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // Every filter back to its start — the strip's Reset and a no-match hint's, one function. The tab stays.
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setWarehouseFilter(0n);
      setRange(ALL_DATES);
    });

  const warehouseName = (id: bigint) =>
    teams.data?.[id.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: id.toString() });

  // A warehouse on a row: its name, and its code under it as a badge.
  const warehouseCell = (id: bigint, testId: string) => {
    const code = teams.data?.[id.toString()]?.teamCode;

    return (
      <Stack gap="1" align="start">
        <Span data-testid={testId}>{warehouseName(id)}</Span>
        {code && (
          <Badge colorPalette="gray" variant="subtle" data-testid={`${testId}-code`}>
            {code}
          </Badge>
        )}
      </Stack>
    );
  };

  function actorLabel(id: bigint): string {
    if (id === 0n) return "";
    const user = actors?.get(id.toString());

    return personName(user, t("warehouseTransfer.table.userRef", { id: id.toString() }));
  }

  // The sheet's filters that narrow the list, named under a phone's search — each with its own ×.
  const applied: AppliedFilter[] = [
    ...(warehouseFilter > 0n
      ? [
          {
            id: "warehouse",
            group: t("warehouseTransfer.table.warehouse"),
            label: warehouseName(warehouseFilter),
            onRemove: () => refilter(() => setWarehouseFilter(0n)),
          },
        ]
      : []),
    ...(isAllDates(range)
      ? []
      : [
          {
            id: "date",
            group: t("warehouseTransfer.table.created"),
            label: dateRangeLabel(range, t, i18n.language),
            onRemove: () => refilter(() => setRange(ALL_DATES)),
          },
        ]),
  ];

  // A DATE CELL — short, with its time; who did it small under it, the "by Root team" badge after a name Root acted
  // for (an-override-shows-a-platform-badge). A dash until it happens.
  function whenCell(unix: bigint, userId: bigint, testId: string, byTestId: string, override = false) {
    if (unix <= 0n)
      return (
        <Span color="fg.muted" data-testid={testId}>
          —
        </Span>
      );
    const by = actorLabel(userId);

    return (
      <Stack gap="0" title={formatUnixDateTimeShortHover(unix)} data-testid={testId}>
        <Span fontSize="xs" whiteSpace="nowrap">
          {formatUnixDateTimeShort(unix)}
        </Span>
        {by && (
          // A long name is cut, never the badge after it.
          <Flex align="center" gap="1.5" minW="0" maxW="14rem" fontSize="xs" color="fg.muted" data-testid={byTestId}>
            <Span truncate>{t("warehouseTransfer.table.by", { name: by })}</Span>
            {override && <RootTeamBadge size="xs" flexShrink={0} />}
          </Flex>
        )}
      </Stack>
    );
  }

  // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint), on both shells, where the rows would be. Nothing matches —
  // on any tab, All too: clear the filters (the strip's Reset and the hint's are one function); an empty tab: which
  // status has none; nothing yet: open one.
  function emptyHint() {
    if (filterCount > 0) {
      return (
        <EmptyHint
          icon={SearchX}
          title={t("warehouseTransfer.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" data-testid="transfers-empty-clear" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="transfers-empty"
        />
      );
    }

    const wholeList = activeTab.status === WarehouseTransferStatus.UNSPECIFIED;

    return (
      <EmptyHint
        icon={ArrowLeftRight}
        title={
          wholeList
            ? t("warehouseTransfer.empty")
            : t("warehouseTransfer.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
        }
        description={wholeList ? t("warehouseTransfer.emptyHint") : undefined}
        action={
          wholeList && writable ? (
            <Button
              colorPalette="brand"
              data-testid="open-create-transfer-empty"
              onClick={() => navigate(`${TRANSFER_PATH}/new`)}
            >
              <Icon as={Plus} boxSize="4" />
              {t("warehouseTransfer.newTransfer")}
            </Button>
          ) : undefined
        }
        testId="transfers-empty"
      />
    );
  }

  if (!current || teamId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("nav.warehouseTransfer")}</Heading>
        <Text color="fg.muted" data-testid="transfer-no-team">
          {t("warehouseTransfer.selectTeam")}
        </Text>
      </Stack>
    );
  }

  const list = () => {
    if (transfers.length === 0) return error ? null : emptyHint();

    if (phone) {
      // A PHONE READS EACH TRANSFER AS A CARD (a-phone-reads-each-line-as-a-block) — the selling restock's. A tap opens
      // the transfer; a HOLD opens its acts, and the line over the cards says so.
      return (
        <Stack gap="3" data-testid="transfers-table" data-layout="phone">
          {writable && (
            <HStack gap="1.5" color="fg.muted" data-testid="transfers-hold-hint">
              <Icon as={Pointer} boxSize="3.5" flexShrink={0} />
              <Text fontSize="xs">{t("warehouseTransfer.sellingHoldHint")}</Text>
            </HStack>
          )}
          {transfers.map((transfer) => (
            <SellingTransferBlock
              key={transfer.id.toString()}
              transfer={transfer}
              teamId={teamId}
              warehouseName={warehouseName}
              createdBy={actorLabel(transfer.createdByUserId)}
              courier={couriers.data?.get(transfer.shipmentId.toString())}
              term={term}
              onOpen={() => navigate(`${TRANSFER_PATH}/${transfer.id}`)}
            />
          ))}
        </Stack>
      );
    }

    return (
      // Ten columns do not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="transfers-table">
          <Table.Header>
            <Table.Row>
              {/* The number leads; its heading is only spoken (the-id-column-has-no-heading). */}
              <Table.ColumnHeader aria-label={t("warehouseTransfer.table.transfer")} />
              <Table.ColumnHeader>{t("warehouseTransfer.table.fromTo")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseTransfer.table.shipment")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseTransfer.table.products")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.value")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.cost")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseTransfer.table.status")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseTransfer.table.created")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("warehouseTransfer.table.acceptedAt")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.actions")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {transfers.map((transfer) => {
              const id = transfer.id.toString();

              const row = (
                // IT OPENS THE TRANSFER, SO IT LIGHTS UP under the pointer (a-row-that-opens-its-record-lights-up).
                <Table.Row
                  data-testid={`transfer-row-${id}`}
                  {...ROW_OPENS}
                  onClick={() => navigate(`${TRANSFER_PATH}/${id}`)}
                >
                  <Table.Cell>
                    <Span fontWeight="medium">
                      <SearchMark text={`#${id}`} term={isRecordNumber(transfer.id, term) ? `#${id}` : undefined} />
                    </Span>
                  </Table.Cell>
                  {/* ASAL → TUJUAN — the two names, plain, each over its code (owner, 2026-12-24), as the restock list's. */}
                  <Table.Cell data-testid={`transfer-route-${id}`}>
                    <HStack gap="6" whiteSpace="nowrap">
                      {warehouseCell(transfer.fromWarehouseId, `transfer-from-${id}`)}
                      <Icon as={ArrowRight} boxSize="3" color="fg.muted" flexShrink={0} />
                      {warehouseCell(transfer.toWarehouseId, `transfer-to-${id}`)}
                    </HStack>
                  </Table.Cell>
                  {/* How it travels — the courier, and its resi to copy once A has shipped it. */}
                  <Table.Cell>
                    <Stack gap="0" align="start" minW="0">
                      <ShipmentChannelBadge
                        channelId={transfer.shipmentId}
                        channel={couriers.data?.get(transfer.shipmentId.toString())}
                      />
                      {transfer.receipt.trim() !== "" && (
                        <CopyText value={transfer.receipt} mono maxW="10rem" highlight={term} testId={`transfer-receipt-${id}`} />
                      )}
                    </Stack>
                  </Table.Cell>
                  <Table.Cell>
                    <TransferItemsCell items={transfer.items} transferId={transfer.id} picturesFor={teamId} term={term} />
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`transfer-value-${id}`}>
                    {formatRupiahNumber(transfer.total)}
                  </Table.Cell>
                  {/* The trip's cost, BESIDE the goods' value, never in it (a-transfer-has-the-restocks-two-costs). */}
                  <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`transfer-cost-${id}`}>
                    {transfer.shipmentCost > 0 ? (
                      formatRupiahNumber(transfer.shipmentCost)
                    ) : (
                      <Span color="fg.muted">—</Span>
                    )}
                  </Table.Cell>
                  <Table.Cell>
                    <Stack gap="1" align="start">
                      <WarehouseTransferStatusBadge status={transfer.status} />
                      <TransferProblemBadges transfer={transfer} />
                    </Stack>
                  </Table.Cell>
                  {/* Opened: when, and by whom — one event, so one cell. */}
                  <Table.Cell>
                    {whenCell(
                      transfer.createdAtUnix,
                      transfer.createdByUserId,
                      `transfer-when-${id}`,
                      `transfer-created-by-${id}`,
                      transfer.createdByIsOverride,
                    )}
                  </Table.Cell>
                  {/* Counted in at B: when, and who counted — the person to ask about a short box. Empty until then. */}
                  <Table.Cell>
                    {whenCell(transfer.acceptedAtUnix, transfer.acceptedByUserId, `transfer-accepted-${id}`, `transfer-accepted-by-${id}`)}
                  </Table.Cell>
                  {/* The row's ⋯ — its menu under it. A click beside it is a near-miss, not a wish to leave the list. */}
                  <Table.Cell textAlign="end" onClick={(e) => e.stopPropagation()}>
                    <SellingTransferRowMenuDots transfer={transfer} />
                  </Table.Cell>
                </Table.Row>
              );

              return (
                <SellingTransferRowMenu key={id} transfer={transfer} teamId={teamId}>
                  {row}
                </SellingTransferRowMenu>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  };

  // The Statistik button — at the end of the tab row on a desktop, an icon beside Filter on a phone
  // (a-statistics-button-ends-the-tab-row). One mounts, so its test id is the same on both.
  const statsToggle = (
    <StatsToggle
      open={statsOpen}
      onToggle={() => setStatsOpen((open) => !open)}
      label={t("warehouseTransfer.summary.statistics")}
      compact={phone}
      testId="transfer-summary-toggle"
    />
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="transfer-page">
      <Flex align="flex-start" gap="card" data-layout={phone ? "phone" : undefined}>
        {/* THE PAGE NAMES ITSELF, on both shells (the-desktop-shell-has-no-top-bar), and under it what the list is. */}
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("nav.warehouseTransfer")}</Heading>
          {/* ON A PHONE ONE LINE — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={phone} data-testid="transfer-subtitle">
            {t(phone ? "warehouseTransfer.sellingSubtitleShort" : "warehouseTransfer.sellingSubtitle")}
          </Text>
        </Stack>
        {/* THE ACTION CARRIES ITS ICON (an-action-button-carries-its-icon); on a phone it is its ＋
            (a-phone-header-action-is-an-icon). None while the admin team monitors the team. */}
        {!writable ? null : phone ? (
          <CompactActions
            menuLabel={t("warehouseTransfer.actions.menu")}
            actions={[
              {
                id: "create",
                label: t("warehouseTransfer.newTransfer"),
                icon: Plus,
                primary: true,
                testId: "open-create-transfer",
                onClick: () => navigate(`${TRANSFER_PATH}/new`),
              },
            ]}
          />
        ) : (
          // A page's buttons are the theme's size (a-page-button-is-the-default-size).
          <Button colorPalette="brand" data-testid="open-create-transfer" onClick={() => navigate(`${TRANSFER_PATH}/new`)}>
            <Icon as={Plus} boxSize="4" />
            {t("warehouseTransfer.newTransfer")}
          </Button>
        )}
      </Flex>

      {/* What is done the long way — the statistics, counted from the list (./pending.ts). */}
      <NotImplementedSummary list={WAREHOUSE_TRANSFER_SELLING_PENDING} />

      {/* THE SHARED STRIP — the search takes all the room it leaves and Reset ends it
          (a-list-search-fills-the-strip-and-reset-ends-it); on a phone the rest are in the sheet. */}
      <FilterBar
        active={filterCount > 0}
        count={filterCount}
        testId="transfer-filters"
        onClear={clearFilters}
        reset
        applied={phone ? applied : undefined}
        // On a phone the Statistik button is an icon beside Filter (a-statistics-button-ends-the-tab-row).
        actions={phone ? statsToggle : undefined}
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("warehouseTransfer.searchPlaceholder")}
          testId="transfer-search"
          fill
        />
        {/* EITHER END — "everything going to or leaving Gudang Cabang". Every option is a warehouse, so the pick is its
            name alone (a-one-type-picker-shows-the-name-alone). */}
        <FilterField w="15rem" testId="transfer-warehouse-filter">
          <TeamSelect
            icon={Warehouse}
            showType={false}
            value={warehouseFilter > 0n ? warehouseFilter : undefined}
            teamType={TeamType.WAREHOUSE}
            placeholder={t("warehouseTransfer.warehouseAll")}
            onChange={(id) => refilter(() => setWarehouseFilter(id))}
          />
        </FilterField>
        {/* WHEN IT WAS OPENED — the one date the list is asked by. */}
        <FilterField w="auto">
          <DateRangePicker value={range} onChange={(r) => refilter(() => setRange(r))} sheetOnPhone testId="transfer-date" />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value))}>
        {/* On a phone the statuses are pills, as many rows as they need — the warehouse list's, and the restock lists'. */}
        {phone ? (
          <SectionNav
            compact
            wrap
            select
            sections={TRANSFER_STATUS_TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: TRANSFER_TAB_ICON[item.value] ?? List }))}
            ariaLabel={t("warehouseTransfer.statusNav")}
            active={tab}
            onSelect={(value) => refilter(() => setTab(value))}
            testIdOf={(value) => `transfer-tab-${value}`}
          />
        ) : (
          // ON A DESKTOP THE STATISTIK BUTTON ENDS THE TAB ROW (a-statistics-button-ends-the-tab-row); the rule runs under
          // both, so the list keeps none of its own. overflowY hidden: an `auto` x makes y `auto` too, and the selected
          // tab's line then draws a stray scrollbar.
          <Flex align="stretch" gap="2" borderBottomWidth="1px" borderColor="border">
            <Tabs.List flex="1" minW="0" borderBottomWidth="0" flexWrap="nowrap" overflowX="auto" overflowY="hidden">
              {TRANSFER_STATUS_TABS.map((item) => (
                <Tabs.Trigger key={item.value} value={item.value} flexShrink={0} data-testid={`transfer-tab-${item.value}`}>
                  {t(item.labelKey)}
                </Tabs.Trigger>
              ))}
            </Tabs.List>
            <Flex align="center" flexShrink={0}>
              {statsToggle}
            </Flex>
          </Flex>
        )}

        {/* THE STATISTICS, UNDER THE TABS AND SHUT — the restock list's. The tab above decides which strip: the piles on
            Semua Status, that status's figures on a status. */}
        <Collapsible.Root open={statsOpen} lazyMount unmountOnExit>
          <Collapsible.Content>
            <Stack gap="1.5" pt="card" data-testid="transfer-summary-panel">
              <Statistics tab={tab} data={stat} pending={loading} refreshing={refreshing} error={error} />
              <Flex align="center" gap="1.5" color="fg.muted" data-testid="transfer-summary-caption">
                <Icon as={Info} boxSize="3.5" flexShrink={0} />
                <Text fontSize="xs">{t("warehouseTransfer.summary.caption")}</Text>
                {/* Counted from the list until transfers have a statistics read (./pending.ts). */}
                <NotImplemented list={WAREHOUSE_TRANSFER_SELLING_PENDING} id="sellingStat" />
              </Flex>
            </Stack>
          </Collapsible.Content>
        </Collapsible.Root>

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="transfers-error">
                {error}
              </Text>
            )}

            {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (motion-is-small-quick-and-shared).
                Once — a refresh keeps the rows mounted, so nothing fades again. */}
            {loading ? (
              <ListSkeleton testId="transfers-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={refreshing}>{list()}</RefreshOverlay>
              </Box>
            )}

            {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen — on a phone centred with no page
                size, which GrowingPager does itself (every-list-pages-with-the-growing-pager,
                a-phone-pager-is-centred-without-a-page-size, the-pager-is-always-on-screen). */}
            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
              resetKey={[tab, term, warehouseFilter, dateRangeCodec.encode(range), pageSize].join("|")}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              testId="transfer-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}

// THE OPEN STATISTICS — mounted only while the Statistik button is open, counted from the page's own rows. The
// first read draws the strip's shape, never a strip of zeros that reads as "nothing moved"; a later re-read keeps the
// figures up under RefreshOverlay.
function Statistics({
  tab,
  data,
  pending,
  refreshing,
  error,
}: {
  tab: string;
  data: TransferSummaryData | undefined;
  pending: boolean;
  refreshing: boolean;
  error: string;
}) {
  const { t } = useTranslation();

  if (error) {
    return (
      <Text color="error.fg" data-testid="transfer-summary-error">
        {error}
      </Text>
    );
  }

  if (pending || !data) {
    return (
      <HStack gap="card" role="status" aria-label={t("common.loading")} data-testid="transfer-summary-loading">
        {Array.from({ length: 5 }, (_, i) => (
          <Skeleton key={i} h="20" flex="1" borderRadius="l2" />
        ))}
      </HStack>
    );
  }

  return (
    <RefreshOverlay busy={refreshing}>
      <TransferSummary data={data} tab={tab} />
    </RefreshOverlay>
  );
}
