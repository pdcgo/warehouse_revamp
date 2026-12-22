import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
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
  Spacer,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import { CircleAlert, Download, Plus, SearchX, ShoppingCart, Upload } from "lucide-react";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { OrderDateField, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { rpcError } from "../../api/clients";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useOrderCreatorIds, useOrders, useOrderStat } from "../../features/orders/queries";
import { OrderExportView, useOrderExport } from "../../features/orders/useOrderExport";
import type { OrderFilters } from "../../features/orders/queries";
import { orderSummaryRows, orderSummaryTotal } from "../../features/orders/stat";
import { ALL_STAGE, ORDER_STAGES, orderStage, stageOfStatus } from "../../features/orders/stages";
import { StageTabs } from "../../features/orders/StageTabs";
import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import {
  CreatedCell,
  DateCell,
  MpTotalCell,
  OwnerCell,
  MpDateCell,
  OrderRefCell,
  ReceiptCell,
  SpendCell,
} from "../../features/orders/OrderRowCells";
import { deadlineUrgency, hoursFromNow, orderDeadline, orderPlatformDate } from "../../features/orders/deadline";
import { OrderRowMenu } from "./components/OrderRowActions";
import { mayFixOrderShop } from "../../features/orders/shopFix";
import { actingTeamFor, inRootTeam } from "../../features/orders/actingTeam";
import { useShopOptions } from "../../features/shops/queries";
import { useTeams } from "../../features/teams/queries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ORDERS_LIST_PENDING } from "./pending";
import { Pagination } from "../../components/chrome/Pagination";
import {
  FilterBar,
  FilterField,
  SettledSearch,
} from "../../components/chrome/FilterBar";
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
import { ImportOrdersDialog } from "./components/ImportOrdersDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { CompactActions } from "../../components/chrome/CompactActions";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { OrderTagFilter } from "../../features/orders/tags/OrderTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfOrder } from "../../features/orders/tags/orderTags";
import { NO_ORDER_TAGS, useOrderTagCatalogue } from "../../features/orders/tags/tagQueries";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// How the status tab and the creator are spelled in the URL — only a real one is read back.
const STAGE_CODEC = oneOfCodec<string>([ALL_STAGE, ...ORDER_STAGES.map((item) => item.id)]);
const CREATOR_CODEC = optionalCodec(idCodec);

// THE DATES THE WINDOW CAN MEAN (`the-order-list-filters-by-seven-dates`) — when it was created, the order date the form
// asks for, and the FIRST time it entered each status a person asks "when" about. The others (Menunggu, Dikirim,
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

/** The status a date type is the entry into, or undefined for Dibuat and Tanggal order. */
function dateTypeStage(type: OrderDateType) {
  return type === "created" || type === "mp" ? undefined : orderStage(type);
}

// THE ORDERS LIST, WITH WHAT THE OWNER ASKED IT TO GROW — a PREVIEW (owner).
//
// This is `pages/orders/` plus four things, none of which has a backend yet:
//
//   • EXPORT the list
//   • IMPORT a marketplace's file — per storefront, because each one prints a different sheet
//   • three header actions, each with an icon (New Order was already here)
//   • four more filters — warehouse, the person who created the order, marketplace, shop
//
// ⚠ IT IS A SECOND FILE ON PURPOSE, and a temporary one. The live list at `/orders` is untouched
// while this is looked at; when it is accepted this page replaces it, exactly as `order-create-next`
// became the order form. Nothing here is routed — it is reached from Storybook.
//
// All four filters reach the server: the marketplace (the-filter-gains-seller-marketplace-and-courier), and the
// warehouse, which `OrderListFilter.warehouse_id` carries for exactly this list.
//
// WHY THEY ARE SEARCH SELECTS (owner). A picker over data that grows is typed into; only a static,
// small set stays a plain dropdown. Warehouse and creator and shop all grow, so all three search.
// Marketplace is seven values that change when the company enters a new country — it stays a list.
//
// THE ORDERS WHOSE SETTLEMENT ACCOUNT NEVER OPENED (a-missing-account-is-found-by-its-opened-at, design accepted in
// the-settlement-missing-badge-is-accepted): a *Settlement not opened* filter (`OrderListFilter.settlement_not_opened`)
// and a *No settlement account* badge on each such row, for every reader of this list.
export function SellerOrdersPage() {
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { current } = useTeam();
  // Export, Import and New Order are all three writes — the export stores a file (the-admin-team-monitors-read-only).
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

  const [importing, setImporting] = useState(false);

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

  // A tab IS one status (one-tab-per-status), so it always narrows the table; All narrows nothing.
  const listStatus = stage ? stage.status : OrderStatus.UNSPECIFIED;

  const exporter = useOrderExport();

  const query = useOrders({
    teamId,
    page,
    pageSize,
    status: listStatus,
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

  // ── WHOSE ORDER IS THIS: two lookups, only one of which ever runs ───────────────────────────────
  //
  // A selling team resolves SHOPS; a warehouse resolves TEAMS. Neither list carries the other's
  // names — `OrderList` sends ids only — and each is a single batched read per page, never per row.
  //
  // ⚠ `useTeams` TRUNCATES at its page size, which `TeamByIds` would not. It is what five other list
  // pages already do, so it is what this follows; the day a team list outgrows 200 the fix is to
  // resolve exactly the page's ids instead, the way ProductPickerShell does.
  const shopOptions = useShopOptions({
    teamId: canFilterByShop ? (teamId ?? 0n) : 0n,
  });
  // Only the readers who get the Tim column need team names — a selling team would be resolving its
  // own, twenty times. (It was briefly always-on, to name the fulfilling warehouse; that column is
  // gone.)
  const teamOptions = useTeams({
    page: 1,
    pageSize: 200,
    reference: true,
    enabled: !rowShowsShop,
  });

  const shopNames = useMemo(() => {
    const out = new Map<string, { name: string; marketplace: Marketplace }>();
    for (const shop of shopOptions.data ?? []) {
      out.set(shop.id.toString(), {
        name: shop.name,
        marketplace: shop.marketplace,
      });
    }
    return out;
  }, [shopOptions.data]);

  const teamNames = useMemo(() => {
    const out = new Map<string, { teamName: string; teamType: TeamType }>();
    for (const team of teamOptions.data?.teams ?? []) {
      out.set(team.id.toString(), { teamName: team.name, teamType: team.type });
    }
    return out;
  }, [teamOptions.data]);

  // An id with no resolved name still renders — `ShopItem` and `TeamItem` both fall back to their
  // number rather than a blank cell, which would read as "no shop" instead of "name not loaded".
  function shopOf(shopId: bigint) {
    return shopId > 0n
      ? { shopId, ...shopNames.get(shopId.toString()) }
      : undefined;
  }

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

  function stageBadgeFor(status: OrderStatus) {
    const item = stageOfStatus(status);

    return item ? <OrderStatusBadge status={item.status} /> : undefined;
  }

  // The row's second line: its stage, and beside it a warning when the order's settlement account never
  // opened (`settlement_opened_at_unix` 0). A person fixes it by hand on the order page
  // (a-missing-account-is-fixed-by-hand); the badge is how they find it while scanning.
  function rowBadgesFor(o: { id: bigint; status: OrderStatus; settlementOpenedAtUnix: bigint }) {
    const stageBadge = stageBadgeFor(o.status);

    if (o.settlementOpenedAtUnix > 0n) {
      return stageBadge;
    }

    // One line beside the stage, never a third line in the cell (cells are two lines at most) — on a phone the table
    // scrolls sideways instead.
    return (
      <HStack gap="1" wrap="nowrap" whiteSpace="nowrap">
        {stageBadge}
        <Badge colorPalette="warning" size="sm" data-testid={`order-settlement-missing-${o.id}`}>
          <Icon as={CircleAlert} boxSize="3" />
          {t("orders.settlementMissing.badge")}
        </Badge>
      </HStack>
    );
  }

  function teamOf(id: bigint) {
    return id > 0n
      ? { teamId: id, ...teamNames.get(id.toString()) }
      : undefined;
  }

  // THE SUMMARY'S OWN READING of the same census, one row per status in tab order so the strip and
  // the tabs read down the page in the same sequence. Every figure is the server's: the units, and the
  // margin's inputs over exactly the orders it can be taken over (`OrderStatusCount`).
  const summaryRows = useMemo(
    () =>
      orderSummaryRows(
        statQuery.data,
        ORDER_STAGES.map((item) => ({ key: item.id, statuses: item.statuses })),
      ),
    [statQuery.data],
  );

  const summaryTotal = useMemo(
    () => orderSummaryTotal(summaryRows),
    [summaryRows],
  );

  const orders = query.data?.orders ?? [];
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
    <Stack gap="section" animationStyle="enter">
      {/* WHAT THIS SCREEN CANNOT DO, FIRST AND FOLDED AWAY — the same strip the order form carries,
          from the same component. It is above everything, the header included, because it is a
          statement about the whole page rather than about the table under it. */}
      <NotImplementedSummary list={ORDERS_LIST_PENDING} />

      <Flex align="center" gap="card" wrap="wrap">
        <Heading size="md">{t("orders.title")}</Heading>
        <Badge colorPalette="brand">
          {current.teamName ||
            t("orders.teamFallback", { id: current.teamId.toString() })}
        </Badge>
        <Spacer />

        {/* THE THREE ACTIONS, EACH WITH ITS ICON (owner), in increasing commitment: Export takes
            nothing out of the screen, Import changes orders that already exist, New Order writes one.
            Only the last is the brand button — three coloured buttons side by side would say all
            three are the thing to do. */}
        {/* ON A PHONE THE ACTIONS ARE ICONS, AND PAST TWO THEY FOLD INTO ⋯ (a-phone-header-action-is-an-icon) — labelled
            buttons wrapped onto rows of their own. The desktop keeps its labelled buttons. */}
        {!writable ? null : isMobile ? (
          <CompactActions
            menuLabel={t("orders.actions")}
            menuTestId="orders-actions"
            actions={[
              { id: "export", label: t("orders.export.action"), icon: Download, testId: "orders-export", onClick: () => teamId !== undefined && void exporter.start({ teamId, filters, status: listStatus, view: OrderExportView.SELLER }) },
              { id: "import", label: t("orders.import.action"), icon: Upload, mark: <NotImplemented list={ORDERS_LIST_PENDING} id="import" />, testId: "orders-import", onClick: () => setImporting(true) },
              { id: "create", label: t("orders.newOrder"), icon: Plus, primary: true, testId: "open-create-order", onClick: () => navigate("/orders/new") },
            ]}
          />
        ) : (
        <Flex gap="2" align="center" wrap="wrap">
          {/* THE LIST AS A FILE (one-export-is-the-list-as-a-file): exactly the rows on screen with this filter and
              tab, every page of them. */}
          <Button
            size="xs"
            variant="outline"
            colorPalette="gray"
            data-testid="orders-export"
            loading={exporter.running}
            loadingText={
              exporter.progress
                ? t("orders.export.running", { done: exporter.progress.done, total: exporter.progress.total })
                : undefined
            }
            onClick={() =>
              teamId !== undefined &&
              void exporter.start({ teamId, filters, status: listStatus, view: OrderExportView.SELLER })
            }
          >
            <Icon as={Download} boxSize="4" />
            {t("orders.export.action")}
          </Button>

          <Button
            size="xs"
            variant="outline"
            colorPalette="gray"
            data-testid="orders-import"
            onClick={() => setImporting(true)}
          >
            <Icon as={Upload} boxSize="4" />
            {t("orders.import.action")}
            <NotImplemented list={ORDERS_LIST_PENDING} id="import" />
          </Button>

          <Button
            size="xs"
            colorPalette="brand"
            data-testid="open-create-order"
            onClick={() => navigate("/orders/new")}
          >
            <Icon as={Plus} boxSize="4" />
            {t("orders.newOrder")}
          </Button>
        </Flex>
        )}
      </Flex>

      {/* The filter bar sits ABOVE the tabs, and the order is the meaning: these narrow which orders
          exist for the whole screen — the statistics included — while the tab picks one status out of
          what is left. A filter inside the tab panel would read as belonging to that tab alone.

          It is the shared FilterBar rather than a hand-rolled Flex: six controls is exactly the width
          at which "wrap, never squeeze" stops being a detail. */}
      <FilterBar
        active={filtered}
        count={filterCount}
        testId="orders-filters"
        // On a phone the Statistik button is an icon beside Filter (a-statistics-button-ends-the-tab-row).
        actions={isMobile ? statsToggle : undefined}
        onClear={() =>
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
          })
        }
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("orders.searchPlaceholder")}
          testId="orders-search"
        />

        {/* WHICH BUILDING THE GOODS LEAVE FROM. A search select over every warehouse — the list grows
            with the company, so it is typed into rather than scrolled. */}
        <FilterField w="15rem" testId="orders-warehouse-filter">
          <TeamSelect
            teamType={TeamType.WAREHOUSE}
            value={warehouseId > 0n ? warehouseId : undefined}
            placeholder={t("orders.warehouseAll")}
            // Every option is a warehouse — the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
            showType={false}
            onChange={(id) => refilter(() => setWarehouseId(id))}
          />
        </FilterField>

        {/* WHO TYPED THE ORDER — the people on this team's orders, answered by selling_service
            (a-who-filter-lists-the-people-on-its-rows): somebody who has since left still typed last
            year's orders in, and a member who never placed one is no answer. */}
        <FilterField w="15rem" testId="orders-creator-filter">
          <Flex align="center" gap="1">
            <Box flex="1" minW="0">
              <PersonFilterSelect
                people={creators}
                error={creatorIds.isError}
                value={creatorId}
                placeholder={t("orders.creatorAll")}
                onChange={(id) => refilter(() => setCreatorId(id))}
              />
            </Box>
          </Flex>
        </FilterField>

        {/* ⚠ THE ONE PLAIN DROPDOWN, and the rule is the reason (owner): a static, small set is not
            typed into. Seven marketplaces, changed by entering a new country — searching a list you
            can see in full is a keystroke tax. */}
        <FilterField w="15rem" testId="orders-marketplace-filter">
          <MarketplaceSelect
            // Its × clears it (every-filter-clears-from-its-own-x).
            clearable
            value={marketplace}
            placeholder={t("orders.marketplaceAll")}
            onChange={(m) => refilter(() => setMarketplace(m))}
          />
        </FilterField>

        {canFilterByShop && (
          <FilterField testId="orders-shop-filter">
            <ShopSelect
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

        {/* THE TAG FILTER, after the shop and before the date: several tags of the orders' one list, an order shown when
            it carries ANY of them (the-order-tags-prototype-is-accepted). */}
        <FilterField w="15rem" testId="orders-tag-filter">
          <OrderTagFilter tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
        </FilterField>

        {/* WHICH DATE, THEN WHICH WINDOW — one panel (`a-date-type-is-picked-inside-the-range-panel`): Dibuat, Tanggal
            order (the-date-filter-switches-created-or-platform), and the first entry into each of five statuses
            (the-order-list-filters-by-seven-dates). */}
        <FilterField w="auto">
          <DateRangePicker<OrderDateType>
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={ORDER_DATE_TYPES.map((type) => ({
              value: type,
              label: type === "created" || type === "mp" ? t(`orders.dateType.${type}`) : t(`orders.stage.${type}`),
            }))}
            field={dateType}
            onFieldChange={(v) => refilter(() => setDateType(v))}
            testId="orders-date"
          />
        </FilterField>

        {/* The orders whose settlement account never opened (a-missing-account-is-found-by-its-opened-at). */}
        <FilterField w="auto" testId="orders-settlement-missing-filter">
          <Checkbox.Root
            size="sm"
            checked={notOpened}
            onCheckedChange={(e) => refilter(() => setNotOpened(e.checked === true))}
            data-testid="orders-settlement-missing"
          >
            <Checkbox.HiddenInput />
            <Checkbox.Control />
            <Checkbox.Label>{t("orders.settlementMissing.filter")}</Checkbox.Label>
          </Checkbox.Root>
        </FilterField>
      </FilterBar>

      {/* The tabs and the statistics under them are ONE block — shut, the strip leaves no gap of its own. */}
      <Box>
      <StageTabs
        value={tab}
        onSelect={(value) => {
          setTab(value);
          setPage(1);
        }}
        // THE STATISTIK BUTTON ENDS THE TAB ROW on a desktop (owner: *"samakan"*, a-statistics-button-ends-the-tab-row) —
        // it had a row of its own under the tabs. On a phone it is an icon beside Filter, in the strip above.
        end={isMobile ? undefined : statsToggle}
      />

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

                  return item ? <OrderStatusBadge status={item.status} /> : null;
                }}
              />
            )}
          </Box>
        </Collapsible.Content>
      </Collapsible.Root>
      </Box>

      <Tabs.Root value={tab}>
        <Tabs.Content value={tab}>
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
              <RefreshOverlay busy={query.isFetching && !query.isPending}>
                {/* ⚠ A DOZEN COLUMNS DO NOT FIT A PHONE, and the layout rule is that the PAGE never scrolls
                    sideways — only a table, inside its own container. Grinding the columns down
                    until a rupiah figure wraps mid-number is worse than scrolling. `minW` on the
                    scroller because a flex child's min-width is `auto`, which would let the table
                    push the page instead of scrolling inside its box. */}
                <Box overflowX="auto" w="full" maxW="full" minW="0">
                  <Table.Root size="sm" data-testid="orders-table">
                    <Table.Header>
                      {/* ONE CONTEXT PER COLUMN, AND NO CELL OVER TWO LINES (owner, 2026-09-28).
                        What counts as ONE fact is the owner's call and it moved several times; the
                        pairs that survived are in `OrderRowCells`. Penerima and Gudang came off the row
                        entirely — both answer *tell me about this order* rather than *which order do I
                        want*, and the search box already reaches the customer's name. */}
                      <Table.Row>
                        {/* ⚠ OUR OWN `#id` IS NOT ON THE ROW (owner). It had its own unlabelled column
                          for one round, and nothing reads it: the marketplace reference is what a
                          buyer, a shop and a courier all quote, and the row itself opens the order.
                          The id survives as the row's link target and its testid, not as a column. */}
                        <Table.ColumnHeader>{t("orders.orderIdColumn")}</Table.ColumnHeader>

                        <Table.ColumnHeader>{t("orders.receiptColumn")}</Table.ColumnHeader>

                        <Table.ColumnHeader>
                          {rowShowsShop ? t("orders.shop") : t("orders.team")}
                        </Table.ColumnHeader>

                        {/* The order's tags (the-order-tags-prototype-is-accepted), after whose order it is and before the
                          dates, as the restock lists carry theirs before theirs. The first chip + N on one line in a narrow
                          column (#223), so the Toko, *oleh …* and margin cells are not cut at 1440; a phone keeps two. */}
                        <Table.ColumnHeader px={isMobile ? undefined : "1"}>{t("orders.tags.column")}</Table.ColumnHeader>

                        <Table.ColumnHeader>
                          <Flex gap="1" align="center">
                            {t("orders.placed")}
                          </Flex>
                        </Table.ColumnHeader>

                        {/* ⚠ THE DEADLINE LIVES UNDER THIS ONE (owner) — and causally, not just for
                          room: the ship-by window runs FROM the storefront's order time. Both are the
                          platform's own, `platform_created_at` and `platform_shipment_deadline`. */}
                        <Table.ColumnHeader>{t("orders.placedMpColumn")}</Table.ColumnHeader>

                        {/* ⚠ ONLY WHILE A STATUS IS FILTERED — by its tab, or by the date filter's type. "When did
                          this ship" is a question you ask while looking at shipped orders; on every other tab the
                          column would be blank, and a permanently blank column is one people stop reading. */}
                        {dateStage && (
                          <Table.ColumnHeader>
                            <Flex gap="1" align="center">
                              {t("orders.stageDateColumn", {
                                status: t(`orders.stage.${dateStage.id}`),
                              })}
                            </Flex>
                          </Table.ColumnHeader>
                        )}

                        {/* total beli = subtotal produk + biaya — the order's goodsCost and its frozen warehouse fee. */}
                        <Table.ColumnHeader textAlign="end">{t("orders.cost")}</Table.ColumnHeader>

                        {/* ⚠ THE MARGIN IS THE SECOND LINE HERE (owner: *"margin ikut total mp saja"*),
                          because this is the figure it is measured against. */}
                        <Table.ColumnHeader textAlign="end">
                          {t("orders.totalMpColumn")} · {t("orders.margin")}
                        </Table.ColumnHeader>

                        <Table.ColumnHeader textAlign="end">
                          {t("orders.actions")}
                        </Table.ColumnHeader>
                      </Table.Row>
                    </Table.Header>

                    <Table.Body>
                      {orders.map((o) => {
                        // The marketplace's own ship-by time — undefined when it set none, or once the parcel has left.
                        const deadline = orderDeadline(o);
                        const overdue =
                          deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue";

                        // The stage keys the owner's per-status action table; the warehouse id decides whether "Jadikan
                        // Dikirim" is this reader's to press at all — OrderStatusChange gives the warehouse's moves to the
                        // building holding the parcel. From the ROOT team every action is sent as the row's own selling
                        // team — Root and the Administrator manage any team's orders without switching, each write an
                        // override (root-manages-every-teams-orders-from-the-root-team).
                        const actingTeam = actingTeamFor(current, o);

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
                            {(row) => (
                              <Table.Row
                                cursor="pointer"
                                /* ⚠ THE ROW ITSELF CARRIES THE ALARM when the deadline has passed
                                   (owner: the deadline must be *mencolok*). A badge in one column is
                                   visible; a tinted row is unmissable while scanning, and it is the only
                                   thing on this table that colours a whole row — which is what keeps it
                                   meaning one specific thing. */
                                bg={overdue ? "error.subtle" : undefined}
                                data-testid={`order-row-${o.id}`}
                                data-overdue={overdue ? "true" : undefined}
                                onClick={() => navigate(`/orders/${o.id}`)}
                              >
                                {/* ⚠ The STAGE, not the proto status — otherwise the tab says "Diproses"
                                  and the row says "Packed" about the same order. */}
                                <Table.Cell data-testid={`open-order-${o.id}`}>
                                  <OrderRefCell
                                    orderRefId={o.orderExternalRefId}
                                    statusBadge={rowBadgesFor(o)}
                                  />
                                </Table.Cell>

                                {/* The number printed on the slip — `receipt_code`, beside the slip itself. */}
                                <Table.Cell>
                                  <ReceiptCell code={o.receiptCode} channelId={o.shipmentChannelId} />
                                </Table.Cell>

                                {/* THE TOKO CELL ANCHORS THE SHOP FIX (an-orders-shop-is-fixed-from-the-list-row) — the row menu's
                                  *Ubah Toko* opens its popover under the cell, only where the order page offers Ubah Toko
                                  (`mayFixOrderShop`, its one gate); no ✎ in the cell (#208). The root team's Tim cell offers none. */}
                                <Table.Cell>
                                  {row.shopCell(
                                    <OwnerCell
                                      shop={rowShowsShop ? shopOf(o.shopId) : undefined}
                                      team={rowShowsShop ? undefined : teamOf(o.teamId)}
                                    />,
                                  )}
                                </Table.Cell>

                                <Table.Cell px={isMobile ? undefined : "1"} data-testid={`order-tags-cell-${o.id}`}>
                                  <RestockTagChips tags={tagsOfOrder(o)} narrow={!isMobile} testId={`order-tags-${o.id}`} />
                                </Table.Cell>

                                <Table.Cell>
                                  <CreatedCell unix={o.createdAtUnix} by={typistOf(o.createdByUserId)} isOverride={o.isOverride} />
                                </Table.Cell>

                                {/* When the buyer ordered, and when it has to be out — both the platform's. */}
                                <Table.Cell>
                                  <MpDateCell unix={orderPlatformDate(o)} deadline={deadline} />
                                </Table.Cell>

                                {dateStage && (
                                  <Table.Cell>
                                    <DateCell
                                      unix={stageDateOf(o)}
                                      testId="order-placed-stage"
                                    />
                                  </Table.Cell>
                                )}

                                {/* total beli = goodsCost + the frozen fee. */}
                                <Table.Cell textAlign="end">
                                  <SpendCell goodsCost={o.goodsCost} fees={orderFee(o)} />
                                </Table.Cell>

                                {/* ⚠ THE MARGIN RIDES WITH THIS FIGURE (owner), because it is measured
                                  against it — `harga MP − total beli`, as a share of the MP price. The figure is the
                                  order's Harga jual (`orderSale` — the marketplace's subtotal when it carries its
                                  breakdown), and what the buyer paid rides under it for such an order. */}
                                <Table.Cell textAlign="end">
                                  <MpTotalCell
                                    sale={orderSale(o)}
                                    buyerPaid={orderBuyerPaid(o)}
                                    goodsCost={o.goodsCost}
                                    fees={orderFee(o)}
                                  />
                                </Table.Cell>

                                {/* THE ROW'S ONE BUTTON — the team's next step (a-rows-crucial-actions-sit-at-its-right-the-rest-
                                  open-on-right-click): *Kirim* on Sudah diserahkan, *Selesai* on Dikirim; then the ⋯ with
                                  the rest (a right-click opens nothing of ours); on a phone the ⋯ opens it as a
                                  sheet. Both stop their own clicks, so the row's click still opens the order elsewhere. */}
                                {/* A narrow start padding and gap: beside the open sidebar at 1440 the table has no slack
                                  left (#208 measured it), so the button and the ⋯ take no more than they need. */}
                                <Table.Cell textAlign="end" whiteSpace="nowrap" ps="1">
                                  <HStack gap="0.5" justify="end">
                                    {row.step}
                                    {row.dots}
                                  </HStack>
                                </Table.Cell>
                              </Table.Row>
                            )}
                          </OrderRowMenu>
                        );
                      })}
                    </Table.Body>
                  </Table.Root>
                </Box>
              </RefreshOverlay>
              </Box>
            )}

            {!loading && orders.length === 0 && !error && (
              // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — the filters to clear, or how orders arrive.
              <EmptyHint
                icon={filtered ? SearchX : ShoppingCart}
                title={
                  filtered
                    ? t("orders.noOrdersMatching")
                    : stage === undefined
                      ? t("orders.noOrders")
                      : t("orders.noOrdersInStatus", {
                          status: t(`orders.stage.${stage.id}`),
                        })
                }
                description={
                  filtered ? t("emptyHint.noMatch") : stage === undefined ? t("orders.noOrdersHint") : undefined
                }
                testId="orders-empty"
              />
            )}

            {!loading && (
              <Pagination
                count={totalItems}
                pageSize={pageSize}
                page={page}
                onPageChange={setPage}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
              />
            )}
          </Stack>
        </Tabs.Content>
      </Tabs.Root>

      {/* From the ROOT team, which holds no shops, the import asks which selling team first
          (root-manages-every-teams-orders-from-the-root-team). */}
      <ImportOrdersDialog
        teamId={current.teamId}
        pickTeam={inRootTeam(current)}
        open={importing}
        onOpenChange={setImporting}
      />
    </Stack>
  );
}
