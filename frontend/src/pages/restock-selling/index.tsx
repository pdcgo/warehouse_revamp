import { Fragment, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Collapsible,
  Flex,
  HStack,
  Heading,
  Icon,
  Skeleton,
  Span,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  ClipboardList,
  Download,
  List,
  Plus,
  Pointer,
  ReceiptText,
  ScanBarcode,
  SearchX,
  Tags,
  Truck,
  UserRound,
  UserRoundCheck,
  Warehouse,
} from "lucide-react";
import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import {
  RestockActorRole,
  RestockDateField,
  RestockRequestStatus,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";
import type { Team } from "../../gen/warehouse/team/v1/team_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { personName } from "../../lib/users";
import { RootTeamBadge } from "../../components/entity/ActorName";
import { useTeams } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import {
  restockRowPeople,
  useRestockPeopleIds,
  useRestockRequests,
  useRestockSellingStat,
} from "../../features/restock/queries";
import { idsOnceRead, useNamedPeople, useScreenPeople } from "../../features/users/queries";
import { useRestockExport } from "../../features/restock/exports";
import type { RestockPile, RestockSummaryData } from "../../features/restock/sellingStat";
import { useFinancialAccountsByIds } from "../../features/financialAccount/queries";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { LineSupplier, useLineSuppliers } from "../../features/restock/LineSupplier";
import type { LineSupplierProps } from "../../features/restock/LineSupplier";
import { RestockItemsCell } from "../../features/restock/RestockItemsCell";
import { RESTOCK_STATUS_TABS, RESTOCK_TAB_ICON, restockTab } from "../../features/restock/statusTabs";
import { RESTOCK_DATE_FIELDS } from "../../features/restock/dateFields";
import { committedValue, shortfall } from "../../features/restock/summary";
import { SellingRestockRowMenu, SellingRestockRowMenuDots } from "../../features/restock/SellingRestockActions";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { RestockTagFilter } from "../../features/restock/RestockTagFilter";
import { NO_TAGS, TAGS_CODEC, brokenTotal, tagsOfRequest } from "../../features/restock/restockTags";
import { mayTagRestock, useRestockTagCatalogue } from "../../features/restock/tagQueries";
import { RestockRowTagsPopup } from "../../features/restock/RestockRowTags";
import { ALL_DATES, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { CompactActions } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import { StatsToggle } from "../../components/chrome/StatsToggle";
import { FilterBar, FilterField, FilterMore, SettledSearch } from "../../components/chrome/FilterBar";
import type { AppliedFilter } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { TeamPill } from "../../components/entity/TeamPill";
import { IconHint } from "../../components/feedback/IconHint";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import { PaymentBreakdown } from "./components/PaymentBreakdown";
import { RestockSummary } from "./components/RestockSummary";
import { SellingRestockPhoneBlock } from "./components/SellingRestockPhoneBlock";
import { RESTOCK_SELLING_PENDING } from "./pending";
// Backlog #101 — how a problem / lost restock reads once resolutions are recorded (*N resolusi* / *Selesai*).
import { ResolutionMark } from "../../features/restockResolution/ListMarks";
import { RestockSettledFilter } from "../../gen/warehouse/inventory/v1/restock_resolution_pb";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The status tab and the date type as the URL carries them — only a tab, or a date, this list offers is read back.
const STATUS_CODEC = oneOfCodec(RESTOCK_STATUS_TABS.map((item) => item.value));
const DATE_FIELD_CODEC = enumCodec(RESTOCK_DATE_FIELDS.map((f) => f.value));

// How many names to resolve for the id columns. A page of restocks can only name as many warehouses
// and suppliers as it has rows, so one modest read covers every page-size the pager offers.
const NAME_LOOKUP_SIZE = 200;

// The three dates a restock has now live in features/restock/dateFields.ts — the warehouse list
// offers the same segment, and a restock has the same three dates on either screen (#224/#163).

// RestockSellingPage — the RESTOCK LIST AS A BUYER SEES IT (#105).
//
// This was one screen shared with the warehouse (#122) until the two jobs were pulled apart, and the
// split is the point: a warehouse is looking at an inbound work queue ("what has landed that I have
// to count and shelve"), while a selling team is looking at PURCHASING — what it has bought, what it
// has committed money to, and whether it got what it paid for. The columns follow from that:
//
//   - the SUPPLIER leads, because buying is organised by who you bought from — read off the LINES now, since a
//     line names the store it was bought from (a-line-names-the-channel-it-was-bought-from);
//   - the DESTINATION is a warehouse NAME, not "warehouse #3" — an id is not somewhere goods go;
//   - the VALUE is on the row — goods plus shipping, what the paying account was charged, and NEVER the courier's
//     charge at the door, which the warehouse paid and is owed back on its own (the-couriers-charge-stays-out-of-total);
//   - MISSING units are flagged in the list, not only on the detail page (a-short-unit-at-the-door-is-missing). The
//     gap is what someone chases the supplier about, and a discrepancy nobody scrolls to is one nobody chases;
//   - each row's ⋯ offers what the status allows — Edit · Cancel · Mark Lost while ongoing, Edit Lines once arrived
//     (SellingRestockActions holds the matrix).
//
// No "Requested by" column: every row on this screen was raised by the team reading it — RestockRequestList returns
// `requesting_team_id = team` OR `warehouse_id = team`, and a selling team is never a warehouse target. No team badge
// or blurb either (owner): the switcher names the team. The page's own TITLE is back — it leaned on the breadcrumb,
// and the shell has none now (the-desktop-shell-has-no-top-bar).
//
// THE SCREEN RULES (context_decision.md, applied when the owner opened this screen: *"inisiasi dulu"*):
//
//   Restok                                                        [+ Restok Baru]
//   [⌕ Cari restok, resi, faktur, atau SKU] [Semua gudang ⌄] [Siapa saja yang membuat ⌄] [… menerima ⌄] [Dibuat · …]
//   Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan       [📊 Statistik ⌄]   ← picked tab bold
//   (opened: RestockSummary for the tab, under the row)          on a phone: [⌕ Cari …] [Filter] [📊]
//   Referensi              Pemasok  Gudang  Produk  Total  Pengiriman  Status  Dibuat        Diterima  Aksi
//   Faktur INV/…/1001 ⧉    …                                               29 Okt 13:05  —         ⋯
//   Resi JNE01234567… ⧉                                                    oleh Rina      ← two lines, never three
//                                       ‹ [1] ›                    ← the growing pager, always on screen
//
// On a phone the filters are a sheet, New Restock is its ＋, and each restock is a block.
//
// EVERY FILTER IS SERVER-SIDE, and that is not an implementation detail. The list is paginated, so a
// filter applied here would narrow the loaded page only — while `totalItems` went on counting the
// unfiltered set and the pager confidently offered pages that no longer existed.
export function RestockSellingPage() {
  const { current } = useTeam();
  const writable = canWrite(current);
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  // THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a
  // restock, opens the same narrowed list. The page number stays on screen only.
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [warehouseFilter, setWarehouseFilter] = useUrlState("warehouse", 0n, idCodec);
  // 0 = anybody. Two ids, not one: see the pickers below for why the two sides are separate filters.
  const [createdByFilter, setCreatedByFilter] = useUrlState("creator", 0n, idCodec);
  const [acceptedByFilter, setAcceptedByFilter] = useUrlState("acceptor", 0n, idCodec);
  // The courier (the-restock-list-exports-and-filters-by-courier) — the restock's shipment channel. 0n = any courier; a
  // restock that names none is listed only then.
  const [courierFilter, setCourierFilter] = useUrlState("courier", 0n, idCodec);
  // THE TAGS (backlog #87 — a-restock-tag-is-system-or-custom: the restock list filters by tag). SEVERAL at once, a
  // restock in when it carries ANY of them (the-restock-tags-prototype-is-accepted), kept in the address
  // (a-lists-filters-live-in-the-url: `?tag=1,2`). Sent as `RestockRequestListFilter.tag_ids`, inside the list's one
  // predicate on the server — so the statistics and Ekspor follow it too.
  const [tagPick, setTagPick] = useUrlState<bigint[]>("tag", NO_TAGS, TAGS_CODEC);
  const [range, setRange] = useUrlState<DateRange>("range", ALL_DATES, dateRangeCodec);
  const [dateField, setDateField] = useUrlState<RestockDateField>("date", RestockDateField.CREATED, DATE_FIELD_CODEC);

  // Typed, then settled — a word is one request to the server, not one per key. Settled by the search box itself
  // (SettledSearch, #501): a word is one read, and a key draws the box alone, never this page.
  const term = search.trim();

  const teamId = current?.teamId;

  // The tab IS the status filter: it decides the `status` the RPC gets, and nothing else. Keeping the
  // tab (a string, what Tabs speaks) as the state and deriving the rest from it means the status the
  // server filters on and the label the empty state names can never drift apart.
  const activeTab = restockTab(tab);
  const status = activeTab.status;
  // THE HILANG TAB IS LOST + UNSETTLED (backlog #101): a lost restock the seller marked settled leaves it and stays under
  // Semua — the server's filter, so the pager counts what the tab holds. The Hilang card above the tabs still counts every
  // lost restock (the owner's 🔄 A on the-restock-resolutions-prototype-is-accepted).
  const settled = status === RestockRequestStatus.LOST ? RestockSettledFilter.UNSETTLED : RestockSettledFilter.UNSPECIFIED;

  const { fromUnix, toUnix } = resolveRange(range);

  const query = useRestockRequests({
    teamId,
    status,
    warehouseId: warehouseFilter,
    createdByUserId: createdByFilter,
    acceptedByUserId: acceptedByFilter,
    shipmentId: courierFilter,
    dateField,
    fromUnix,
    toUnix,
    q: term,
    tagIds: tagPick,
    settled,
    page,
    pageSize,
  });

  // Whether the statistics are open — page state only, shut on every visit.
  const [statsOpen, setStatsOpen] = useState(false);
  // *Ubah Tag* from a row's ⋯ (#234, ubah-tag-is-in-every-tagged-lists-row-menu): the restock whose tag popup is open — the
  // page's, beside the rows; `open` false keeps it a beat for its closing motion.
  const [tagging, setTagging] = useState<{ id: bigint; open: boolean } | null>(null);

  // THE STATISTICS' CENSUS (the-restock-statistics-count-transactions-under-the-tabs) — NOT READ until they are opened,
  // then following every filter the list follows (the-statistics-are-shut-and-read-when-opened). The tab is not sent:
  // the census answers every status at once, and the tab picks the pile.
  const stat = useRestockSellingStat({
    teamId,
    warehouseId: warehouseFilter,
    createdByUserId: createdByFilter,
    acceptedByUserId: acceptedByFilter,
    shipmentId: courierFilter,
    dateField,
    fromUnix,
    toUnix,
    q: term,
    tagIds: tagPick,
    enabled: statsOpen,
  });

  // The two "who" filters' people — everyone on this team's restocks who raised one, and who accepted one.
  const createdByIds = useRestockPeopleIds({ teamId, role: RestockActorRole.CREATED });
  const acceptedByIds = useRestockPeopleIds({ teamId, role: RestockActorRole.ACCEPTED });
  // THE PAGE'S PEOPLE, ONE UserByIDs (#133): the rows' (who raised, signed for, accepted each) and both filters' — three
  // id sets, named by one read of all three, each picking its own (useScreenPeople).
  const people = useScreenPeople([
    idsOnceRead(query, (data) => restockRowPeople(data.requests)),
    idsOnceRead(createdByIds, (ids) => ids),
    idsOnceRead(acceptedByIds, (ids) => ids),
  ]);
  const createdBy = useNamedPeople(createdByIds.data, people);
  const acceptedBy = useNamedPeople(acceptedByIds.data, people);

  // The two id → name lookups this screen's columns need: the list RPC's GENERAL slice carries the
  // RESTOCK's own name, not its supplier's or its destination's. The warehouses are an ordinary paged list
  // read once and turned into a map, the same way the products screen resolves them.
  const warehouses = useTeams({
    teamType: TeamType.WAREHOUSE,
    page: 1,
    pageSize: NAME_LOOKUP_SIZE,
    reference: true,
  });
  // WHERE EACH ROW WAS BOUGHT — the lines' suppliers and stores, resolved by id for every line on this page in two
  // reads (useLineSuppliers). By id, never from this team's list: a line may name another team's supplier
  // (a-line-connects-to-any-teams-supplier-from-a-popup), or a deleted one, still named and badged
  // (a-deleted-supplier-still-shows-with-a-badge).
  const pageLines = useMemo(() => (query.data?.requests ?? []).flatMap((r) => r.items), [query.data]);
  const { suppliers, channels: stores } = useLineSuppliers(teamId, pageLines);
  // The couriers — a restock names a shipment channel by id; one read for the page.
  const couriers = useShipmentChannelsByIds((query.data?.requests ?? []).map((r) => r.shipmentId));

  // Keyed to the whole TEAM, not just its name: the Destination cell renders the shared TeamItem
  // (owner), which wants the avatar and the type badge as well.
  const warehouseTeams = useMemo(() => {
    const out: Record<string, Team> = {};
    for (const team of warehouses.data?.teams ?? []) out[team.id.toString()] = team;
    return out;
  }, [warehouses.data]);

  const requests = query.data?.requests ?? [];
  // The restock whose tag popup is open — none once a Tag filter's re-read has dropped its row (the popup goes with it).
  const taggedRequest = tagging ? requests.find((request) => request.id === tagging.id) : undefined;
  // Who may tag a row's restock — the restock pages' own gate (every role on either side but a monitor, every status).
  const mayTag = mayTagRestock(current);
  const onTagsOf = (request: RestockRequest) => (mayTag ? () => setTagging({ id: request.id, open: true }) : undefined);
  const actors = people.byId;
  const totalItems = query.data?.totalItems ?? 0;
  // The Tag filter's options — the app-wide list, every team's (custom-tags-are-shared-system-tags-are-the-admins-and-the-apps).
  const tagCatalogue = useRestockTagCatalogue(teamId);
  // The first rows wait for their people, as when the list read them itself: never a beat of "User #7" before the name.
  const loading = query.isPending || (!people.settled && actors === undefined);
  // Always-fresh means every tab, page and filter change refetches; `listQuery` keeps the rows that
  // are already up while it does, and RefreshOverlay is what says so. `isPending` is excluded — a
  // first load has nothing to keep and shows the skeleton instead.
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // How many filters narrow the list — the phone's Filter count, and what puts Hapus Filter on screen. The date type
  // alone narrows nothing: it says which date a range is about.
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    (warehouseFilter !== 0n ? 1 : 0) +
    (courierFilter !== 0n ? 1 : 0) +
    (tagPick.length > 0 ? 1 : 0) +
    (createdByFilter !== 0n ? 1 : 0) +
    (acceptedByFilter !== 0n ? 1 : 0) +
    (isAllDates(range) ? 0 : 1);
  // What the rows on screen were asked with, which is what "nothing matches" is about.
  const narrowed =
    term !== "" ||
    warehouseFilter !== 0n ||
    courierFilter !== 0n ||
    tagPick.length > 0 ||
    createdByFilter !== 0n ||
    acceptedByFilter !== 0n ||
    !isAllDates(range);

  // The panel's filters that narrow the list, named under the strip — each with its own ×.
  const applied: AppliedFilter[] = [
    ...tagPick.map((tagId) => ({
      id: `tag-${tagId}`,
      group: t("restock.tags.column"),
      label: tagCatalogue.data?.find((tag) => tag.id === tagId)?.name ?? `#${tagId}`,
      onRemove: () => refilter(() => setTagPick(tagPick.filter((other) => other !== tagId))),
    })),
    ...(createdByFilter !== 0n
      ? [
          {
            id: "creator",
            group: t("restock.createdByFilter"),
            label: personName(createdBy?.find((person) => person.id === createdByFilter), t("restock.table.userRef", { id: createdByFilter.toString() })),
            onRemove: () => refilter(() => setCreatedByFilter(0n)),
          },
        ]
      : []),
    ...(acceptedByFilter !== 0n
      ? [
          {
            id: "acceptor",
            group: t("restock.acceptedByFilter"),
            label: personName(acceptedBy?.find((person) => person.id === acceptedByFilter), t("restock.table.userRef", { id: acceptedByFilter.toString() })),
            onRemove: () => refilter(() => setAcceptedByFilter(0n)),
          },
        ]
      : []),
  ];

  // Any change to a filter restarts at page 1 — the page number belongs to the OLD question, and
  // page 5 of "All Status" is very likely past the end of "Cancelled".
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // Every filter back to its start — the strip's Clear and a no-match hint's, one function. The tab stays: it is the
  // status being read, not a filter laid over it.
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setWarehouseFilter(0n);
      setCourierFilter(0n);
      setTagPick(NO_TAGS);
      setCreatedByFilter(0n);
      setAcceptedByFilter(0n);
      setRange(ALL_DATES);
      setDateField(RestockDateField.CREATED);
    });

  const newRestock = () => navigate("/inventories/restock/new");
  // EXPORT (owner: *"restok ada … export"*, the-restock-list-exports-and-filters-by-courier) — the list as a file, as the
  // order list's (one-export-is-the-list-as-a-file): exactly what the rows on screen were asked with — the tab, every
  // filter, the settled search — every page of it, streamed with its progress on the button, then downloaded.
  const exporter = useRestockExport(teamId);
  const exportList = () =>
    void exporter.start({
      status,
      warehouseId: warehouseFilter,
      createdByUserId: createdByFilter,
      acceptedByUserId: acceptedByFilter,
      shipmentId: courierFilter,
      dateField,
      fromUnix,
      toUnix,
      q: term,
      tagIds: tagPick,
      settled,
    });
  const open = (request: RestockRequest) => navigate(`/inventories/restock/${request.id}`);

  // Who did it. 0 is "not recorded" — every restock raised before the actor columns existed, and the
  // honest answer there is nothing rather than a name we would have to invent.
  function actorLabel(id: bigint): string {
    if (id === 0n) return "";
    // A NAME here, not the whole person: a table cell has room for "by Rina" and nothing more. The
    // avatar the same read carries is what the detail page's timeline renders instead.
    const user = actors?.get(id.toString());

    return personName(user, t("restock.table.userRef", { id: id.toString() }));
  }

  // A date cell: when, then by whom under it — two lines, one event. A dash until it happens. The person carries the
  // "by Root team" badge when Root or the System Administrator did it from outside the team
  // (an-override-shows-a-platform-badge) — on the same line, never a third one: the badge alone after the name, as the
  // by-line already names the person.
  function whenBy(unix: bigint, userId: bigint, testId: string, isOverride = false) {
    if (unix <= 0n) return <Span color="fg.muted">—</Span>;
    const by = actorLabel(userId);

    return (
      <Stack gap="0">
        <Span fontSize="xs" whiteSpace="nowrap" data-testid={testId.replace("-by-", "-when-")} title={formatUnixDateTimeShortHover(unix)}>
          {formatUnixDateTimeShort(unix)}
        </Span>
        {by && (
          <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={testId}>
            {t("restock.table.by", { name: by })}
            {isOverride && <RootTeamBadge size="xs" ms="1.5" />}
          </Span>
        )}
      </Stack>
    );
  }

  // Only ever rendered on an ACCEPTED row — shortfall() returns 0 before the warehouse has counted, because an
  // uncounted box is not a short one.
  function missingBadge(request: RestockRequest) {
    const missing = shortfall(request);
    if (missing <= 0n) return null;

    return (
      <Badge colorPalette="warning" data-testid={`restock-missing-${request.id}`}>
        {t("restock.table.missingBadge", { count: Number(missing) })}
      </Badge>
    );
  }

  // THE PROBLEM LIST'S SECOND COUNT (#87, a-restock-problem-is-a-system-tag: *"list problem restock — restock listed
  // with missing and broken count"*): beside *kurang N*, the broken units — only on a counted row.
  function brokenBadge(request: RestockRequest) {
    const broken = brokenTotal(request);
    if (broken <= 0n) return null;

    return (
      <Badge colorPalette="warning" data-testid={`restock-broken-${request.id}`}>
        {t("restock.tags.brokenBadge", { count: Number(broken) })}
      </Badge>
    );
  }

  // The table's status cell keeps to two lines (one-context-per-column-and-never-three-lines): *kurang N* and *rusak N*
  // share the second.
  function problemBadges(request: RestockRequest) {
    const missing = missingBadge(request);
    const broken = brokenBadge(request);
    if (!missing && !broken) return null;

    return (
      <HStack gap="1">
        {missing}
        {broken}
      </HStack>
    );
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.selling.title")}</Heading>
        <Text color="fg.muted" data-testid="restock-requests-no-team">
          {t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  function list() {
    if (requests.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the filters; an empty tab: which
      // status has none; nothing yet: raise one.
      if (narrowed) {
        return (
          <EmptyHint
            icon={SearchX}
            title={t("restock.selling.none")}
            description={t("emptyHint.noMatch")}
            action={
              <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
                {t("common.clearFilters")}
              </Button>
            }
            testId="restock-requests-empty"
          />
        );
      }

      // "…none yet" is only true of the whole list. Under a tab the list is not empty, THIS STATUS is — so say which
      // one, reusing the tab's OWN labelKey rather than rebuilding it from the tab value (#130).
      const wholeList = activeTab.status === RestockRequestStatus.UNSPECIFIED;

      return (
        <EmptyHint
          icon={ClipboardList}
          title={
            wholeList
              ? t("restock.empty")
              : t("restock.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
          }
          description={wholeList ? t("restock.selling.emptyHint") : undefined}
          action={
            wholeList && writable ? (
              <Button colorPalette="brand" data-testid="open-create-restock-empty" onClick={newRestock}>
                <Icon as={Plus} boxSize="4" />
                {t("restock.newRequest")}
              </Button>
            ) : undefined
          }
          testId="restock-requests-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RESTOCK AS THE WAREHOUSE'S CARD DOES (owner, 2026-12-21,
      // a-phone-selling-restock-card-mirrors-the-warehouses) — SellingRestockPhoneBlock: the order id and the date, the
      // status and the value, the warehouse and who raised it, the courier and its resi with the counts as badges, the
      // tags last. A tap opens the restock; a HOLD opens its acts, and the line over the cards says so.
      return (
        <Stack gap="3" data-testid="restock-requests-table">
          {teamId !== undefined && (
            // At the left, after a finger icon (owner, 2026-12-21).
            <HStack gap="1.5" color="fg.muted" data-testid="restock-hold-hint">
              <Icon as={Pointer} boxSize="3.5" flexShrink={0} />
              <Text fontSize="xs">{t("restock.selling.holdHint")}</Text>
            </HStack>
          )}
          {requests.map((request) => {
            const warehouse = warehouseTeams[request.warehouseId.toString()];

            return (
              <SellingRestockPhoneBlock
                key={request.id.toString()}
                request={request}
                teamId={teamId}
                warehouseName={warehouse?.name || t("restock.warehouseRef", { id: request.warehouseId.toString() })}
                byName={actorLabel(request.createdByUserId)}
                channel={couriers.data?.get(request.shipmentId.toString())}
                badges={
                  <>
                    {missingBadge(request)}
                    {brokenBadge(request)}
                  </>
                }
                onOpen={() => open(request)}
                onTags={onTagsOf(request)}
              />
            );
          })}
        </Stack>
      );
    }

    return (
      // Ten columns do not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="restock-requests-table">
          <Table.Header>
            {/* THE OWNER'S ORDER (owner: *"dimulai dari referensi … dilanjutkan pemasok, gudang, produk, total, pengiriman,
                status, tgl dibuat, tgl diterima, dan aksi"*, the-restock-list-leads-with-its-references): what somebody
                quotes first, then what was bought and where it went, what it cost and how it travels, where it has got
                to, and its two dates. Our own #id is not a column — the row opens the restock, and the search finds it
                by number. */}
            <Table.Row>
              {/* The number leads, at the far left; its heading is only spoken (the-id-column-has-no-heading). */}
              <Table.ColumnHeader aria-label={t("restock.table.restock")} />
              <Table.ColumnHeader>{t("restock.table.reference")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.supplier")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.warehouse")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.product")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("restock.table.total")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.shipment")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.status")}</Table.ColumnHeader>
              {/* The restock's tags (#87), after where it has got to — ALWAYS drawn (the owner's 🔄 under
                  the-restock-tags-prototype-is-accepted): the table scrolls in its own box. */}
              <Table.ColumnHeader>{t("restock.tags.column")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.created")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.accepted")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("restock.table.actions")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>

          <Table.Body>
            {requests.map((request) => {
              const warehouse = warehouseTeams[request.warehouseId.toString()];

              const row = (
                  // IT OPENS THE RESTOCK, SO IT LIGHTS UP under the pointer (a-row-that-opens-its-record-lights-up).
                  <Table.Row
                    data-testid={`restock-row-${request.id}`}
                    {...ROW_OPENS}
                    onClick={() => open(request)}
                  >
                    <Table.Cell data-testid={`restock-open-${request.id}`}>
                      <Span fontWeight="medium">#{request.id.toString()}</Span>
                    </Table.Cell>
                    <Table.Cell data-testid={`restock-reference-${request.id}`}>
                      <ReferenceCell request={request} />
                    </Table.Cell>
                    <Table.Cell minW="44" data-testid={`restock-supplier-${request.id}`}>
                      <RowSupplier request={request} suppliers={suppliers} stores={stores} />
                    </Table.Cell>
                    {/* THE WAREHOUSE IS A PILL (owner, 2026-12-21) — the warehouse icon and its name; a click opens its card
                        in a popover, never the restock. An unresolved id still reads "Gudang #id". */}
                    <Table.Cell>
                      <TeamPill
                        name={warehouse?.name || t("restock.warehouseRef", { id: request.warehouseId.toString() })}
                        team={{
                          teamId: request.warehouseId,
                          teamName: warehouse?.name,
                          teamType: warehouse?.type,
                          imageUrl: warehouse?.imageUrl,
                        }}
                        testId={`restock-warehouse-${request.id}`}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <RestockItemsCell
                        items={request.items}
                        // Each line its picture, its name and a SKU to copy; the title says which restock (owner, 2026-12-21).
                        picturesFor={teamId}
                        title={t("restock.table.itemsTitle", { id: request.id.toString() })}
                      />
                    </Table.Cell>
                    <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`restock-value-${request.id}`}>
                      {formatRupiahNumber(committedValue(request))}
                    </Table.Cell>
                    <Table.Cell>
                      <ShipmentChannelBadge
                        channelId={request.shipmentId}
                        channel={couriers.data?.get(request.shipmentId.toString())}
                      />
                    </Table.Cell>
                    <Table.Cell>
                      <Stack gap="1" align="start">
                        {/* #101 — *N resolusi* / *Selesai* beside the status (the first line is the short one, so the column
                            does not widen). */}
                        <HStack gap="1">
                          <RestockStatusBadge status={request.status} />
                          <ResolutionMark request={request} compact />
                        </HStack>
                        {problemBadges(request)}
                      </Stack>
                    </Table.Cell>
                    {/* THE TAG CELL OPENS UBAH TAG, NOT THE RESTOCK — for whoever may tag: a round grey + while it holds
                        none, and the cell alone a step darker under the pointer (a-tag-cell-offers-a-plus-and-opens-its-
                        editor). A monitor has no popup, so the click opens the restock. */}
                    <Table.Cell
                      data-testid={`restock-tags-cell-${request.id}`}
                      data-opens={onTagsOf(request) ? "tags" : undefined}
                      // `&&&` — over the row's own lighting (ROW_OPENS).
                      css={onTagsOf(request) ? { "&&&:is(:hover, [data-hover])": { bg: "bg.emphasized" } } : undefined}
                      onClick={
                        onTagsOf(request)
                          ? (e) => {
                              e.stopPropagation();
                              onTagsOf(request)!();
                            }
                          : undefined
                      }
                    >
                      {onTagsOf(request) && tagsOfRequest(request).length === 0 ? (
                        <Badge
                          colorPalette="gray"
                          variant="subtle"
                          rounded="full"
                          boxSize="6"
                          p="0"
                          justifyContent="center"
                          role="img"
                          aria-label={t("restock.tags.editItem")}
                          data-testid={`restock-tags-add-${request.id}`}
                        >
                          <Icon as={Plus} boxSize="3.5" />
                        </Badge>
                      ) : (
                        <RestockTagChips tags={tagsOfRequest(request)} testId={`restock-tags-${request.id}`} />
                      )}
                    </Table.Cell>
                    {/* Created: when, and BY WHOM — one event, so one cell. Date AND TIME (owner): several restocks are
                        raised in one morning, and the day alone cannot put them in order. */}
                    <Table.Cell>
                      {whenBy(
                        request.createdAtUnix,
                        request.createdByUserId,
                        `restock-created-by-${request.id}`,
                        request.createdByIsOverride,
                      )}
                    </Table.Cell>
                    {/* Accepted: when the goods landed, and WHO counted them — the person on the other side to ask about
                        a short delivery, with the "by Root team" badge when Root counted it in from outside the warehouse
                        (an-override-shows-a-platform-badge). Empty until it happens, which is the honest reading of a
                        request nobody has opened the box for. */}
                    <Table.Cell>
                      {whenBy(
                        request.acceptedAtUnix,
                        request.acceptedByUserId,
                        `restock-accepted-by-${request.id}`,
                        request.acceptedByIsOverride,
                      )}
                    </Table.Cell>
                    {/* The row's ⋯ — its menu under it. A click beside it is a near-miss, not a wish to leave the list. */}
                    <Table.Cell textAlign="end" onClick={teamId !== undefined ? (e) => e.stopPropagation() : undefined}>
                      <SellingRestockRowMenuDots request={request} />
                    </Table.Cell>
                  </Table.Row>
              );

              // No team yet: no acts to offer, the row as it is.
              if (teamId === undefined) return <Fragment key={request.id.toString()}>{row}</Fragment>;

              return (
                <SellingRestockRowMenu
                  key={request.id.toString()}
                  request={request}
                  teamId={teamId}
                  onTags={onTagsOf(request)}
                >
                  {row}
                </SellingRestockRowMenu>
              );
            })}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  // The Statistik button — at the end of the tab row on a desktop, an icon beside Filter on a phone
  // (a-statistics-button-ends-the-tab-row). One mounts, so its test id is the same on both.
  const statsToggle = (
    <StatsToggle
      open={statsOpen}
      onToggle={() => setStatsOpen((open) => !open)}
      label={t("restock.selling.statistics")}
      compact={isMobile}
      testId="restock-summary-toggle"
    />
  );

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="restock-selling-page">
      <Flex align="flex-start" gap="card">
        {/* THE TITLE AND, UNDER IT, WHAT THE LIST IS (owner, 2026-12-21) — as the warehouse's restock list has it. */}
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("restock.selling.title")}</Heading>
          {/* ON A PHONE ONE LINE — a shorter sentence, not the long one cut (owner, 2026-12-21, a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={isMobile} data-testid="restock-selling-subtitle">
            {t(isMobile ? "restock.selling.subtitleShort" : "restock.selling.subtitle")}
          </Text>
        </Stack>
        {/* THE ACTIONS CARRY THEIR ICONS (an-action-button-carries-its-icon) — Export, then New Restock, the order list's
            pair; on a phone they are their icons (a-phone-header-action-is-an-icon). NEITHER while the admin team
            monitors the team (the-admin-team-monitors-read-only): New Restock writes a restock, and Export stores a file —
            its RPC is not marked a read, so the server refuses the monitor (monitoring-keeps-what-only-reads). */}
        {!writable ? null : isMobile ? (
          <CompactActions
            menuLabel={t("restock.selling.actions")}
            actions={[
              {
                id: "export",
                label: t("restock.selling.export"),
                icon: Download,
                testId: "restock-export",
                // An icon has no room for the count; it rests while the file is made (the toast says when it is ready).
                disabled: exporter.running,
                onClick: exportList,
              },
              {
                id: "create",
                label: t("restock.newRequest"),
                icon: Plus,
                primary: true,
                testId: "open-create-restock",
                onClick: newRestock,
              },
            ]}
          />
        ) : (
          <Flex gap="2" align="center">
            {/* A page's buttons are the theme's size (a-page-button-is-the-default-size). */}
            <Button
              variant="outline"
              colorPalette="gray"
              data-testid="restock-export"
              loading={exporter.running}
              loadingText={
                exporter.progress
                  ? t("common.export.running", { done: exporter.progress.done, total: exporter.progress.total })
                  : undefined
              }
              onClick={exportList}
            >
              <Icon as={Download} boxSize="4" />
              {t("restock.selling.export")}
            </Button>
            <Button colorPalette="brand" data-testid="open-create-restock" onClick={newRestock}>
              <Icon as={Plus} boxSize="4" />
              {t("restock.newRequest")}
            </Button>
          </Flex>
        )}
      </Flex>

      {/* What is not real yet — nothing now: the list, its statistics and its export are real, and a cancel is just a
          cancel (2026-12-09, a-restock-cancel-warns-it-will-be-checked's 🔄). An empty list draws no strip; the mount
          stays so the next part built ahead of the system is one entry in ./pending.ts. */}
      <NotImplementedSummary list={RESTOCK_SELLING_PENDING} />

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet, clear-filters-is-red-and-bold) — the search stays in the
          row on a phone; the rest are in the sheet. */}
      <FilterBar
        testId="restock-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
        // On a desktop the search takes the room the strip leaves and Reset ends it, there from the start
        // (a-list-search-fills-the-strip-and-reset-ends-it).
        reset
        applied={applied}
        // ON A PHONE THE STATISTIK BUTTON IS AN ICON BESIDE FILTER (a-statistics-button-ends-the-tab-row) — the tab row
        // there already scrolls sideways under six tabs, and the search row holds the other control that reshapes the list.
        actions={isMobile ? statsToggle : undefined}
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("restock.selling.searchPlaceholder")}
          testId="restock-search"
          fill
        />
        {/* WHICH WAREHOUSE the goods are going to — a selling team ships to several. Every option is a warehouse, so the
            pick is its name alone (a-one-type-picker-shows-the-name-alone). */}
        <FilterField w="15rem" testId="restock-warehouse-filter">
          {/* Every filter but the search carries a small icon at its start (a-strip-filter-carries-its-icon). */}
          <TeamSelect
            icon={Warehouse}
            value={warehouseFilter > 0n ? warehouseFilter : undefined}
            teamType={TeamType.WAREHOUSE}
            showType={false}
            placeholder={t("restock.warehouseAll")}
            onChange={(id) => refilter(() => setWarehouseFilter(id))}
          />
        </FilterField>
        {/* WHICH COURIER brought it (owner: *"restok ada filter pengiriman"*,
            the-restock-list-exports-and-filters-by-courier) — the courier picker the restock form names one with,
            clearable back to any; the server narrows by the restock's shipment channel (`RestockRequestListFilter.shipment_id`). */}
        <FilterField w="15rem" testId="restock-courier-filter">
          <ShipmentChannelSelect
            icon={Truck}
            value={courierFilter > 0n ? courierFilter : undefined}
            placeholder={t("restock.selling.courierAll")}
            onChange={(id) => refilter(() => setCourierFilter(id))}
          />
        </FilterField>
        {/* WHICH DATE, THEN WHICH WINDOW — one panel (a-date-type-is-picked-inside-the-range-panel, #224): without the
            date type a range would silently pick one of a restock's dates and mislabel the others. */}
        <FilterField w="auto">
          <DateRangePicker
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={RESTOCK_DATE_FIELDS.map((f) => ({ value: f.value, label: t(f.labelKey) }))}
            field={dateField}
            onFieldChange={(v) => refilter(() => setDateField(v))}
            sheetOnPhone
            testId="restock-date"
          />
        </FilterField>
        {/* TAG, DIBUAT OLEH AND DITERIMA OLEH ARE BEHIND THE FILTER BUTTON (owner, 2026-12-21) — the strip keeps the search,
            the warehouse, the courier and the dates, the Filter button after the dates; each of the three applies as it is picked, and is named as a chip
            under the strip with its own × (active-filters-are-a-line-of-chips-under-the-strip). */}
        <FilterMore count={applied.length} width="22rem">
        {/* WHICH TAGS it carries (#87, a-restock-tag-is-system-or-custom): several picks of the
            app-wide list, a restock in when it carries ANY; × back to any. */}
        <FilterField w="15rem" testId="restock-tag-filter">
          <RestockTagFilter
            icon={Tags}
            showAll
            tags={tagCatalogue.data ?? []}
            value={tagPick}
            onChange={(ids) => refilter(() => setTagPick(ids))}
          />
        </FilterField>
        {/* BY PERSON (owner) — TWO pickers, because they answer two questions asked by two people: a manager reviewing
            purchasing asks whose orders these are, somebody chasing a bad delivery asks who was at the door. One
            "involved this person" box could not say which.

            Each offers the people on THIS list's rows (a-who-filter-lists-the-people-on-its-rows), answered by
            inventory_service — not a member list. The author is one of this team's own, current or former; the person
            who counted the goods works at a warehouse whose members this team cannot read, and is offered all the
            same, because they are on its rows. Staff and Customer Service use them too
            (whoever-reads-a-list-may-filter-it). */}
        <FilterField w="15rem" testId="restock-created-by-filter">
          <PersonFilterSelect
            icon={UserRound}
            people={createdBy}
            error={createdByIds.isError}
            value={createdByFilter > 0n ? createdByFilter : undefined}
            placeholder={t("restock.createdByFilter")}
            // A cleared picker emits undefined → 0n, "everyone" — the filter is removed, not stuck.
            onChange={(id) => refilter(() => setCreatedByFilter(id ?? 0n))}
          />
        </FilterField>
        <FilterField w="15rem" testId="restock-accepted-by-filter">
          <PersonFilterSelect
            icon={UserRoundCheck}
            people={acceptedBy}
            error={acceptedByIds.isError}
            value={acceptedByFilter > 0n ? acceptedByFilter : undefined}
            placeholder={t("restock.acceptedByFilter")}
            onChange={(id) => refilter(() => setAcceptedByFilter(id ?? 0n))}
          />
        </FilterField>
        </FilterMore>
      </FilterBar>

      {/* One panel, whose value tracks the active tab: every tab shows the SAME list — only the `status` sent to the RPC
          differs — so there is nothing to duplicate per tab. The row scrolls sideways on a phone rather than wrap.

          ON A DESKTOP THE STATISTIK BUTTON ENDS THE TAB ROW (owner: *"kurasa banyak ruang kosong"*, then *"A"*;
          a-statistics-button-ends-the-tab-row) — it had a row of its own. The rule runs under both, so the list keeps
          none of its own and the wrapper draws it; the picked tab's underline still lands on it. */}
      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value))}>
        {/* On a phone the statuses are pills, as many rows as they need — the warehouse list's, and the restock's own page. */}
        {isMobile ? (
          <SectionNav
            compact
            wrap
            select
            sections={RESTOCK_STATUS_TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: RESTOCK_TAB_ICON[item.value] ?? List }))}
            ariaLabel={t("restock.inbound.statusNav")}
            active={tab}
            onSelect={(value) => refilter(() => setTab(value))}
            testIdOf={(value) => `restock-tab-${value}`}
          />
        ) : (
        <Flex align="stretch" gap="2" borderBottomWidth="1px" borderColor="border">
          <Tabs.List flex="1" minW="0" borderBottomWidth="0" flexWrap="nowrap" overflowX="auto" overflowY="hidden">
            {RESTOCK_STATUS_TABS.map((item) => (
              <Tabs.Trigger
                key={item.value}
                value={item.value}
                flexShrink={0}
                data-testid={`restock-tab-${item.value}`}
              >
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
          <Flex align="center" flexShrink={0}>
            {statsToggle}
          </Flex>
        </Flex>
        )}

        {/* THE STATISTICS, UNDER THE TABS AND SHUT (owner: *"statistiknya adalah di bawah tab status"*, *"kita tutup
            saja"*; the-restock-statistics-count-transactions-under-the-tabs) — the order list's Statistik button. Shut on
            every visit, page state only; the strip mounts, and the census is read, only while open. The tab above decides
            which strip: the piles on Semua Status, that status's figures on a status. */}
        <Collapsible.Root open={statsOpen} lazyMount unmountOnExit>
          <Collapsible.Content>
            <Box pt="card" data-testid="restock-summary-panel">
              {teamId !== undefined && (
                <Statistics
                  teamId={teamId}
                  tab={tab}
                  data={stat.data}
                  pending={stat.isPending}
                  refreshing={stat.isFetching && !stat.isPending}
                  error={stat.isError ? rpcError(stat.error) : ""}
                />
              )}
            </Box>
          </Collapsible.Content>
        </Collapsible.Root>

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="restock-requests-error">
                {error}
              </Text>
            )}

            {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (motion-is-small-quick-and-shared).
                Once — a refresh keeps the rows mounted, so nothing fades again. */}
            {loading ? (
              <ListSkeleton testId="restock-requests-loading" />
            ) : (
              <Box animationStyle="swap">
                <RefreshOverlay busy={refreshing}>{list()}</RefreshOverlay>
              </Box>
            )}

            {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen (every-list-pages-with-the-growing-
                pager, the-pager-is-always-on-screen). */}
            <GrowingPager
              page={page}
              onPageChange={setPage}
              hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
              resetKey={[
                tab,
                term,
                warehouseFilter,
                createdByFilter,
                acceptedByFilter,
                dateRangeCodec.encode(range),
                dateField,
                pageSize,
                TAGS_CODEC.encode(tagPick),
              ].join("|")}
              pageSize={pageSize}
              pageSizeOptions={PAGE_SIZE_OPTIONS}
              onPageSizeChange={(n) => {
                setPageSize(n);
                setPage(1);
              }}
              testId="restock-pager"
            />
          </Stack>
        </Tabs.Content>
      </Tabs.Root>

      {/* UBAH TAG (#234): the restock pages' Tag box in the shared row-tag shell — a dialog as the menu's other edits open,
          a bottom sheet on a phone. Mounted beside the rows, so it names the row's ⋯ for the focus to go back to. */}
      {taggedRequest && tagging && (
        <RestockRowTagsPopup
          key={String(taggedRequest.id)}
          request={taggedRequest}
          phone={isMobile}
          open={tagging.open}
          onOpenChange={(open) => setTagging({ id: taggedRequest.id, open })}
          returnFocus={() => document.querySelector<HTMLElement>(`[data-testid="restock-actions-${taggedRequest.id}"]`)}
        />
      )}
    </Stack>
  );
}

// THE OPEN STATISTICS — mounted only while the Statistik button is open; the census behind them is read only then
// (useRestockSellingStat, enabled by the same switch). The first read draws the strip's shape, never a strip of zeros
// that reads as "nothing bought"; a later re-read keeps the figures up under RefreshOverlay.
//
// RINCIAN NAMES THE ACCOUNTS BY ID (useFinancialAccountsByIds) — an archived account still paid its restocks, so the
// picker's list (active accounts only) would leave its row nameless.
function Statistics({
  teamId,
  tab,
  data,
  pending,
  refreshing,
  error,
}: {
  teamId: bigint;
  tab: string;
  data: RestockSummaryData | undefined;
  pending: boolean;
  refreshing: boolean;
  error: string;
}) {
  const { t } = useTranslation();
  const [payments, setPayments] = useState<RestockPile | null>(null);
  const shares = payments && data ? (data.payments[payments.key] ?? []) : [];
  const accounts = useFinancialAccountsByIds(
    teamId,
    shares.map((row) => row.accountId),
  );

  if (error) {
    return (
      <Text color="error.fg" data-testid="restock-summary-error">
        {error}
      </Text>
    );
  }

  if (pending || !data) {
    return (
      <HStack gap="card" role="status" aria-label={t("common.loading")} data-testid="restock-summary-loading">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} h="20" flex="1" borderRadius="l2" />
        ))}
      </HStack>
    );
  }

  return (
    <>
      <RefreshOverlay busy={refreshing}>
        <RestockSummary data={data} tab={tab} onPayments={setPayments} />
      </RefreshOverlay>
      <PaymentBreakdown
        open={payments !== null}
        onOpenChange={(open) => !open && setPayments(null)}
        rows={shares.map((row) => ({ ...row, account: accounts.data?.get(row.accountId.toString()) }))}
      />
    </>
  );
}

// THE TWO NUMBERS PEOPLE QUOTE AT EACH OTHER (owner): the order number at the store this restock was bought from — its
// invoice (a-restock-has-one-invoice) — and the courier's tracking number. Both LABELLED, because "MP-4127" and
// "JP1830042" are two opaque strings; both COPYABLE (owner: *"order id dan resinya copyable"*), because each is pasted
// into another system — the store's dashboard, the courier's tracking page. A tracking number can run very long, so each
// is cut at a width and its tooltip says it whole (owner: *"harus ada pembatasan tapi juga harus ada cara lihat
// fullnya"*); the copy is always whole. Either may be absent; the cell shows what it has.
const REFERENCE_MAX_W = "10rem";

function ReferenceCell({ request }: { request: RestockRequest }) {
  const { t } = useTranslation();
  const invoice = request.invoiceRefId.trim();
  const receipt = request.receipt.trim();

  if (invoice === "" && receipt === "") return <Span color="fg.muted">—</Span>;

  return (
    <Stack gap="0" minW="0" align="start">
      {invoice !== "" && (
        <HStack gap="1" fontSize="xs" minW="0" maxW="full">
          <IconHint hint={t("restock.table.invoiceLabel")}>
            <Icon as={ReceiptText} boxSize="3.5" color="fg.muted" flexShrink={0} role="img" aria-label={t("restock.table.invoiceLabel")} data-testid={`restock-invoice-icon-${request.id}`} />
          </IconHint>
          <CopyText value={invoice} fontSize="xs" maxW={REFERENCE_MAX_W} testId={`restock-invoice-${request.id}`} />
        </HStack>
      )}
      {receipt !== "" && (
        <HStack gap="1" fontSize="xs" minW="0" maxW="full">
          <IconHint hint={t("restock.table.receiptLabel")}>
            <Icon as={ScanBarcode} boxSize="3.5" color="fg.muted" flexShrink={0} role="img" aria-label={t("restock.table.receiptLabel")} data-testid={`restock-receipt-icon-${request.id}`} />
          </IconHint>
          <CopyText value={receipt} mono maxW={REFERENCE_MAX_W} testId={`restock-receipt-${request.id}`} />
        </HStack>
      )}
    </Stack>
  );
}

// WHERE A ROW WAS BOUGHT — its first line's supplier and store, and how many OTHER suppliers its lines name. In practice
// a restock is one invoice from one store (a-restock-has-one-invoice), so this is usually the whole answer; the detail
// page lists every line's.
function RowSupplier({
  request,
  suppliers,
  stores,
}: {
  request: RestockRequest;
  suppliers: LineSupplierProps["suppliers"];
  stores: LineSupplierProps["channels"];
}) {
  const { t } = useTranslation();
  const named = request.items.filter((item) => item.supplierId > 0n);
  const first = named[0] ?? request.items[0];

  if (!first) return <Span color="fg.muted">—</Span>;

  const others = new Set(named.map((item) => item.supplierId.toString()));
  others.delete(first.supplierId.toString());

  // The others are said on the SUPPLIER's line, after its name — under the store they made the cell three lines
  // (one-context-per-column-and-never-three-lines).
  return (
    <LineSupplier
      supplierId={first.supplierId}
      supplierChannelId={first.supplierChannelId}
      suppliers={suppliers}
      channels={stores}
      inList
      // The others are a small grey circle, +n — what it counts is its tooltip (owner, 2026-12-21).
      after={
        others.size > 0 ? (
          <IconHint hint={t("restock.lineSupplier.others", { count: others.size })}>
            <Badge colorPalette="gray" variant="subtle" rounded="full" minW="5" h="5" px="1" justifyContent="center" flexShrink={0} data-testid={`restock-more-suppliers-${request.id}`}>
              +{others.size}
            </Badge>
          </IconHint>
        ) : undefined
      }
    />
  );
}
