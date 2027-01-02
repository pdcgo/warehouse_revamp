import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Collapsible,
  Flex,
  Heading,
  HStack,
  Icon,
  Skeleton,
  Span,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  BadgeCheck,
  Ban,
  ClipboardCheck,
  Download,
  Handshake,
  List,
  Package,
  PackageCheck,
  PackageX,
  Plus,
  SearchX,
  ShoppingBag,
  ShoppingBasket,
  ShoppingCart,
  Store,
  Tags,
  TriangleAlert,
  Truck,
  Undo2,
  UserRound,
  Warehouse,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { OrderDateField, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { rpcError } from "../../api/clients";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useOrderCreatorIds, useOrders, useOrderStat } from "../../features/orders/queries";
import { OrderExportView, useOrderExport } from "../../features/orders/useOrderExport";
import type { OrderFilters } from "../../features/orders/queries";
import { orderSummaryRows, orderSummaryTotal } from "../../features/orders/stat";
import {
  ALL_STAGE,
  ORDER_STAGES,
  orderStage,
  SELLER_TABS,
  sellerTabOf,
  stageOfStatus,
  WAREHOUSE_GROUP,
  WAREHOUSE_STAGES,
} from "../../features/orders/stages";
import { StageTabs, WarehouseStageTabs, WHOLE_GROUP } from "../../features/orders/StageTabs";
import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import {
  AwbCell,
  CreatedCell,
  DateCell,
  FoundBuyer,
  MpDateCell,
  MarginCell,
  MpTotalCell,
  OrderNumber,
  SellerCell,
  ShopRefCell,
  SpendCell,
} from "../../features/orders/OrderRowCells";
import { deadlineUrgency, hoursFromNow, orderDeadline, orderPlatformDate } from "../../features/orders/deadline";
import { OrderRowMenu } from "./components/OrderRowActions";
import { OrderUnits } from "./components/OrderUnits";
import { SellerOrderPhoneBlock, SettlementMissingBadge } from "./components/SellerOrderPhoneBlock";
import { mayFixOrderShop } from "../../features/orders/shopFix";
import { actingTeamFor } from "../../features/orders/actingTeam";
import { NO_SHOPS, useShopsByIds } from "../../features/shops/queries";
import { useTeams } from "../../features/teams/queries";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { HoldHint } from "../../components/chrome/HoldHint";
import { SectionNav } from "../../components/chrome/SectionNav";
import { FilterChipSet, FilterChips } from "../../components/chrome/FilterChips";
import { FilterGroup } from "../../components/chrome/FilterPanel";
import { type AppliedFilter, FilterBar, FilterField, FilterMore, SettledSearch } from "../../components/chrome/FilterBar";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { ShopSelect } from "../../components/pickers/ShopSelect";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { useTypists } from "../../features/orders/typists";
import { idsOnceRead, useNamedPeople, useScreenPeople } from "../../features/users/queries";
import { TeamSelect } from "../../components/teams/TeamSelect";
import {
  ALL_DATES,
  DateRangePicker,
  dateRangeLabel,
  isAllDates,
  resolveRange,
} from "../../components/datetime/DateRangePicker";
import {
  boolCodec,
  dateRangeCodec,
  enumCodec,
  idCodec,
  oneOfCodec,
  optionalCodec,
  textCodec,
  useUrlState,
} from "../../lib/urlState";
import { OrderSummary } from "../../features/orders/OrderSummary";
import { orderFee } from "../../features/orders/margin";
import { orderBuyerPaid, orderSale } from "../../features/orders/orderSale";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { OrderTagFilter } from "../../features/orders/tags/OrderTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfOrder } from "../../features/orders/tags/orderTags";
import { NO_ORDER_TAGS, useOrderTagCatalogue } from "../../features/orders/tags/tagQueries";
import { fromHere } from "../../lib/cameFrom";
import { ROW_OPENS } from "../../lib/motion";
import { personName } from "../../lib/users";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// How the status tab and the creator are spelled in the URL — only a real one is read back.
const STAGE_CODEC = oneOfCodec<string>([ALL_STAGE, WAREHOUSE_GROUP, ...ORDER_STAGES.map((item) => item.id)]);
const CREATOR_CODEC = optionalCodec(idCodec);

// THE DATES THE WINDOW CAN MEAN (`the-order-list-filters-by-seven-dates`) — when it was created, the order date the form
// asks for, and the FIRST time it entered each status a person asks "when" about. The others (Perlu konfirmasi, Dikirim,
// Bermasalah, Hilang, Retur diterima, Batal) are left out: nobody looks for "the orders that went missing last week" by
// the day they went missing, and seven pills already wrap twice. Every one reaches the server as its `OrderDateField`.
const ORDER_DATE_TYPES = ["created", "mp", "processed", "packed", "shipping", "completed", "return"] as const;
type OrderDateType = (typeof ORDER_DATE_TYPES)[number];
const DATE_TYPE_CODEC = oneOfCodec<OrderDateType>([...ORDER_DATE_TYPES]);

// What each date type asks the server to read: the row's own dates, or the FIRST timeline row into a status.
const DATE_FIELDS: Record<OrderDateType, OrderDateField> = {
  created: OrderDateField.CREATED,
  mp: OrderDateField.PLATFORM_CREATED,
  processed: OrderDateField.ENTERED_PROCESSED,
  packed: OrderDateField.ENTERED_PACKED,
  shipping: OrderDateField.ENTERED_SHIPPING,
  completed: OrderDateField.ENTERED_COMPLETED,
  return: OrderDateField.ENTERED_RETURN,
};

/** What Proses Gudang lists: the five statuses under it. */
const WAREHOUSE_STATUSES = WAREHOUSE_STAGES.map((item) => item.status);

/** A phone's status pill carries an icon — the order page's own for its steps (OrderTrail). */
const STAGE_ICON: Record<string, LucideIcon> = {
  [WAREHOUSE_GROUP]: Warehouse,
  // The warehouse's steps carry its own list's icons, as they carry its names.
  pending: ClipboardCheck,
  processed: ShoppingBasket,
  picked: Package,
  packed: PackageCheck,
  shipping: Handshake,
  shipped: Truck,
  completed: BadgeCheck,
  problem: TriangleAlert,
  lost: PackageX,
  return: Undo2,
  return_completed: Undo2,
  cancel: Ban,
};

/** What the Filter panel holds — a desktop's draft, applied by Terapkan. */
interface FoldedFilters {
  marketplace: Marketplace;
  tagIds: bigint[];
  notOpened: boolean;
}

const NO_FOLDED: FoldedFilters = { marketplace: Marketplace.UNSPECIFIED, tagIds: [], notOpened: false };

/** The status a date type is the entry into, or undefined for Dibuat and Tanggal order. */
function dateTypeStage(type: OrderDateType) {
  return type === "created" || type === "mp" ? undefined : orderStage(type);
}

// THE SELLING TEAM'S ORDER LIST — `/orders`, laid out as its restock list and its rows as the warehouse's order list:
//
//   Pesanan                                                             [⬇ Ekspor] [＋ Pesanan Baru]
//   Pesanan dari toko tim ini, …
//   [⌕ Cari …        ] [🏬 Semua gudang ⌄] [🏪 Semua toko ⌄] [👤 Dibuat oleh ⌄] [📅 Dibuat · … ⌄] [⚙ Filter] [↺ Reset]
//   Semua · Proses Gudang · Dikirim · Selesai · …                               [Statistik ⌄]
//   (Semua) (Perlu konfirmasi) (Pengambilan) (Pengemasan) …      ← only under Proses Gudang
//   #110  (S) Melati Official   [JNE]           Rp 191.440   Rp 303.500      [Selesai dikemas]  +  …
//         SP-2410-1002 ⧉        AJ0954… ⧉ ↗                  Rp 112.060 · 36,9%
//
// THE STRIP KEEPS WHAT EVERY VISIT USES — the search, the warehouse, the shop, who typed it in, the dates — and the rest fold
// behind one Filter button: the marketplace, the tags, the settlement that never opened. On a desktop that panel is a DRAFT
// until Terapkan; what it narrows by is named as chips under the strip. Every filter reaches the server.
//
// A PHONE reads each order as a card (SellerOrderPhoneBlock): a tap opens it, a hold opens its acts; its statuses are
// pills on as many rows as they need.
//
// THE ORDERS WHOSE SETTLEMENT ACCOUNT NEVER OPENED (a-missing-account-is-found-by-its-opened-at, design accepted in
// the-settlement-missing-badge-is-accepted): a *Settlement not opened* filter (`OrderListFilter.settlement_not_opened`)
// and a *No settlement* badge on each such row, for every reader of this list.
export function SellerOrdersPage() {
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();
  const location = useLocation();
  const { current } = useTeam();
  // Export and New Order are both writes — the export stores a file (the-admin-team-monitors-read-only).
  const writable = canWrite(current);
  const navigate = useNavigate();

  // THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from an
  // order, opens the same narrowed list. Written with `replace`, so Back leaves the screen rather than walking the tabs.
  const [tab, setTab] = useUrlState<string>("status", ALL_STAGE, STAGE_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // The filters above the tabs. Every one REACHES THE SERVER — the list is paginated, so a client-side filter
  // would narrow the loaded page only and leave the pager counting the whole set — the date filter's seven dates included.
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [shopId, setShopId] = useUrlState("shop", 0n, idCodec);
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const [creatorId, setCreatorId] = useUrlState<bigint | undefined>("creator", undefined, CREATOR_CODEC);
  const [marketplace, setMarketplace] = useUrlState("market", Marketplace.UNSPECIFIED, enumCodec(MARKETPLACES));
  const [range, setRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [dateType, setDateType] = useUrlState<OrderDateType>("date", "created", DATE_TYPE_CODEC);
  // The orders whose settlement account never opened (the-settlement-missing-badge-is-accepted).
  const [notOpened, setNotOpened] = useUrlState("unopened", false, boolCodec);
  // ORDER TAGS (backlog #100, the-order-tags-prototype-is-accepted): the pick lives in the address like every filter
  // (`?tag=1,2`) and goes to the server as `tag_ids` — an order shown when it carries ANY of the picked, inside the list's
  // one scope, so the rows, the tab counts, the Statistik and Ekspor narrow alike.
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);

  // THE STATISTICS ARE SHUT UNTIL ASKED (owner, `the-statistics-are-shut-and-read-when-opened`) — page state, never the
  // URL or storage: every visit opens on the list with the figures shut, and nothing is read for them until they open.
  const [statsOpen, setStatsOpen] = useState(false);

  const teamId = current?.teamId;
  // The Tag filter's options — the orders' one list, every team's (OrderTagList, a picker feed).
  const tagCatalogue = useOrderTagCatalogue(teamId).data ?? NO_ORDER_TAGS;

  // A shop belongs to a SELLING team. This list is read from both ends (#151) — a warehouse sees the
  // orders shipping from it — and a warehouse holds no shops, so the picker would be an empty control
  // that never filters anything.
  //
  // ⚠ The test is NOT-A-WAREHOUSE, not IS-SELLING: the ROOT team is neither, and gating on
  // `=== SELLING` hid the filter from root and admin, who use this screen like anyone else.
  const canFilterByShop = !!current && current.teamType !== TeamType.WAREHOUSE;

  // WHICH OWNER THE ROW LEADS WITH — a separate question from whether the FILTER is offered, and the
  // two answers differ for root and admin.
  //
  // ⚠ ONLY A SELLING TEAM HAS SHOPS OF ITS OWN, so only there does a shop name tell two rows apart.
  // A warehouse sees many sellers' orders; root and admin see everyone's (owner: *"root bisa liat
  // team"*) — for all three the useful headline is the TEAM that sold it, and a Shop column would be
  // blank on every row. The filter above stays as it was decided: offered to anyone but a warehouse.
  const rowShowsShop = !!current && current.teamType === TeamType.SELLING;

  // THE FILTER PANEL'S DRAFT — on a desktop its controls change this, not the list: Terapkan applies it, Reset empties it, and
  // opening the panel copies what is applied into it (the-warehouse-filters-fold-behind-one-button).
  const [draft, setDraft] = useState<FoldedFilters>(NO_FOLDED);
  const seedDraft = () => setDraft({ marketplace, tagIds, notOpened });
  const applyDraft = () =>
    refilter(() => {
      setMarketplace(draft.marketplace);
      setTagIds(draft.tagIds);
      setNotOpened(draft.notOpened);
    });

  // Settled by the search box itself (SettledSearch, #501): a word is one read, and a key draws the box alone, never
  // this page.
  const settledSearch = search.trim();

  const filters: OrderFilters = useMemo(() => {
    // THE WINDOW READS THE DATE THE TRIGGER NAMES (the-order-list-filters-by-seven-dates): the row's created_at, the
    // platform's order date, or the first time the order entered a status — read off its timeline by the server.
    const { fromUnix, toUnix } = resolveRange(range);
    const dateField = DATE_FIELDS[dateType];

    return {
      search: settledSearch,
      shopId: canFilterByShop ? shopId : 0n,
      fromUnix,
      toUnix,
      createdByUserId: creatorId ?? 0n,
      marketplace,
      warehouseId,
      dateField,
      settlementNotOpened: notOpened,
      tagIds,
    };
  }, [settledSearch, shopId, canFilterByShop, range, dateType, creatorId, marketplace, warehouseId, notOpened, tagIds]);

  // The "created by" filter's people: everyone who typed in an order this team may list
  // (a-who-filter-lists-the-people-on-its-rows) — Customer Service asks it too. Their ids here; their names below, in the
  // page's one read of its people.
  const creatorIds = useOrderCreatorIds({ teamId });

  const stage = orderStage(tab);

  // WHICH STATUS THE EXTRA DATE COLUMN DATES. A status date type wins — it is the date the window is about, so the
  // rows show it; with Dibuat or Tanggal order (both already columns) it is the tab's status, as before.
  const dateStage = dateTypeStage(dateType) ?? stage;

  // A tab IS one status (one-tab-per-status), so it always narrows the table; All narrows nothing. Proses Gudang is the
  // warehouse's five at once, until one of its sub tabs is picked.
  const listStatus = stage ? stage.status : OrderStatus.UNSPECIFIED;
  const inGroup = tab === WAREHOUSE_GROUP;
  const listStatuses = inGroup ? WAREHOUSE_STATUSES : undefined;

  const exporter = useOrderExport();

  const query = useOrders({
    teamId,
    page,
    pageSize,
    status: listStatus,
    statuses: listStatuses,
    filters,
  });
  // ⚠ READ ONLY WHILE OPEN. Shut, the census is not asked at all — entering the page costs the list and nothing else.
  // Open, it follows the filter bar like the list does (its key carries the filters); shut again, it stops.
  const statQuery = useOrderStat({ teamId, filters, enabled: statsOpen });


  // Any filter change restarts at page 1: the page number belongs to the old result set, and page 4
  // of a narrower one is usually empty — which reads as "nothing matched" when plenty did.
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // Whether ANYTHING is narrowing the list. Read off the live controls rather than off `filters`, so
  // Clear appears the moment somebody types instead of after the debounce.
  //
  // How many controls are narrowing the list — the number on the phone's Filter button.
  const filterCount = [
    search.trim() !== "",
    shopId > 0n,
    warehouseId > 0n,
    creatorId !== undefined,
    marketplace !== Marketplace.UNSPECIFIED,
    !isAllDates(range),
    notOpened,
    tagIds.length > 0,
  ].filter(Boolean).length;
  const filtered = filterCount > 0;
  // The ones behind the desktop's Filter button — its number, what is applied.
  const moreCount = [marketplace !== Marketplace.UNSPECIFIED, tagIds.length > 0, notOpened].filter(Boolean).length;

  // THE ROWS' SHOPS — ShopByIds, one read per page whichever team reads it: the root team's rows are other teams' shops. The
  // filtered shop is read with them, so its chip has its name while no row is its.
  const shopNames =
    useShopsByIds({ shopIds: [...(query.data?.orders ?? []).map((order) => order.shopId), shopId] }).data ?? NO_SHOPS;
  // The teams by id — the root team's Tim column, and the filtered warehouse's name on a phone's chip.
  const teams = useTeams({ page: 1, pageSize: 200, reference: true, enabled: !rowShowsShop || (isMobile && warehouseId > 0n) });
  const teamOf = (id: bigint) => teams.data?.teams.find((team) => team.id === id);

  // WHEN IT ENTERED THE STATUS THE COLUMN NAMES. Under a status DATE (the-order-list-filters-by-seven-dates) it is the
  // date the window read — `date_entered_at_unix`, the FIRST entry into that status — on every row, whether or not the
  // order is still in it. Under a status TAB alone (a-filtered-status-shows-its-own-date) it is `status_at_unix`, which
  // dates the CURRENT status, so every row of the tab has it. 0 is "no timeline row records the move", shown as nothing
  // rather than as 1970.
  function stageDateOf(o: { status: OrderStatus; statusAtUnix: bigint; dateEnteredAtUnix: bigint }) {
    const at = dateTypeStage(dateType)
      ? o.dateEnteredAtUnix
      : dateStage && stageOfStatus(o.status)?.id === dateStage.id
        ? o.statusAtUnix
        : 0n;

    return at > 0n ? at : undefined;
  }

  // THE SUMMARY'S OWN READING of the same census, one row per status in tab order so the strip and
  // the tabs read down the page in the same sequence. Every figure is the server's: the units, and the
  // margin's inputs over exactly the orders it can be taken over (`OrderStatusCount`).
  // Proses Gudang is ONE row, the warehouse's five piles together; they are read one by one inside its card.
  const summaryRows = useMemo(
    () =>
      orderSummaryRows(
        statQuery.data,
        SELLER_TABS.map((id) => ({ key: id, statuses: id === WAREHOUSE_GROUP ? WAREHOUSE_STATUSES : orderStage(id)!.statuses })),
      ),
    [statQuery.data],
  );
  const warehouseRows = useMemo(
    () => orderSummaryRows(statQuery.data, WAREHOUSE_STAGES.map((item) => ({ key: item.id, statuses: item.statuses }))),
    [statQuery.data],
  );

  const summaryTotal = useMemo(
    () => orderSummaryTotal(summaryRows),
    [summaryRows],
  );
  const orders = query.data?.orders ?? [];
  const exportList = () =>
    teamId !== undefined && void exporter.start({ teamId, filters, status: listStatus, statuses: listStatuses, view: OrderExportView.SELLER });
  const newOrder = () => navigate("/orders/new");
  const openOrder = (id: bigint) => navigate(`/orders/${id}`, { state: fromHere(location) });
  const tabLabel = (id: string) => t(id === WAREHOUSE_GROUP ? "orders.tab.warehouse" : `orders.stage.${id}`);
  // A status picked — its tab on a desktop, its pill on a phone.
  const pickTab = (value: string) => refilter(() => setTab(value));
  const totalItems = query.data?.totalItems ?? 0;

  // THE PAGE'S PEOPLE, ONE UserByIDs (#133): the "created by" filter's and whoever typed each row in — two id sets, named
  // by one read of both, each picking its own (useScreenPeople).
  const people = useScreenPeople([
    idsOnceRead(creatorIds, (ids) => ids),
    idsOnceRead(query, (data) => data.orders.map((o) => o.createdByUserId)),
  ]);
  const creators = useNamedPeople(creatorIds.data, people);
  const typistOf = useTypists(orders, people);
  const loading = query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // Every filter back to its start — the strip's Reset and a no-match hint's, one function. The tab stays: it is the status
  // being read, not a filter laid over it.
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setShopId(0n);
      setWarehouseId(0n);
      setCreatorId(undefined);
      setMarketplace(Marketplace.UNSPECIFIED);
      setRange(ALL_DATES);
      setDateType("created");
      setNotOpened(false);
      setTagIds(NO_TAGS);
    });

  const dateTypeLabel = (type: OrderDateType) =>
    type === "created" || type === "mp" ? t(`orders.dateType.${type}`) : t(`orders.stage.${type}`);
  const group = (key: string) => t(`orders.filterGroup.${key}`);
  // WHAT THE PANEL IS NARROWING, NAMED (active-filters-are-a-line-of-chips-under-the-strip) — in its order, each with an ×
  // that sets it back at once. On a phone the strip's own — the warehouse, the shop, who typed it in, the dates — are in the
  // sheet too, so they are named as well.
  const applied: AppliedFilter[] = [
    ...(isMobile && warehouseId > 0n
      ? [
          {
            id: "warehouse",
            group: group("warehouse"),
            label: teamOf(warehouseId)?.name ?? `#${warehouseId}`,
            onRemove: () => refilter(() => setWarehouseId(0n)),
          },
        ]
      : []),
    ...(isMobile && shopId > 0n
      ? [{ id: "shop", group: t("orders.shop"), label: shopNames.get(shopId.toString())?.name ?? `#${shopId}`, onRemove: () => refilter(() => setShopId(0n)) }]
      : []),
    ...(isMobile && creatorId !== undefined
      ? [
          {
            id: "creator",
            group: group("creator"),
            label: personName(creators?.find((person) => person.id === creatorId), t("restock.table.userRef", { id: creatorId.toString() })),
            onRemove: () => refilter(() => setCreatorId(undefined)),
          },
        ]
      : []),
    ...(isMobile && !isAllDates(range)
      ? [{ id: "date", group: dateTypeLabel(dateType), label: dateRangeLabel(range, t, i18n.language), onRemove: () => refilter(() => setRange(ALL_DATES)) }]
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
    ...tagIds.map((id) => ({
      id: `tag-${id}`,
      group: group("tag"),
      label: tagCatalogue.find((tag) => tag.id === id)?.name ?? `#${id}`,
      onRemove: () => refilter(() => setTagIds(tagIds.filter((other) => other !== id))),
    })),
    ...(notOpened
      ? [{ id: "settlement", group: group("settlement"), label: group("settlementNotOpened"), onRemove: () => refilter(() => setNotOpened(false)) }]
      : []),
  ];

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("orders.title")}</Heading>
        <Text color="fg.muted" data-testid="orders-no-team">
          {t("orders.selectTeamView")}
        </Text>
      </Stack>
    );
  }

  // ONE ROW PER ORDER — a table on a desktop, a card on a phone. Both hang off OrderRowMenu: what the order offers, and the
  // dialogs behind it.
  function rows() {
    const list = orders.map((o) => {
      // The marketplace's own ship-by time — undefined when it set none, or once the parcel has left.
      const deadline = orderDeadline(o);
      const overdue = deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue";
      // From the ROOT team every action is sent as the row's own selling team
      // (root-manages-every-teams-orders-from-the-root-team).
      const actingTeam = actingTeamFor(current!, o);
      const shop = shopNames.get(o.shopId.toString());
      const stageDate = stageDateOf(o);

      return (
        <OrderRowMenu
          key={o.id.toString()}
          teamId={actingTeam}
          order={o}
          stage={stageOfStatus(o.status)?.id}
          warehouseId={o.warehouseId}
          shopFixable={rowShowsShop && mayFixOrderShop({ writable, teamId: actingTeam, order: o })}
          phone={isMobile}
        >
          {(row) =>
            isMobile ? (
              <SellerOrderPhoneBlock
                order={o}
                teamId={actingTeam}
                shop={shop}
                team={rowShowsShop ? undefined : (teamOf(o.teamId)?.name ?? "")}
                typist={typistOf(o.createdByUserId)}
                deadline={deadline}
                overdue={overdue}
                platformDate={orderPlatformDate(o)}
                stageDate={dateStage && stageDate !== undefined ? { label: t(`orders.stage.${dateStage.id}`), unix: stageDate } : undefined}
                term={settledSearch}
                onOpen={() => openOrder(o.id)}
                onHold={row.onHold}
              />
            ) : (
              // IT OPENS THE ORDER, SO IT LIGHTS UP under the pointer (a-row-that-opens-its-record-lights-up). Past its
              // ship-by time the row is pale red, a step darker under the pointer (a-deadline-is-loud-or-it-is-nothing).
              <Table.Row
                {...ROW_OPENS}
                {...(overdue ? { bg: "error.subtle", _hover: { "& > td": { bg: "error.muted" } } } : {})}
                data-testid={`order-row-${o.id}`}
                data-overdue={overdue ? "true" : undefined}
                onClick={() => openOrder(o.id)}
              >
                <Table.Cell maxW="10rem" data-testid={`open-order-${o.id}`}>
                  <Span fontWeight="medium" whiteSpace="nowrap" fontVariantNumeric="tabular-nums">
                    <OrderNumber id={o.id} term={settledSearch} />
                  </Span>
                  <FoundBuyer order={o} term={settledSearch} testId={`order-found-buyer-${o.id}`} />
                </Table.Cell>

                {/* The root team reads every team's orders, so whose it is comes first. */}
                {!rowShowsShop && (
                  <Table.Cell minW="24" maxW="12rem">
                    <SellerCell
                      name={teamOf(o.teamId)?.name ?? ""}
                      code={teamOf(o.teamId)?.teamCode}
                      testId={`order-team-${o.id}`}
                      codeTestId={`order-team-code-${o.id}`}
                    />
                  </Table.Cell>
                )}

                {/* THE STOREFRONT OVER ITS NAME FOR THE ORDER. */}
                <Table.Cell>
                  <ShopRefCell shop={shop} orderRefId={o.orderExternalRefId} highlight={settledSearch} />
                </Table.Cell>

                <Table.Cell>
                  <AwbCell channelId={o.shipmentChannelId} code={o.receiptCode} highlight={settledSearch} tracked />
                </Table.Cell>

                <Table.Cell>
                  <OrderUnits order={o} teamId={actingTeam} />
                </Table.Cell>

                {/* total beli = goodsCost + the frozen fee. */}
                <Table.Cell textAlign="end">
                  <SpendCell goodsCost={o.goodsCost} fees={orderFee(o)} />
                </Table.Cell>

                <Table.Cell textAlign="end">
                  <MpTotalCell sale={orderSale(o)} buyerPaid={orderBuyerPaid(o)} />
                </Table.Cell>

                {/* Right after the two it is made of (the-margin-is-mp-minus-total-beli). */}
                <Table.Cell textAlign="end">
                  <MarginCell sale={orderSale(o)} goodsCost={o.goodsCost} fees={orderFee(o)} />
                </Table.Cell>

                <Table.Cell>
                  <Stack gap="1" align="start">
                    <OrderStatusBadge status={o.status} />
                    {o.settlementOpenedAtUnix <= 0n && <SettlementMissingBadge orderId={o.id} />}
                  </Stack>
                </Table.Cell>

                {/* THE TAG CELL OPENS UBAH TAG, NOT THE ORDER, for whoever may tag: a round + while it holds none, and the
                    cell alone a step darker under the pointer (a-tag-cell-offers-a-plus-and-opens-its-editor). */}
                <Table.Cell
                  data-testid={`order-tags-cell-${o.id}`}
                  data-opens={row.onTags ? "tags" : undefined}
                  // `&&&` — over the row's own lighting.
                  css={row.onTags ? { "&&&:is(:hover, [data-hover])": { bg: overdue ? "error.emphasized" : "bg.emphasized" } } : undefined}
                  onClick={
                    row.onTags
                      ? (e) => {
                          e.stopPropagation();
                          row.onTags!();
                        }
                      : undefined
                  }
                >
                  {row.onTags && tagsOfOrder(o).length === 0 ? (
                    <Badge
                      colorPalette="gray"
                      variant="subtle"
                      rounded="full"
                      boxSize="6"
                      p="0"
                      justifyContent="center"
                      role="img"
                      aria-label={t("orders.tags.editItem")}
                      data-testid={`order-tags-add-${o.id}`}
                    >
                      <Icon as={Plus} boxSize="3.5" />
                    </Badge>
                  ) : (
                    <RestockTagChips tags={tagsOfOrder(o)} narrow testId={`order-tags-${o.id}`} />
                  )}
                </Table.Cell>

                <Table.Cell fontSize="xs">
                  <CreatedCell unix={o.createdAtUnix} by={typistOf(o.createdByUserId)} isOverride={o.isOverride} />
                </Table.Cell>

                {/* When the buyer ordered, and when it has to be out — both the platform's. */}
                <Table.Cell fontSize="xs">
                  <MpDateCell unix={orderPlatformDate(o)} deadline={deadline} />
                </Table.Cell>

                {dateStage && (
                  <Table.Cell fontSize="xs">
                    <DateCell unix={stageDate} testId="order-placed-stage" />
                  </Table.Cell>
                )}

                {/* THE ROW'S ACTS, all behind its ⋯. A click beside it is a near-miss, not a wish to leave the list. */}
                <Table.Cell textAlign="end" whiteSpace="nowrap" ps="1" onClick={(e) => e.stopPropagation()}>
                  {row.dots}
                </Table.Cell>
              </Table.Row>
            )
          }
        </OrderRowMenu>
      );
    });

    if (isMobile) {
      return (
        <Stack gap="3" data-testid="orders-table">
          {writable && <HoldHint testId="orders-hold-hint" />}
          {list}
        </Stack>
      );
    }

    return (
      // A dozen columns do not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        {/* Its columns stand 12px apart, not 16: thirteen of them, whole, in a 1366 window beside the sidebar. */}
        <Table.Root size="sm" data-testid="orders-table" css={{ "& th, & td": { paddingInline: "1.5" } }}>
          <Table.Header>
            {/* The restock list's order: which, whose, how it travels; the money; where it has got to, its tags, its dates. */}
            <Table.Row>
              {/* The number leads; its heading is only spoken (the-id-column-has-no-heading). */}
              <Table.ColumnHeader aria-label={t("orders.numberColumn")} />
              {!rowShowsShop && <Table.ColumnHeader>{t("orders.team")}</Table.ColumnHeader>}
              <Table.ColumnHeader>{t("orders.shop")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.shipment")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("orders.units.column")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("orders.cost")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("orders.totalMpColumn")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("orders.margin")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.status")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("orders.tags.column")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.created")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("orders.placedMpColumn")}</Table.ColumnHeader>
              {/* Only while a status is filtered, by its tab or by the date's type (a-filtered-status-shows-its-own-date). */}
              {dateStage && (
                <Table.ColumnHeader>{t("orders.stageDateColumn", { status: t(`orders.stage.${dateStage.id}`) })}</Table.ColumnHeader>
              )}
              <Table.ColumnHeader textAlign="end">{t("orders.actions")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>{list}</Table.Body>
        </Table.Root>
      </Box>
    );
  }

  // The Statistik button — the end of the tab row on a desktop, an icon beside Filter on a phone
  // (a-statistics-button-ends-the-tab-row). One mounts, so its test id is the same on both.
  const statsToggle = (
    <StatsToggle
      open={statsOpen}
      onToggle={() => setStatsOpen((open) => !open)}
      label={t("orders.summary.toggle")}
      compact={isMobile}
      testId="order-summary-toggle"
    />
  );

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="seller-orders-page">
      <Flex align="flex-start" gap="card">
        {/* THE TITLE AND, UNDER IT, WHAT THE LIST IS — no team badge: the switcher names the team. */}
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("orders.title")}</Heading>
          {/* On a phone one line — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={isMobile} data-testid="orders-subtitle">
            {t(`orders.${rowShowsShop ? "subtitle" : "subtitleAll"}${isMobile ? "Short" : ""}`)}
          </Text>
        </Stack>
        {/* TWO ACTIONS: Export takes the list out, New Order writes one — the brand one. On a phone each is its icon
            (a-phone-header-action-is-an-icon). None while the admin team monitors: the export stores a file, so it is a
            write too (the-admin-team-monitors-read-only). */}
        <HeaderActions
          menuLabel={t("orders.actions")}
          menuTestId="orders-actions"
          actions={[
            writable && {
              id: "export",
              // THE LIST AS A FILE (one-export-is-the-list-as-a-file): this filter and tab, every page of them.
              label: exporter.progress
                ? t("orders.export.running", { done: exporter.progress.done, total: exporter.progress.total })
                : t("orders.export.action"),
              icon: Download,
              testId: "orders-export",
              loading: exporter.running,
              onClick: exportList,
            },
            writable && {
              id: "create",
              label: t("orders.newOrder"),
              icon: Plus,
              primary: true,
              // Its own icon on a phone: the one taken on almost every visit.
              pinned: true,
              testId: "open-create-order",
              onClick: newOrder,
            },
          ]}
        />
      </Flex>

      {/* The strip sits ABOVE the tabs: it narrows which orders exist for the whole screen — the statistics included — and a
          tab picks one status out of what is left. */}
      <FilterBar
        active={filtered}
        count={filterCount}
        applied={applied}
        testId="orders-filters"
        // On a phone the Statistik button is an icon beside Filter (a-statistics-button-ends-the-tab-row).
        actions={isMobile ? statsToggle : undefined}
        onClear={clearFilters}
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("returnList.searchPlaceholder")}
          testId="orders-search"
          fill
        />

        {/* WHICH BUILDING THE GOODS LEAVE FROM. */}
        <FilterField w="13rem" testId="orders-warehouse-filter">
          <TeamSelect
            icon={Warehouse}
            teamType={TeamType.WAREHOUSE}
            value={warehouseId > 0n ? warehouseId : undefined}
            placeholder={t("orders.warehouseAll")}
            // Every option is a warehouse — the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
            showType={false}
            onChange={(id) => refilter(() => setWarehouseId(id))}
          />
        </FilterField>

        {canFilterByShop && (
          <FilterField w="13rem" testId="orders-shop-filter">
            <ShopSelect
              icon={Store}
              // Closed shops too, after the open ones, badged (report-filters-offer-closed-shops).
              asFilter
              teamId={teamId!}
              value={shopId > 0n ? shopId : undefined}
              placeholder={t("orders.shopAll")}
              marketplace={marketplace}
              onChange={(id) => refilter(() => setShopId(id))}
            />
          </FilterField>
        )}

        {/* WHO TYPED THE ORDER — the people on this team's orders, answered by selling_service
            (a-who-filter-lists-the-people-on-its-rows): somebody who has since left still typed last year's in. */}
        <FilterField w="11rem" testId="orders-creator-filter">
          <PersonFilterSelect
            icon={UserRound}
            people={creators}
            error={creatorIds.isError}
            value={creatorId}
            placeholder={t("orders.creatorAll")}
            onChange={(id) => refilter(() => setCreatorId(id))}
          />
        </FilterField>

        {/* WHICH DATE, THEN WHICH WINDOW — one panel (`a-date-type-is-picked-inside-the-range-panel`): Dibuat, Tanggal
            order (the-date-filter-switches-created-or-platform), and the first entry into each of five statuses
            (the-order-list-filters-by-seven-dates). */}
        <FilterField w="auto">
          <DateRangePicker<OrderDateType>
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={ORDER_DATE_TYPES.map((type) => ({ value: type, label: dateTypeLabel(type) }))}
            field={dateType}
            onFieldChange={(v) => refilter(() => setDateType(v))}
            sheetOnPhone
            testId="orders-date"
          />
        </FilterField>

        <FilterMore count={moreCount} onOpen={seedDraft} onApply={applyDraft} onReset={() => setDraft(NO_FOLDED)}>
          {isMobile ? (
            // A PHONE'S SHEET — full-width controls, each applied as it changes (a-phone-filters-from-a-sheet).
            <>
              <FilterField w="15rem" testId="orders-marketplace-filter">
                <MarketplaceSelect
                  icon={ShoppingBag}
                  clearable
                  value={marketplace}
                  placeholder={t("orders.marketplaceAll")}
                  onChange={(m) => refilter(() => setMarketplace(m))}
                />
              </FilterField>
              <FilterField w="15rem" testId="orders-tag-filter">
                <OrderTagFilter icon={Tags} tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
              </FilterField>
              {/* In a field's box, as the controls over it. */}
              <FilterField w="15rem" testId="orders-settlement-missing-filter">
                <Checkbox.Root
                  size="sm"
                  w="full"
                  h="9"
                  px="3"
                  borderWidth="1px"
                  borderRadius="l2"
                  color={notOpened ? "fg" : "fg.muted"}
                  _hover={{ borderColor: "border.fieldHover" }}
                  checked={notOpened}
                  onCheckedChange={(e) => refilter(() => setNotOpened(e.checked === true))}
                  data-testid="orders-settlement-missing"
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control />
                  <Checkbox.Label>{t("orders.settlementMissing.filter")}</Checkbox.Label>
                </Checkbox.Root>
              </FilterField>
            </>
          ) : (
            // A DESKTOP'S PANEL — a small set is chips, a growing one a search select; all of it the draft until Terapkan.
            <>
              <FilterGroup label={group("marketplace")} testId="orders-marketplace-filter">
                <FilterChips
                  value={draft.marketplace}
                  all={Marketplace.UNSPECIFIED}
                  allLabel={t("common.all")}
                  options={MARKETPLACES.map((m) => ({ value: m, label: marketplaceLabel(m), leading: <BrandLogo marketplace={m} /> }))}
                  ariaLabel={group("marketplace")}
                  onChange={(m) => setDraft((d) => ({ ...d, marketplace: m }))}
                  testId="orders-marketplace-chip"
                />
              </FilterGroup>
              {/* THE TAGS — several at once, an order shown when it carries ANY. */}
              <FilterGroup label={group("tag")} testId="orders-tag-filter">
                <FilterChipSet
                  value={draft.tagIds.map(String)}
                  allLabel={t("common.all")}
                  options={tagCatalogue.map((tag) => ({ value: tag.id.toString(), label: tag.name }))}
                  ariaLabel={group("tag")}
                  onChange={(ids) => setDraft((d) => ({ ...d, tagIds: ids.map((id) => BigInt(id)) }))}
                  testId="orders-tag-chip"
                />
              </FilterGroup>
              {/* The orders whose settlement account never opened (a-missing-account-is-found-by-its-opened-at). */}
              <FilterGroup label={group("settlement")} testId="orders-settlement-missing-filter">
                <FilterChips
                  value={draft.notOpened ? "on" : "all"}
                  all="all"
                  allLabel={t("common.all")}
                  options={[{ value: "on", label: group("settlementNotOpened") }]}
                  ariaLabel={group("settlement")}
                  onChange={(v) => setDraft((d) => ({ ...d, notOpened: v === "on" }))}
                  testId="orders-settlement-chip"
                />
              </FilterGroup>
            </>
          )}
        </FilterMore>
      </FilterBar>

      {/* The tabs and the statistics under them are ONE block — shut, the strip leaves no gap of its own. */}
      <Box>
      {isMobile ? (
        // A PHONE'S STATUSES ARE PILLS, as many rows as they need — every one in sight, as on the other lists.
        <SectionNav
          compact
          wrap
          select
          sections={[
            { key: ALL_STAGE, label: t("orders.tab.allStatus"), icon: List },
            ...SELLER_TABS.map((id) => ({ key: id, label: tabLabel(id), icon: STAGE_ICON[id] ?? List })),
          ]}
          ariaLabel={t("orders.tab.nav")}
          active={sellerTabOf(tab)}
          onSelect={pickTab}
          testIdOf={(key) => `orders-tab-${key}`}
        />
      ) : (
        // THE STATISTIK BUTTON ENDS THE TAB ROW on a desktop (a-statistics-button-ends-the-tab-row).
        <StageTabs value={tab} onSelect={pickTab} end={statsToggle} />
      )}

      {/* PROSES GUDANG'S OWN ROW — its sub tabs, under the tab they belong to. On a phone a line parts them from the
          statuses' pills, which would otherwise read on into them. */}
      {sellerTabOf(tab) === WAREHOUSE_GROUP && (
        <Box {...(isMobile ? { mt: "3", pt: "3", borderTopWidth: "1px" } : { pt: "card" })}>
          {isMobile ? (
            <SectionNav
              compact
              wrap
              select
              sections={[
                { key: WAREHOUSE_GROUP, label: t("common.all"), icon: List },
                ...WAREHOUSE_STAGES.map((stage) => ({ key: stage.id, label: tabLabel(stage.id), icon: STAGE_ICON[stage.id] ?? List })),
              ]}
              ariaLabel={tabLabel(WAREHOUSE_GROUP)}
              active={tab}
              onSelect={pickTab}
              // The All pill's own id: the tab above is already `orders-tab-warehouse`.
              testIdOf={(key) => `orders-tab-${key === WAREHOUSE_GROUP ? WHOLE_GROUP : key}`}
            />
          ) : (
            <WarehouseStageTabs value={tab} onSelect={pickTab} />
          )}
        </Box>
      )}

      {/* BY STATUS FIRST (owner), and BELOW THE STATUS FILTER — the tab strip above decides which
          pile the measure line describes, so the summary reads as the answer to the control right
          above it rather than as a control of its own.

          ⚠ IT NAVIGATES NOTHING AND FILTERS NOTHING (owner). The cards are a breakdown to look at;
          the tabs are how a status is chosen. Two controls doing one job is what this avoids.

          ⚠ NO 30-DAY TILES any more. Every figure follows the filter bar's date range, so the screen
          has ONE window instead of two; the old pair was labelled "30d" while the filter silently
          narrowed them to whatever was picked. */}
      {/* SHUT BY DEFAULT (`the-statistics-are-shut-and-read-when-opened`): the Statistik button ends the tab row, and the
          strip is mounted — and read — only while it is open. */}
      <Collapsible.Root open={statsOpen} lazyMount unmountOnExit>
        <Collapsible.Content>
          <Box pt="card">
            {statQuery.isPending ? (
              // The first read after opening: the strip's shape, not a strip of zeros that reads as "nothing sold".
              <HStack gap="card" role="status" aria-label={t("common.loading")} data-testid="order-summary-loading">
                {Array.from({ length: 5 }, (_, i) => (
                  <Skeleton key={i} h="20" flex="1" borderRadius="l2" />
                ))}
              </HStack>
            ) : (
              <OrderSummary
                rows={summaryRows}
                total={summaryTotal}
                selectedKey={tab}
                badge={(row) => {
                  const item = orderStage(row.key);

                  return item ? <OrderStatusBadge status={item.status} /> : <Badge colorPalette="sky">{tabLabel(row.key)}</Badge>;
                }}
                nameOf={(row) => tabLabel(row.key)}
                underOf={(row) => (row.key === WAREHOUSE_GROUP ? warehouseRows : undefined)}
              />
            )}
          </Box>
        </Collapsible.Content>
      </Collapsible.Root>
      </Box>

      <Tabs.Root value={tab}>
        <Tabs.Content value={tab} pt="0">
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="orders-error">
                {error}
              </Text>
            )}

            {/* The first load shows the table's shape and its rows fade in, once — a tab or a filter changing keeps
                them mounted, so nothing fades again (a-filter-answers-as-it-changes). */}
            {loading ? (
              <ListSkeleton testId="orders-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={query.isFetching && !query.isPending}>{orders.length > 0 && rows()}</RefreshOverlay>
              </Box>
            )}

            {!loading && orders.length === 0 && !error && (
              // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — the filters to clear, or the first order to make.
              <EmptyHint
                icon={filtered ? SearchX : ShoppingCart}
                title={
                  filtered
                    ? t("orders.noOrdersMatching")
                    : tab === ALL_STAGE
                      ? t("orders.noOrders")
                      : t("orders.noOrdersInStatus", { status: tabLabel(tab) })
                }
                description={filtered ? t("emptyHint.noMatch") : tab === ALL_STAGE ? t("orders.noOrdersHint") : undefined}
                action={
                  filtered ? (
                    <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
                      {t("common.clearFilters")}
                    </Button>
                  ) : tab === ALL_STAGE && writable ? (
                    <Button colorPalette="brand" data-testid="open-create-order-empty" onClick={newOrder}>
                      <Icon as={Plus} boxSize="4" />
                      {t("orders.newOrder")}
                    </Button>
                  ) : undefined
                }
                testId="orders-empty"
              />
            )}

            {/* THE PAGES GROW AS THEY ARE OPENED (every-list-pages-with-the-growing-pager). */}
            {!loading && (
              <GrowingPager
                page={page}
                onPageChange={setPage}
                hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
                resetKey={[
                  tab,
                  settledSearch,
                  shopId,
                  warehouseId,
                  creatorId ?? "",
                  marketplace,
                  dateRangeCodec.encode(range),
                  dateType,
                  notOpened,
                  TAGS_CODEC.encode(tagIds),
                  pageSize,
                ].join("|")}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
                testId="orders-pager"
              />
            )}
          </Stack>
        </Tabs.Content>
      </Tabs.Root>
    </Stack>
  );
}
