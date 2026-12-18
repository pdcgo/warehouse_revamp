import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Badge, Box, Button, Checkbox, Flex, HStack, Heading, Icon, Span, Stack, Table, Tabs, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import {
  ArrowDownToLine,
  ArrowLeftRight,
  ArrowUpFromLine,
  Ban,
  ClipboardCheck,
  ClipboardList,
  Info,
  List,
  PackageCheck,
  PackageOpen,
  PackageX,
  ScanLine,
  SearchX,
  Truck,
  Users,
  Warehouse,
} from "lucide-react";

import { rpcError } from "../../api/clients";
import {
  WarehouseTransferDirection,
  WarehouseTransferStatus,
} from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { BULK_PICK_MAX } from "../../features/picking/bulkPick";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useWarehouseTransferCount, useWarehouseTransfers } from "../../features/warehouseTransfer/queries";
import { TRANSFER_STATUS_TABS, transferTab } from "../../features/warehouseTransfer/statusTabs";
import { TransferProductsCell } from "../../features/warehouseTransfer/TransferProducts";
import { useWarehouseTransferRow } from "../../features/warehouseTransfer/WarehouseTransferActions";
import { TRANSFER_PATH, brokenOf, missingOf } from "../../features/warehouseTransfer/summary";
import { toPick, transferPickPath } from "../../features/warehouseTransfer/transferPick";
import { BulkBar } from "../../components/chrome/BulkBar";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { toaster } from "../../components/feedback/Toaster";
import { fromHere } from "../../lib/cameFrom";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { useIsMobile } from "../../layouts/shell";
import { ShipScanDialog } from "./components/ShipScanDialog";
import { WarehouseTransferBlock } from "./components/WarehouseTransferBlock";
import { WAREHOUSE_TRANSFER_LIST_PENDING } from "./pending";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { CopyText } from "../../components/chrome/CopyText";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { ALL_DATES, DateRangePicker, dateRangeLabel, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { personName } from "../../lib/users";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import type { AppliedFilter } from "../../components/chrome/FilterBar";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { RootTeamBadge } from "../../components/entity/ActorName";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { ROW_OPENS } from "../../lib/motion";
import { useDebounced } from "../../lib/useDebounced";
import { dateRangeCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

export type Direction = "outgoing" | "incoming";

const DIRECTION: Record<Direction, WarehouseTransferDirection> = {
  outgoing: WarehouseTransferDirection.OUTGOING,
  incoming: WarehouseTransferDirection.INCOMING,
};

// The direction and the status tab as the URL carries them — only what this list offers is read back.
const DIRECTION_CODEC = oneOfCodec<Direction>(["outgoing", "incoming"]);
const STATUS_CODEC = oneOfCodec(TRANSFER_STATUS_TABS.map((item) => item.value));

const DIRECTION_TABS: { value: Direction; icon: LucideIcon }[] = [
  { value: "outgoing", icon: ArrowUpFromLine },
  { value: "incoming", icon: ArrowDownToLine },
];

const TAB_ICON: Record<string, LucideIcon> = {
  all: List,
  created: ClipboardList,
  process: ClipboardCheck,
  shipped: Truck,
  arrived: PackageOpen,
  accepted: PackageCheck,
  lost: PackageX,
  cancelled: Ban,
};

/** A card's figure in a tone of its own, while there is one to count — the lead card keeps its own colour. */
type Tone = "success" | "warning" | "info";

// WHAT IS STILL TO DO, PER DIRECTION — the step waiting on THIS warehouse leads, then the ones around it. Each is one
// status, counted over the whole list (useWarehouseTransferCount), never the visible page.
const CARDS: Record<Direction, { id: string; status: WarehouseTransferStatus; icon: LucideIcon; label: string; note: string; tone?: Tone }[]> = {
  outgoing: [
    { id: "to-process", status: WarehouseTransferStatus.CREATED, icon: ClipboardCheck, label: "toProcess", note: "toProcessNote" },
    { id: "to-ship", status: WarehouseTransferStatus.PROCESS, icon: PackageOpen, label: "toShip", note: "toShipNote", tone: "warning" },
    { id: "on-the-way", status: WarehouseTransferStatus.SHIPPED, icon: Truck, label: "onTheWay", note: "onTheWayOutNote", tone: "info" },
    { id: "arrived", status: WarehouseTransferStatus.ARRIVED, icon: PackageCheck, label: "arrived", note: "arrivedNote", tone: "success" },
  ],
  incoming: [
    { id: "to-count", status: WarehouseTransferStatus.ARRIVED, icon: PackageCheck, label: "toCount", note: "toCountNote" },
    { id: "on-the-way", status: WarehouseTransferStatus.SHIPPED, icon: Truck, label: "onTheWay", note: "onTheWayInNote", tone: "info" },
    { id: "being-packed", status: WarehouseTransferStatus.PROCESS, icon: PackageOpen, label: "beingPacked", note: "beingPackedNote" },
  ],
};

// WarehouseTransferWarehousePage — A WAREHOUSE'S TRANSFER QUEUE. A warehouse is A for the transfers leaving it and B
// for those coming to it, and those are two different jobs — picking and shipping, or signing and counting — so the
// two directions are two views, never one mixed list (the-team-opens-the-sender-ships-the-receiver-accepts):
//
//   Outgoing — what to pick and send: Process, then Ship.
//   Incoming — what is coming, or at the door: Sign, then Accept. B sees a transfer from the moment it is opened, so it
//              can plan rack space for it.
//
// THE DIRECTION IS A TAB (owner, the-warehouses-transfers-are-one-line-with-two-tabs): one menu line, *Transfer Stok*, and
// two tabs at the top of the page — *Keluar*, the outgoing queue, and *Masuk*, the incoming one, both at
// /inventories/transfer, the tab in the address as `?direction=incoming` (the-routes-are-back-under-inventories). A row
// opens its transfer at /inventories/transfer/:id, whichever side it is.
//
// The goods belong to a selling team, so the crew sees NO values here — counting is its job, prices are not its
// business. The row's buttons are the next act this side can do (WarehouseTransferActions holds the matrix).
//
// THE WAREHOUSE'S RESTOCK LIST'S SHAPE — the two queues a crew works from read alike:
//
//   Transfer Stok                                                                  [▣ Pindai untuk Dikirim]
//   Transfer stok antar gudang: …
//   [↑ Keluar │ ↓ Masuk]
//   [Perlu diproses 2] [Perlu dikirim 1] [Dalam perjalanan 1]
//   ⓘ Filter tim dan gudang mempengaruhi statistik.
//   [⌕ Cari …                              ] [Semua tim ⌄] [Ke mana saja ⌄] [📅 Semua tanggal] [↺ Reset]
//   Semua Status · Dibuat · Selesai Diproses · Dikirim · Tiba · Diterima · Hilang · Dibatalkan
//   ╭ ☑ Pilih transfer untuk diambil sekaligus │ (2 dipilih) [Ambil] ✕ ╮
//   ☐ #601  Toko Melati   Gudang Cabang   2 produk · 16 pcs   —   [Dibuat]   13 Nov 08:47   —   [Ambil]
//           oleh Ani                      SKU… +1 lainnya
//
// SEVERAL ARE PICKED AT ONCE — Keluar only, the ones just opened: ticked, then Ambil opens their one pick list
// (pages/warehouse-transfer-pick), at most BULK_PICK_MAX. The ticks outlast a page, a filter and a status tab, and go
// with the direction.
export function WarehouseTransferWarehousePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  // A PHONE GETS ITS OWN ARRANGEMENT (the-transfer-lists-read-as-blocks-on-a-phone) — below `md`, a JS breakpoint, never
  // CSS hiding: the filters a sheet, the statuses pills, a card per transfer that opens it.
  const phone = useIsMobile();

  // THE DIRECTION, THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back
  // from a transfer, opens the same queue. The page number stays on screen only.
  const [direction, setDirection] = useUrlState<Direction>("direction", "outgoing", DIRECTION_CODEC);
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [ownerFilter, setOwnerFilter] = useUrlState("owner", 0n, idCodec);
  const [otherFilter, setOtherFilter] = useUrlState("warehouse", 0n, idCodec);
  // When it was opened — every date from the start.
  const [range, setRange] = useUrlState<DateRange>("range", ALL_DATES, dateRangeCodec);
  // Ticked for one pick list, in the order they were ticked.
  const [ticked, setTicked] = useState<string[]>([]);
  const [scanning, setScanning] = useState(false);
  // Typed, then settled — a word is one request to the server, not one per key.
  const term = useDebounced(search.trim());
  const { fromUnix, toUnix } = resolveRange(range);

  const teamId = current?.teamId;
  const activeTab = transferTab(tab);

  const query = useWarehouseTransfers({
    teamId,
    status: activeTab.status,
    direction: DIRECTION[direction],
    ownerTeamId: ownerFilter,
    warehouseId: otherFilter,
    q: term,
    fromUnix,
    toUnix,
    page,
    pageSize,
  });

  const transfers = query.data?.transfers ?? [];
  const teams = useTeamsByIds({
    ids: transfers.flatMap((r) => [r.teamId, r.fromWarehouseId, r.toWarehouseId]),
  });

  // THE TICKS — what leaves is picked and shipped by the sender's crew, so never on Masuk nor for a monitor. One that has
  // moved on since (its row's own button, a second person) is no longer one to pick.
  const picksHere = direction === "outgoing" && canWrite(current);
  const pickableOnPage = picksHere ? transfers.filter((r) => toPick(r.status)).map((r) => r.id.toString()) : [];
  const picked = ticked.filter((id) => pickableOnPage.includes(id) || !transfers.some((r) => r.id.toString() === id));
  const full = picked.length >= BULK_PICK_MAX;
  const allOnPage = pickableOnPage.length > 0 && pickableOnPage.every((id) => picked.includes(id));
  const someOnPage = pickableOnPage.some((id) => picked.includes(id));

  function togglePick(id: string) {
    if (picked.includes(id)) setTicked(picked.filter((other) => other !== id));
    else if (full) toaster.create({ type: "info", title: t("warehouseTransfer.bulk.full", { max: BULK_PICK_MAX }) });
    else setTicked([...picked, id]);
  }

  const togglePage = () =>
    setTicked(
      allOnPage || full
        ? picked.filter((id) => !pickableOnPage.includes(id))
        : [...picked, ...pickableOnPage.filter((id) => !picked.includes(id))].slice(0, BULK_PICK_MAX),
    );
  const couriers = useShipmentChannelsByIds(transfers.map((r) => r.shipmentId));

  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending;
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";
  const filterCount = (search !== "" ? 1 : 0) + (ownerFilter > 0n ? 1 : 0) + (otherFilter > 0n ? 1 : 0) + (isAllDates(range) ? 0 : 1);

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // Every filter back to its start — the strip's Reset and a no-match hint's, one function. The tabs stay.
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setOwnerFilter(0n);
      setOtherFilter(0n);
      setRange(ALL_DATES);
    });

  // THE OTHER TAB — the search, the selling team and the status tab come along; the other warehouse does not, because it
  // flips meaning (going to ↔ coming from).
  function openDirection(next: Direction) {
    if (next === direction) return;
    refilter(() => {
      setDirection(next);
      setOtherFilter(0n);
      setTicked([]);
    });
  }

  // Who opened it — under the owning team on both shells (the-transfer-lists-read-as-blocks-on-a-phone, as the restock
  // inbound row does: the-inbound-row-says-who-and-when). 0 is "not recorded", and the honest answer there is nothing.
  function actorLabel(id: bigint): string {
    if (id === 0n) return "";
    const user = query.data?.actors?.get(id.toString());

    return personName(user, t("warehouseTransfer.table.userRef", { id: id.toString() }));
  }

  const nameOf = (id: bigint) =>
    teams.data?.[id.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: id.toString() });

  // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint), on both shells, where the rows would be; the title keeps
  // the sentence the list said before, and its test id. Nothing matches — on any tab, All too: clear the filters (the
  // strip's Clear and the hint's are one function); an empty tab: which status has none; nothing yet: where transfers
  // come from — no action, a warehouse opens none (a-warehouse-asks-the-team-to-open-a-transfer).
  function emptyHint() {
    if (filterCount > 0) {
      return (
        <EmptyHint
          icon={SearchX}
          title={t("warehouseTransfer.none")}
          description={t("emptyHint.noMatch")}
          action={
            <Button
              variant="outline"
              colorPalette="gray"
              data-testid="transfers-empty-clear"
              onClick={clearFilters}
            >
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
            ? t(direction === "outgoing" ? "warehouseTransfer.emptyOutgoing" : "warehouseTransfer.emptyIncoming")
            : t("warehouseTransfer.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
        }
        description={
          wholeList
            ? t(direction === "outgoing" ? "warehouseTransfer.emptyOutgoingHint" : "warehouseTransfer.emptyIncomingHint")
            : undefined
        }
        testId="transfers-empty"
      />
    );
  }

  // The sheet's filters that narrow the list, named under a phone's search — each with its own ×.
  const applied: AppliedFilter[] = [
    ...(ownerFilter > 0n
      ? [{ id: "owner", group: t("warehouseTransfer.table.owner"), label: nameOf(ownerFilter), onRemove: () => refilter(() => setOwnerFilter(0n)) }]
      : []),
    ...(otherFilter > 0n
      ? [
          {
            id: "other",
            group: direction === "outgoing" ? t("warehouseTransfer.table.to") : t("warehouseTransfer.table.from"),
            label: nameOf(otherFilter),
            onRemove: () => refilter(() => setOtherFilter(0n)),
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

  // A DATE CELL — short, with its time; who did it small under it when it is worth saying. A dash until it happens.
  function whenCell(unix: bigint, userId: bigint, testId: string) {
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
          <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap">
            {t("warehouseTransfer.table.by", { name: by })}
          </Span>
        )}
      </Stack>
    );
  }

  // What the count found wrong — only ever on a counted transfer.
  function problemBadges(transfer: WarehouseTransfer) {
    if (transfer.status !== WarehouseTransferStatus.ACCEPTED) return null;
    const missing = transfer.items.reduce((sum, item) => sum + missingOf(item), 0n);
    const broken = transfer.items.reduce((sum, item) => sum + brokenOf(item), 0n);
    if (missing <= 0n && broken <= 0n) return null;

    return (
      <HStack gap="1">
        {missing > 0n && (
          <Badge colorPalette="warning" data-testid={`transfer-missing-${transfer.id}`}>
            {t("restock.table.missingBadge", { count: Number(missing) })}
          </Badge>
        )}
        {broken > 0n && (
          <Badge colorPalette="warning" data-testid={`transfer-broken-${transfer.id}`}>
            {t("restock.tags.brokenBadge", { count: Number(broken) })}
          </Badge>
        )}
      </HStack>
    );
  }

  if (!current || teamId === undefined) {
    return (
      <Text color="fg.muted" data-testid="transfer-no-team">
        {t("warehouseTransfer.selectTeam")}
      </Text>
    );
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid="transfer-page">
      {/* THE PAGE NAMES ITSELF, on both shells (the-desktop-shell-has-no-top-bar). */}
      <Stack gap="0" data-layout={phone ? "phone" : undefined}>
        <Flex align="center" justify="space-between" gap="3">
          <Heading size="md">{t("nav.warehouseTransfer")}</Heading>
          <HeaderActions
            menuLabel={t("warehouseTransfer.actions.menu")}
            actions={[
              picksHere && {
                id: "ship-scan",
                label: t("warehouseTransfer.shipScan.title"),
                icon: ScanLine,
                testId: "transfer-ship-scan",
                onClick: () => setScanning(true),
              },
            ]}
          />
        </Flex>
        <Text fontSize="sm" color="fg.muted">
          {t("warehouseTransfer.subtitle")}
        </Text>
      </Stack>

      <NotImplementedSummary list={WAREHOUSE_TRANSFER_LIST_PENDING} />

      {/* KELUAR · MASUK — the two directions, the page's first row (the-warehouses-transfers-are-one-line-with-two-tabs).
          A wide segmented pair, the picked one filled in the main tone; each says what it is for, small under its name. */}
      <Tabs.Root
        value={direction}
        onValueChange={(e) => openDirection(e.value as Direction)}
        variant="enclosed"
        fitted
        maxW="2xl"
        data-testid="transfer-direction"
      >
        <Tabs.List w="full" h="auto" bg="bg" borderWidth="1px" borderColor="border" p="1" gap="1">
          {DIRECTION_TABS.map((item) => (
            <Tabs.Trigger
              key={item.value}
              value={item.value}
              h="auto"
              px={phone ? "3" : "4"}
              py="2.5"
              gap="3"
              justifyContent={phone ? "center" : "flex-start"}
              textAlign="start"
              color="fg.muted"
              borderWidth="1px"
              borderColor="transparent"
              _hover={{ color: "brand.fg" }}
              _selected={{ bg: "brand.subtle", color: "brand.fg", borderColor: "brand.muted", boxShadow: "none" }}
              data-testid={`transfer-direction-${item.value}`}
            >
              {/* The icon on a filled tile; a phone has no room for the tile, so the icon leads the name. */}
              {!phone && (
                <Flex
                  boxSize="9"
                  flexShrink={0}
                  align="center"
                  justify="center"
                  borderRadius="l2"
                  bg={direction === item.value ? "brand.solid" : "bg.muted"}
                  color={direction === item.value ? "brand.contrast" : "fg.muted"}
                >
                  <Icon as={item.icon} boxSize="4" />
                </Flex>
              )}
              <Stack gap="0" minW="0">
                <Span display="inline-flex" alignItems="center" gap="1.5" fontWeight="bold" color={direction === item.value ? "brand.fg" : "fg"}>
                  {phone && <Icon as={item.icon} boxSize="4" />}
                  {t(`warehouseTransfer.direction.${item.value}`)}
                </Span>
                {/* What it is for — a desktop's; a phone has the name alone. */}
                {!phone && (
                  <Span fontSize="xs" fontWeight="normal" color="fg.muted" whiteSpace="normal" data-testid={`transfer-direction-${item.value}-note`}>
                    {t(`warehouseTransfer.direction.${item.value}Note`)}
                  </Span>
                )}
              </Stack>
            </Tabs.Trigger>
          ))}
        </Tabs.List>
      </Tabs.Root>

      {/* WHAT IS STILL TO DO in this direction — the step waiting on this warehouse leads. */}
      <Stack gap="1.5">
        <SummaryStrip testId="transfer-summary">
          {CARDS[direction].map((card, i) => (
            <TransferCountCard
              key={card.id}
              lead={i === 0}
              // On a phone the cards pair up, two a row; an odd count gives the lead a row of its own.
              alone={i === 0 && CARDS[direction].length % 2 === 1}
              phone={phone}
              icon={card.icon}
              label={t(`warehouseTransfer.stat.${card.label}`)}
              note={t(`warehouseTransfer.stat.${card.note}`)}
              tone={card.tone}
              count={{ teamId, status: card.status, direction: DIRECTION[direction], warehouseId: otherFilter, ownerTeamId: ownerFilter }}
              testId={`transfer-stat-${card.id}`}
            />
          ))}
        </SummaryStrip>
        <Flex align="center" gap="1.5" color="fg.muted" data-testid="transfer-summary-caption">
          <Icon as={Info} boxSize="3.5" flexShrink={0} />
          <Text fontSize="xs">{t("warehouseTransfer.summaryCaption")}</Text>
          {/* The cards count through the list until they have a read of their own (pending.ts). */}
          <NotImplemented list={WAREHOUSE_TRANSFER_LIST_PENDING} id="summaryCount" />
        </Flex>
      </Stack>

      {/* THE SHARED STRIP — the search takes all the room it leaves and Reset ends it
          (a-list-search-fills-the-strip-and-reset-ends-it). */}
      <FilterBar
        active={filterCount > 0}
        count={filterCount}
        testId="transfer-filters"
        onClear={clearFilters}
        reset
        applied={phone ? applied : undefined}
      >
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("warehouseTransfer.searchPlaceholder")}
          testId="transfer-search"
          fill
        />
        {/* WHOSE GOODS — the selling team. A search select: sellers grow with the business. */}
        <FilterField w="15rem" testId="transfer-owner-filter">
          <TeamSelect
            icon={Users}
            showType={false}
            value={ownerFilter > 0n ? ownerFilter : undefined}
            teamType={TeamType.SELLING}
            placeholder={t("warehouseTransfer.ownerAll")}
            onChange={(id) => refilter(() => setOwnerFilter(id))}
          />
        </FilterField>
        {/* THE OTHER END — where it is going, or coming from. */}
        <FilterField w="15rem" testId="transfer-other-filter">
          <TeamSelect
            icon={Warehouse}
            showType={false}
            value={otherFilter > 0n ? otherFilter : undefined}
            teamType={TeamType.WAREHOUSE}
            excludeTeamIds={[teamId]}
            placeholder={
              direction === "outgoing" ? t("warehouseTransfer.toAll") : t("warehouseTransfer.fromAll")
            }
            onChange={(id) => refilter(() => setOtherFilter(id))}
          />
        </FilterField>
        {/* WHEN IT WAS OPENED — the one date the list is asked by. */}
        <FilterField w="auto">
          <DateRangePicker value={range} onChange={(r) => refilter(() => setRange(r))} sheetOnPhone testId="transfer-date" />
        </FilterField>
      </FilterBar>

      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value))}>
        {/* On a phone the statuses are pills, as many rows as they need, like the transfer's own page. */}
        {phone ? (
          <SectionNav
            compact
            wrap
            select
            sections={TRANSFER_STATUS_TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: TAB_ICON[item.value] ?? List }))}
            ariaLabel={t("warehouseTransfer.statusNav")}
            active={tab}
            onSelect={(value) => refilter(() => setTab(value))}
            testIdOf={(value) => `transfer-tab-${value}`}
          />
        ) : (
          // overflowY hidden: an `auto` x makes y `auto` too, and the selected tab's line then draws a stray scrollbar.
          <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
            {TRANSFER_STATUS_TABS.map((item) => (
              <Tabs.Trigger key={item.value} value={item.value} flexShrink={0} data-testid={`transfer-tab-${item.value}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        )}

        <Tabs.Content value={tab}>
          <RefreshOverlay busy={refreshing}>
            <Stack gap="section">
              {error && (
                <Text color="error.fg" data-testid="transfers-error">
                  {error}
                </Text>
              )}

              {/* SEVERAL PICKED AT ONCE — the order list's card, an instruction until a tick
                  (a-lists-ticked-rows-act-from-the-bulk-card). */}
              {picksHere && (
                <BulkBar
                  count={picked.length}
                  of={t("warehouseTransfer.bulk.ofMax", { max: BULK_PICK_MAX })}
                  title={t("warehouseTransfer.bulk.title")}
                  hint={t(phone ? "warehouseTransfer.bulk.hintHold" : "warehouseTransfer.bulk.hint")}
                  onClear={() => setTicked([])}
                  testId="transfer-bulk"
                >
                  <Button
                    colorPalette="brand"
                    data-testid="transfer-bulk-pick"
                    onClick={() => navigate(transferPickPath(picked), { state: fromHere(location) })}
                  >
                    <Icon as={ClipboardList} boxSize="4" />
                    {t("warehouseTransfer.actions.pick")}
                  </Button>
                </BulkBar>
              )}

              {loading ? (
                <ListSkeleton testId="transfers-loading" />
              ) : transfers.length === 0 ? (
                !error && emptyHint()
              ) : phone ? (
                // A PHONE READS EACH TRANSFER AS A BLOCK (a-phone-reads-each-line-as-a-block) — the restock inbound's.
                <Stack gap="3" data-testid="transfers-table" data-layout="phone">
                  {/* The card has no button: its acts open when it is held — and once one is picked, taps pick. */}
                  <Flex align="center" gap="1.5" color="fg.muted" data-testid="transfers-hold-hint">
                    <Icon as={Info} boxSize="3.5" flexShrink={0} />
                    <Text fontSize="xs">
                      {t(picked.length > 0 ? "warehouseTransfer.bulk.tapHint" : "warehouseTransfer.holdHint")}
                    </Text>
                  </Flex>
                  {transfers.map((transfer) => (
                    <WarehouseTransferBlock
                      key={transfer.id.toString()}
                      transfer={transfer}
                      teamId={teamId}
                      direction={direction}
                      badges={problemBadges(transfer)}
                      picked={picked.includes(transfer.id.toString())}
                      selecting={picked.length > 0}
                      onPick={
                        pickableOnPage.includes(transfer.id.toString()) ? () => togglePick(transfer.id.toString()) : undefined
                      }
                      ownerName={nameOf(transfer.teamId)}
                      otherName={nameOf(direction === "outgoing" ? transfer.toWarehouseId : transfer.fromWarehouseId)}
                      createdBy={actorLabel(transfer.createdByUserId)}
                      courier={couriers.data?.get(transfer.shipmentId.toString())}
                      onOpen={() => navigate(`${TRANSFER_PATH}/${transfer.id}`)}
                    />
                  ))}
                </Stack>
              ) : (
                <Box overflowX="auto">
                  <Table.Root size="sm" data-testid="transfers-table">
                    <Table.Header>
                      <Table.Row>
                        {/* Every transfer on this page that can be picked — all, some (a dash), or none ticked. */}
                        {picksHere && (
                          <Table.ColumnHeader width="1">
                            <Checkbox.Root
                              size="sm"
                              checked={allOnPage ? true : someOnPage ? "indeterminate" : false}
                              disabled={pickableOnPage.length === 0 || (full && !someOnPage)}
                              onCheckedChange={togglePage}
                              aria-label={t("warehouseTransfer.bulk.pickAll")}
                              data-testid="transfer-pick-all"
                            >
                              <Checkbox.HiddenInput />
                              <Checkbox.Control />
                            </Checkbox.Root>
                          </Table.ColumnHeader>
                        )}
                        {/* The number says what it is; its heading is only spoken. */}
                        <Table.ColumnHeader aria-label={t("warehouseTransfer.table.transfer")} />
                        <Table.ColumnHeader>{t("warehouseTransfer.table.owner")}</Table.ColumnHeader>
                        <Table.ColumnHeader>
                          {direction === "outgoing" ? t("warehouseTransfer.table.toWarehouse") : t("warehouseTransfer.table.fromWarehouse")}
                        </Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.products")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.shipment")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.status")}</Table.ColumnHeader>
                        <Table.ColumnHeader>{t("warehouseTransfer.table.created")}</Table.ColumnHeader>
                        {/* The date this side turns on — when it left, or when it came. */}
                        <Table.ColumnHeader>
                          {direction === "outgoing" ? t("warehouseTransfer.table.shippedAt") : t("warehouseTransfer.table.arrivedAt")}
                        </Table.ColumnHeader>
                        <Table.ColumnHeader textAlign="end">{t("warehouseTransfer.table.actions")}</Table.ColumnHeader>
                      </Table.Row>
                    </Table.Header>
                    <Table.Body>
                      {transfers.map((transfer) => {
                        const other = direction === "outgoing" ? transfer.toWarehouseId : transfer.fromWarehouseId;
                        const createdBy = actorLabel(transfer.createdByUserId);

                        return (
                          <TransferRowActs key={transfer.id.toString()} transfer={transfer} teamId={teamId}>
                            {(acts) => (
                          <RowMenu title={acts.title} items={acts.items} testId={`transfer-row-menu-${transfer.id}`}>
                          <Table.Row
                            data-testid={`transfer-row-${transfer.id}`}
                            {...ROW_OPENS}
                            onClick={() => navigate(`${TRANSFER_PATH}/${transfer.id}`)}
                          >
                            {/* A tick must not open the transfer; one past Dibuat has nothing to pick, so its box is off. */}
                            {picksHere && (
                              <Table.Cell onClick={(e) => e.stopPropagation()} cursor="default">
                                <Checkbox.Root
                                  size="sm"
                                  checked={picked.includes(transfer.id.toString())}
                                  disabled={!toPick(transfer.status) || (full && !picked.includes(transfer.id.toString()))}
                                  onCheckedChange={() => togglePick(transfer.id.toString())}
                                  aria-label={t("warehouseTransfer.bulk.pickOne", { id: transfer.id.toString() })}
                                  data-testid={`transfer-pick-${transfer.id}`}
                                >
                                  <Checkbox.HiddenInput />
                                  <Checkbox.Control />
                                </Checkbox.Root>
                              </Table.Cell>
                            )}
                            <Table.Cell>
                              <Span fontWeight="medium">#{transfer.id.toString()}</Span>
                            </Table.Cell>
                            {/* WHOSE GOODS, THEN WHO OPENED IT, SMALL UNDER IT — the restock row's Dari cell
                                (the-inbound-row-says-who-and-when), with the "by Root team" badge when Root opened it from
                                outside the team (an-override-shows-a-platform-badge). */}
                            <Table.Cell minW="36" data-testid={`transfer-owner-${transfer.id}`}>
                              <Stack gap="0" minW="0">
                                <Span lineClamp={1}>{nameOf(transfer.teamId)}</Span>
                                {createdBy && (
                                  // A long name is cut, never the badge after it.
                                  <Flex align="center" gap="1.5" minW="0" maxW="18rem" fontSize="xs" color="fg.muted" data-testid={`transfer-created-by-${transfer.id}`}>
                                    <Span truncate>{t("warehouseTransfer.table.by", { name: createdBy })}</Span>
                                    {transfer.createdByIsOverride && <RootTeamBadge size="xs" flexShrink={0} />}
                                  </Flex>
                                )}
                              </Stack>
                            </Table.Cell>
                            <Table.Cell minW="32" data-testid={`transfer-other-${transfer.id}`}>
                              {/* The other warehouse, a pill with the warehouse's icon. */}
                              <Badge variant="subtle" colorPalette="gray" size="md" borderRadius="full" maxW="full" gap="1.5">
                                <Icon as={Warehouse} boxSize="3.5" flexShrink={0} />
                                <Span truncate>{nameOf(other)}</Span>
                              </Badge>
                            </Table.Cell>
                            <Table.Cell>
                              <TransferProductsCell transfer={transfer} teamId={teamId} />
                            </Table.Cell>
                            <Table.Cell>
                              {transfer.shippedAtUnix > 0n ? (
                                <Stack gap="0" align="start" minW="0">
                                  <ShipmentChannelBadge
                                    channelId={transfer.shipmentId}
                                    channel={couriers.data?.get(transfer.shipmentId.toString())}
                                  />
                                  {transfer.receipt && (
                                    <CopyText value={transfer.receipt} mono maxW="10rem" testId={`transfer-receipt-${transfer.id}`} />
                                  )}
                                </Stack>
                              ) : (
                                <Span color="fg.muted">—</Span>
                              )}
                            </Table.Cell>
                            <Table.Cell>
                              <Stack gap="1" align="start">
                                <WarehouseTransferStatusBadge status={transfer.status} />
                                {problemBadges(transfer)}
                              </Stack>
                            </Table.Cell>
                            <Table.Cell>{whenCell(transfer.createdAtUnix, 0n, `transfer-when-${transfer.id}`)}</Table.Cell>
                            <Table.Cell>
                              {direction === "outgoing"
                                ? whenCell(transfer.shippedAtUnix, transfer.shippedByUserId, `transfer-shipped-${transfer.id}`)
                                : whenCell(transfer.arrivedAtUnix, transfer.arrivedByUserId, `transfer-arrived-${transfer.id}`)}
                            </Table.Cell>
                            {/* The one step at the row's end, then the ⋯ opening every act. A click beside them is a near-miss,
                                not a wish to open the transfer (a-cell-with-a-modal-opens-it-not-the-record). */}
                            <Table.Cell
                              textAlign="end"
                              whiteSpace="nowrap"
                              onClick={acts.step !== null || acts.items.length > 0 ? (e) => e.stopPropagation() : undefined}
                            >
                              <Flex align="center" justify="flex-end" gap="1" wrap="nowrap">
                                {acts.step}
                                <RowMenuDots label={t("warehouseTransfer.actions.menu")} testId={`transfer-actions-${transfer.id}`} />
                              </Flex>
                            </Table.Cell>
                          </Table.Row>
                          </RowMenu>
                            )}
                          </TransferRowActs>
                        );
                      })}
                    </Table.Body>
                  </Table.Root>
                </Box>
              )}

              {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen — on a phone centred with no page
                  size, which GrowingPager does itself (every-list-pages-with-the-growing-pager,
                  a-phone-pager-is-centred-without-a-page-size, the-pager-is-always-on-screen). */}
              {!loading && (
                <GrowingPager
                  page={page}
                  onPageChange={setPage}
                  hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
                  resetKey={[direction, tab, term, ownerFilter, otherFilter, dateRangeCodec.encode(range), pageSize].join("|")}
                  pageSize={pageSize}
                  pageSizeOptions={PAGE_SIZE_OPTIONS}
                  onPageSizeChange={(n) => {
                    setPageSize(n);
                    setPage(1);
                  }}
                  testId="transfer-pager"
                />
              )}
            </Stack>
          </RefreshOverlay>
        </Tabs.Content>
      </Tabs.Root>

      <ShipScanDialog open={scanning} warehouseId={teamId} onClose={() => setScanning(false)} />
    </Stack>
  );
}

/**
 * ONE TRANSFER'S ROW ACTS (backlog #208) — a component, so each row holds its own dialog state; the dialog is drawn
 * BESIDE the row, never inside it, so a click in it never reaches the row's own click.
 */
function TransferRowActs({
  transfer,
  teamId,
  children,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  children: (acts: ReturnType<typeof useWarehouseTransferRow>) => ReactNode;
}) {
  const acts = useWarehouseTransferRow(transfer, teamId);

  return (
    <>
      {children(acts)}
      {acts.dialog}
    </>
  );
}

/** One step's count over the list — its own read, so a slow one holds up no other. */
function TransferCountCard({
  lead,
  alone,
  phone,
  icon,
  label,
  note,
  tone,
  count,
  testId,
}: {
  tone?: Tone;
  lead: boolean;
  alone: boolean;
  phone: boolean;
  icon: LucideIcon;
  label: string;
  note: string;
  count: Parameters<typeof useWarehouseTransferCount>[0];
  testId: string;
}) {
  const { t } = useTranslation();
  const query = useWarehouseTransferCount(count);

  return (
    <SummaryCard
      emphasis={lead}
      large
      small={phone}
      wide={phone && alone}
      icon={icon}
      label={label}
      value={query.data ?? "—"}
      unit={t("warehouseTransfer.stat.unit")}
      note={note}
      valueTone={tone && (query.data ?? 0) > 0 ? tone : undefined}
      testId={testId}
    />
  );
}
