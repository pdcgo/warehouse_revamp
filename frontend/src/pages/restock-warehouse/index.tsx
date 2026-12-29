import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  HStack,
  Heading,
  Icon,
  Menu,
  Portal,
  Span,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  Boxes,
  Calendar,
  Check,
  ChevronDown,
  ClipboardList,
  Clock,
  HandCoins,
  Info,
  List,
  Package,
  PackageOpen,
  Plus,
  Printer,
  SearchX,
  Tags,
  UserRound,
  Users,
} from "lucide-react";
import { rpcError } from "../../api/clients";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import {
  RestockActorRole,
  RestockDateField,
  RestockRequestStatus,
} from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeams } from "../../features/teams/queries";
import {
  restockRowPeople,
  useRestockCodPaid,
  useRestockInbound,
  useRestockPeopleIds,
  useRestockRequests,
} from "../../features/restock/queries";
import { idsOnceRead, useNamedPeople, useScreenPeople } from "../../features/users/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { RestockItemsCell } from "../../features/restock/RestockItemsCell";
import { RESTOCK_STATUS_TABS, RESTOCK_TAB_ICON, restockTab } from "../../features/restock/statusTabs";
import { RESTOCK_DATE_FIELDS } from "../../features/restock/dateFields";
import { shortfall } from "../../features/restock/summary";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { RestockTagFilter } from "../../features/restock/RestockTagFilter";
import { NO_TAGS, TAGS_CODEC, brokenTotal, tagsOfRequest } from "../../features/restock/restockTags";
import { mayTagRestock, useRestockTagCatalogue } from "../../features/restock/tagQueries";
import { RestockRowTagsPopup } from "../../features/restock/RestockRowTags";
import { useWarehouseRestockRow, warehouseActions } from "../../features/restock/WarehouseRestockActions";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { LABELS_MAX_RESTOCKS, inboundLabelId, labelsPath } from "../../features/restock/labelsPath";
import { fromHere } from "../../lib/cameFrom";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import type { AppliedFilter } from "../../components/chrome/FilterBar";
import { SectionNav } from "../../components/chrome/SectionNav";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { BulkBar } from "../../components/chrome/BulkBar";
import { PickAllLine } from "../../components/chrome/PickAllLine";
import { CopyText } from "../../components/chrome/CopyText";
import { SearchMark } from "../../components/chrome/SearchMark";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { IconHint } from "../../components/feedback/IconHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { toaster } from "../../components/feedback/Toaster";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { RootTeamBadge } from "../../components/entity/ActorName";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { DateRangePicker, dateRangeLabel, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { PersonFilterSelect } from "../../components/pickers/PersonFilterSelect";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { daysSinceUnix, formatUnixDate, formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiahNumber } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { isRecordNumber } from "../../lib/searchHit";
import { personName } from "../../lib/users";
import { dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
// Backlog #101 — the inbound reshipping parcels in the incoming list (a-suppliers-reshipping-comes-in-as-a-custom-shipment).
import { WarehouseInboundRows, inboundStatusOfTab } from "../../features/restockResolution/InboundRows";
import { useIncomingParcels } from "../../features/restockResolution/queries";
import { inboundPrintable } from "../../features/restockResolution/resolutions";
import type { InboundParcel } from "../../features/restockResolution/resolutions";

import { RestockPhoneBlock } from "./components/RestockPhoneBlock";
import { CreatedBatchParcel, isCreatedBatch } from "../../features/restock/createBatch";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// THE WINDOW THIS SCREEN OPENS ON (owner): the last 7 days, not all time — the restock lists keep their 7 days
// (the-quick-ranges-are-days-then-months-then-years). A live relative range: it stores the day count, so it still means
// "the last 7 days" tomorrow.
//
// ⚠ It is a lens on the TABLE ONLY, and the cards above deliberately ignore it (see useRestockInbound). That is what keeps
// "Oldest waiting" honest — a queue age measured inside a 7-day window could never report more than 7 — but it also means
// a delivery that has waited longer than the window is COUNTED in the headline while having NO ROW under it. Read the
// card as the prompt to widen the range.
const DEFAULT_RANGE: DateRange = { kind: "relative", days: 7 };

const TAB_ICON = RESTOCK_TAB_ICON;

// How many names to resolve for the "From" column — see the same constant on the selling page.
const NAME_LOOKUP_SIZE = 200;

// WHICH ROLE the one person-filter is asking about. The two are genuinely different questions over different people — a
// buyer in a selling team raised it, this warehouse's own crew counted it — so the role also decides how the picker is
// SCOPED, not just which field the RPC gets.
type ActorRole = "created" | "accepted";

// The status tab, the date type and the person's role as the URL carries them — only what this list offers is read back.
const STATUS_CODEC = oneOfCodec(RESTOCK_STATUS_TABS.map((item) => item.value));
const DATE_FIELD_CODEC = enumCodec(RESTOCK_DATE_FIELDS.map((f) => f.value));
const ACTOR_ROLE_CODEC = oneOfCodec<ActorRole>(["created", "accepted"]);

// RestockWarehousePage — the RESTOCK LIST AS THE RECEIVING WAREHOUSE SEES IT (#133).
//
// The other half of the screen that used to serve both sides (#122). A warehouse is not buying anything: it is working
// an INBOUND QUEUE. The job on this page is to find what is waiting, SIGN for a box when the courier hands it over, and
// ACCEPT it — count what actually turned up and say which placement it went on — and afterwards to print the labels and
// the receipt for what it shelved. Those two acts at the door are the warehouse's; everything else is the selling team's
// (the-warehouse-signs-and-accepts-the-team-does-the-rest), and each row offers exactly what its status allows
// (WarehouseRestockActions holds the matrix).
//
// THE WAREHOUSE SEES NO RESTOCK MONEY — only the COD IT PAID (owner, the-warehouse-sees-the-cod-it-paid). What the
// goods cost is the selling team's business; what the warehouse handed the courier at the door is its own, and owed
// back to it. So the rows ask for `showPrices=false`, and the one money card is that COD. (It replaced a queue value —
// the goods' worth — in 2026-11.)
//
// No "Destination" column: every row targets the warehouse reading it. What varies — and so what leads, and what the one
// team filter picks — is WHO the goods are coming FROM.
//
// THE SCREEN RULES (context_decision.md, applied when the owner opened this screen,
// the-warehouse-restock-list-follows-the-screen-rules):
//
//   Restok                                                   ← the-warehouse-restock-list-is-restok
//   Restok ke gudang ini, menunggu datang untuk diterima dan ditempatkan ke rak.
//   [Restok sedang dikirim ▤ 3] [Produk sedang dikirim ▢ 4] [Unit sedang dikirim ▦ 74] [Pengiriman terlama ◷ 3 hari]
//   [Ongkir COD dibayar ¤ Rp …]                              ← SummaryStrip, an icon top-right, the figure large
//   ⓘ Filter team mempengaruhi statistik, kecuali bagian Ongkir COD.
//   [⌕ Cari restok, resi, order ID, atau SKU      ] [Dari semua tim ⌄] [Tag ⌄] [Dibuat oleh ⌄│Siapa saja] [Dibuat · 7 hari terakhir] [↺ Reset]
//                                                    ← the search fills the strip, Reset ends it (a-list-search-fills-the-strip-and-reset-ends-it)
//   Semua Status · Dalam Perjalanan · Tiba · Diterima · Hilang · Dibatalkan
//           Dari          Pengiriman     Order ID     Produk   Status         Tag   Dibuat        Sampai        Aksi
//   #501    Toko Melati   [JNE]          INV/2026… ⧉  …        [Dalam Perj.]  …     2 Nov 14:47   3 Nov 09:10   [Tandai Tiba] ⋯
//           [SL-01]       JNE012… ⧉                                                 oleh Ani      oleh Budi    ← two lines, never three
//                                                  ‹ [1] ›    ← the growing pager, always on screen
//
// On a phone the filters are a sheet, the statuses pills, and each restock a card: a tap opens it, where its acts are, and
// a hold selects it for printing (the-phones-restock-card-is-held-to-select).
//
// TICKED, THEN PRINTED AT ONCE (owner, the-list-prints-the-ticked-restocks) — a box before each row, for the restocks
// that have labels (Tiba, Diterima; the rest are there, disabled); the header's box ticks every one of them on the
// page. The order list's card above the table (the-warehouse-restock-prints-from-the-bulk-card) says how until one is
// ticked, then offers *Cetak Label*, which opens Cetak Label with all of them. The ticks are held as ids, so they
// outlast a page, a tab or a filter — a morning's deliveries are gathered from Tiba and Diterima alike.
//
// A BATCH THE SELLING OWNER CREATED IS A ROW HERE (the-selling-owner-creates-a-batch, point 5 part 3, A) — at *Tiba* from
// its creation, *Terima* its one step; where the parcel would be, the teal *Buat Batch* badge over *tanpa pengiriman*
// (no courier, no resi, no Order ID). The server says which rows are: `RestockRequest.kind` (isCreatedBatch); its
// filters, tabs, labels and counts take it as a restock row.
export function RestockWarehousePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const isMobile = useIsMobile();

  // The restocks — and the reshippings among them (`in-902`) — ticked for printing, in the order they were ticked, which is the
  // order they print in. At most
  // LABELS_MAX_RESTOCKS (at-most-fifty-restocks-a-print): past it a box does not tick.
  const [picked, setPicked] = useState<string[]>([]);
  const full = picked.length >= LABELS_MAX_RESTOCKS;
  const togglePick = (id: string) =>
    setPicked((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < LABELS_MAX_RESTOCKS ? [...prev, id] : prev,
    );
  const printPicked = () => navigate(labelsPath(picked), { state: fromHere(location) });
  // *Ubah Tag* from a row's ⋯ (#234, ubah-tag-is-in-every-tagged-lists-row-menu): the restock whose tag popup is open — the
  // page's, beside the rows; `open` false keeps it a beat for its closing motion.
  const [tagging, setTagging] = useState<{ id: bigint; open: boolean } | null>(null);

  // THE FILTERS AND THE STATUS TAB LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a
  // restock, opens the same narrowed queue. The page number stays on screen only.
  const [tab, setTab] = useUrlState("status", "all", STATUS_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [requesterFilter, setRequesterFilter] = useUrlState("from", 0n, idCodec);
  // THE TAGS (backlog #87 — a restock's tags are seen and filtered on the warehouse's list as on the seller's,
  // custom-tags-are-shared-system-tags-are-the-admins-and-the-apps). SEVERAL at once, a restock in when it carries ANY
  // (the-restock-tags-prototype-is-accepted), kept in the address (`?tag=1,2`). Sent as `RestockRequestListFilter.tag_ids`;
  // like the person and the dates it narrows the ROWS — the headline follows the From lens alone.
  const [tagPick, setTagPick] = useUrlState<bigint[]>("tag", NO_TAGS, TAGS_CODEC);
  // The filter's options — the app-wide list, every team's.
  const tagCatalogue = useRestockTagCatalogue(current?.teamId);

  // ONE PERSON FILTER WITH A TYPE (owner), not two pickers: "which person" and "in which role" are asked together, the
  // way the date range asks "which window" and "which date" in one control. The cost, invisible from the control: the
  // pair can no longer be asked for — "raised by Ani AND counted by Budi" is not a question this screen offers.
  const [actorRole, setActorRole] = useUrlState<ActorRole>("role", "created", ACTOR_ROLE_CODEC);
  const [actorId, setActorId] = useUrlState("person", 0n, idCodec);

  // The people the role's question can be answered by — everyone who did that on a restock to this warehouse.
  const actorPeopleIds = useRestockPeopleIds({
    teamId: current?.teamId,
    role: actorRole === "created" ? RestockActorRole.CREATED : RestockActorRole.ACCEPTED,
  });

  const [range, setRange] = useUrlState<DateRange>("range", DEFAULT_RANGE, dateRangeCodec);
  const [dateField, setDateField] = useUrlState<RestockDateField>("date", RestockDateField.CREATED, DATE_FIELD_CODEC);

  // Typed, then settled — a word is one request to the server, not one per key. The search box settles it itself
  // (SettledSearch, #500), so a key draws the box alone, never this page.
  const term = search.trim();

  const teamId = current?.teamId;

  const activeTab = restockTab(tab);
  const status = activeTab.status;

  const { fromUnix, toUnix } = resolveRange(range);

  const query = useRestockRequests({
    teamId,
    status,
    requestingTeamId: requesterFilter,
    // The role picks WHICH field carries the id; the other stays 0, which is "anyone".
    createdByUserId: actorRole === "created" ? actorId : 0n,
    acceptedByUserId: actorRole === "accepted" ? actorId : 0n,
    dateField,
    fromUnix,
    toUnix,
    q: term,
    tagIds: tagPick,
    page,
    pageSize,
  });

  // The headline follows the FROM lens and nothing else — see useRestockInbound for why the status tabs deliberately do
  // not move it. It is always the queue still to do — ongoing and arrived — so switching to Accepted shows what has been
  // done beneath a headline of what has not.
  const inbound = useRestockInbound({ teamId, requestingTeamId: requesterFilter });
  // The COD it paid at the door this month — over every restock it accepted, never the lens (useRestockCodPaid).
  const codPaid = useRestockCodPaid({ teamId });
  // THE DATE PANEL AND THE PHONE'S FILTER SHEET, held here so an empty list can open them (Perlebar Tanggal,
  // the-empty-list-says-to-widen-the-dates). Everywhere else they open from their own triggers, as before.
  const [dateOpen, setDateOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);

  // Every team type, not just SELLING: a root team can raise a restock too, and a "From" column that silently failed to
  // name one would read as a missing team rather than an unfiltered lookup.
  const teams = useTeams({ page: 1, pageSize: NAME_LOOKUP_SIZE, reference: true });

  const teamCodes = useMemo(() => {
    const out: Record<string, string> = {};
    for (const team of teams.data?.teams ?? []) out[team.id.toString()] = team.teamCode;
    return out;
  }, [teams.data]);

  const teamNames = useMemo(() => {
    const out: Record<string, string> = {};
    for (const team of teams.data?.teams ?? []) out[team.id.toString()] = team.name;
    return out;
  }, [teams.data]);

  // THE PAGE'S PEOPLE, ONE UserByIDs (#133): the rows' (who raised, signed for, accepted each) and the person filter's —
  // two id sets, named by one read of both, each picking its own (useScreenPeople).
  const people = useScreenPeople([
    idsOnceRead(query, (data) => restockRowPeople(data.requests)),
    idsOnceRead(actorPeopleIds, (ids) => ids),
  ]);
  const actorPeople = useNamedPeople(actorPeopleIds.data, people);

  const requests = query.data?.requests ?? [];
  // The restock whose tag popup is open — none once a Tag filter's re-read has dropped its row (the popup goes with it).
  const taggedRequest = tagging ? requests.find((request) => request.id === tagging.id) : undefined;
  // Who may tag a row's restock — the restock pages' own gate (every role on either side but a monitor, every status).
  const mayTag = mayTagRestock(current);
  const onTagsOf = (request: RestockRequest) => (mayTag ? () => setTagging({ id: request.id, open: true }) : undefined);
  // The couriers — a restock names a shipment channel by id; one read for the page.
  const couriers = useShipmentChannelsByIds(requests.map((r) => r.shipmentId));
  const totalItems = query.data?.totalItems ?? 0;
  // The first rows wait for their people, as when the list read them itself: never a beat of "User #7" before the name.
  const loading = query.isPending || (!people.settled && people.byId === undefined);
  // Always-fresh means every tab, page and filter change refetches; `listQuery` keeps the rows that are already up while
  // it does, and RefreshOverlay is what says so. `isPending` is excluded — a first load shows the skeleton instead.
  const refreshing = query.isFetching && !query.isPending;
  const error = query.isError ? rpcError(query.error) : "";

  // Whether the range is still the one the screen opens on — the 7 days are where it starts, not a filter laid on it.
  const defaultRange = dateRangeCodec.encode(range) === dateRangeCodec.encode(DEFAULT_RANGE);

  // How many filters narrow the list — the phone's Filter count, and what puts Hapus Filter on screen. The date type and
  // the person's role alone narrow nothing: each says what its neighbour is about.
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    (requesterFilter !== 0n ? 1 : 0) +
    (tagPick.length > 0 ? 1 : 0) +
    (actorId !== 0n ? 1 : 0) +
    (defaultRange ? 0 : 1);
  // What the rows on screen were asked with, which is what "nothing matches" is about.
  const narrowed = term !== "" || requesterFilter !== 0n || tagPick.length > 0 || actorId !== 0n || !defaultRange;

  // THE INBOUND RESHIPPING PARCELS (backlog #101), in this list like a restock on its way: asked for by `direction`
  // INBOUND, at the top of the tab of their step, following the search; paged on the list's own page (page N of the
  // parcels over page N of the restocks — one pager reaches both). A filter only a restock answers (From, the person,
  // the tags, a date window) leaves them out rather than show parcels it did not narrow.
  const inboundStep = inboundStatusOfTab(tab);
  const restockOnlyFilter = requesterFilter !== 0n || tagPick.length > 0 || actorId !== 0n || !defaultRange;
  const incoming = useIncomingParcels({
    teamId,
    status: inboundStep ?? undefined,
    q: term,
    page,
    pageSize,
    enabled: inboundStep !== null && !restockOnlyFilter,
  });
  const parcels = inboundStep !== null && !restockOnlyFilter ? (incoming.data?.parcels ?? []) : [];
  const parcelTotal = inboundStep !== null && !restockOnlyFilter ? (incoming.data?.totalItems ?? 0) : 0;

  // The sheet's filters that narrow the list, named under a phone's search — each with its own ×
  // (the-phones-restock-filters-say-what-is-set).
  const pickedPerson = actorPeople?.find((person) => person.id === actorId);
  const applied: AppliedFilter[] = [
    ...(requesterFilter !== 0n
      ? [{ id: "from", group: t("restock.table.from"), label: teamLabel(requesterFilter), onRemove: () => refilter(() => setRequesterFilter(0n)) }]
      : []),
    ...tagPick.map((tagId) => ({
      id: `tag-${tagId}`,
      group: t("restock.tags.column"),
      label: tagCatalogue.data?.find((tag) => tag.id === tagId)?.name ?? `#${tagId}`,
      onRemove: () => refilter(() => setTagPick(tagPick.filter((other) => other !== tagId))),
    })),
    ...(actorId !== 0n
      ? [
          {
            id: "person",
            group: actorRole === "created" ? t("restock.inbound.actorCreated") : t("restock.inbound.actorAccepted"),
            label: pickedPerson ? personName(pickedPerson) : t("restock.table.userRef", { id: actorId.toString() }),
            onRemove: () => refilter(() => setActorId(0n)),
          },
        ]
      : []),
    ...(defaultRange
      ? []
      : [
          {
            id: "date",
            group: t(RESTOCK_DATE_FIELDS.find((f) => f.value === dateField)?.labelKey ?? "restock.table.created"),
            label: dateRangeLabel(range, t, i18n.language),
            onRemove: () => refilter(() => setRange(DEFAULT_RANGE)),
          },
        ]),
  ];

  // Any change to a filter restarts at page 1 — the page number belongs to the OLD question, and page 5 of "everyone" is
  // very likely past the end of "Bandung only".
  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // Every filter back to its start — the strip's Clear and a no-match hint's, one function. The tab stays: it is the
  // status being read, not a filter laid over it.
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setRequesterFilter(0n);
      setTagPick(NO_TAGS);
      setActorRole("created");
      setActorId(0n);
      setRange(DEFAULT_RANGE);
      setDateField(RestockDateField.CREATED);
    });

  const open = (request: RestockRequest) => navigate(`/inventories/restock/${request.id}`);

  function teamLabel(id: bigint): string {
    return teamNames[id.toString()] ?? t("restock.teamRef", { id: id.toString() });
  }

  // Who did it — a NAME, a cell has room for nothing more. 0 is "not recorded", and the honest answer there is nothing.
  function actorLabel(id: bigint): string {
    if (id === 0n) return "";
    const user = people.byId?.get(id.toString());

    return user ? user.name || user.username : t("restock.table.userRef", { id: id.toString() });
  }

  // FROM: THE TEAM OVER ITS CODE (owner, 2026-12-24) — who raised it is under the date it was raised.
  function fromCell(request: RestockRequest) {
    const code = teamCodes[request.requestingTeamId.toString()];

    return (
      <Stack gap="1" align="start" minW="0">
        <Span lineClamp={1}>{teamLabel(request.requestingTeamId)}</Span>
        {code && (
          <Badge colorPalette="gray" variant="subtle" data-testid={`restock-from-code-${request.id}`}>
            {code}
          </Badge>
        )}
      </Stack>
    );
  }

  // A DATE CELL — short, with its time, Jakarta's (a-table-date-is-short-and-every-time-is-wib); who did it small under
  // it when it is worth saying, with the "by Root team" badge after the name when Root did it from outside the team
  // (an-override-shows-a-platform-badge) — on the same line. A dash until it happens.
  function whenCell(unix: bigint, userId: bigint, testId: string, isOverride = false, byTestId = `${testId}-by`) {
    if (unix <= 0n)
      return (
        <Span color="fg.muted" data-testid={testId}>
          —
        </Span>
      );
    const by = actorLabel(userId);

    return (
      <Stack gap="0" data-testid={testId}>
        <Span fontSize="xs" whiteSpace="nowrap" data-testid={`${testId}-when`} title={formatUnixDateTimeShortHover(unix)}>
          {formatUnixDateTimeShort(unix)}
        </Span>
        {by && (
          <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap" data-testid={byTestId}>
            {t("restock.table.by", { name: by })}
            {isOverride && <RootTeamBadge size="xs" ms="1.5" />}
          </Span>
        )}
      </Stack>
    );
  }

  // The warehouse's OWN count is what produced this gap, so it belongs on its list too — the record of what it reported
  // at the door. Only ever on a counted row: an uncounted box is not a short one.
  function missingBadge(request: RestockRequest) {
    const missing = shortfall(request);
    if (missing <= 0n) return null;

    return (
      <Badge colorPalette="warning" data-testid={`restock-missing-${request.id}`}>
        {t("restock.table.missingBadge", { count: Number(missing) })}
      </Badge>
    );
  }

  // The broken units beside *kurang N*, the problem list's second count (#87, a-restock-problem-is-a-system-tag) — only
  // on a counted row.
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

  // The courier and the tracking number — how the box is found at the door (a-restock-carries-its-tracking-number). The
  // number is copyable: it is typed into the courier's tracking page. A created batch has no parcel: its badge instead.
  function shipment(request: RestockRequest) {
    if (isCreatedBatch(request)) return <CreatedBatchParcel testId={`restock-created-batch-${request.id}`} />;

    const receipt = request.receipt.trim();

    return (
      <Stack gap="0" align="start" minW="0">
        <ShipmentChannelBadge
          channelId={request.shipmentId}
          channel={couriers.data?.get(request.shipmentId.toString())}
        />
        {receipt !== "" && (
          <CopyText value={receipt} mono maxW="10rem" highlight={term} testId={`restock-receipt-${request.id}`} />
        )}
      </Stack>
    );
  }

  // A restock can be ticked when it has labels — when Cetak is one of its acts (WarehouseRestockActions holds which).
  const printable = (request: RestockRequest) => warehouseActions(request.status).includes("labels");
  // A reshipping has them at the same two steps, and is ticked beside the restocks.
  const printableOnPage = [
    ...parcels.filter((p) => inboundPrintable(p.status)).map((p) => inboundLabelId(p.id)),
    ...requests.filter(printable).map((r) => r.id.toString()),
  ];
  const allOnPage = printableOnPage.length > 0 && printableOnPage.every((id) => picked.includes(id));
  const someOnPage = printableOnPage.some((id) => picked.includes(id));
  // The head's box ticks this page's restocks up to the limit — so a third page of 20 adds 10 — and, when every one of
  // them is ticked or the limit is reached, un-ticks this page's instead.
  const headOff = printableOnPage.length === 0 || (full && !someOnPage);
  const toggleAllOnPage = () =>
    setPicked((prev) => {
      if (allOnPage || prev.length >= LABELS_MAX_RESTOCKS) return prev.filter((id) => !printableOnPage.includes(id));
      const room = LABELS_MAX_RESTOCKS - prev.length;
      return [...prev, ...printableOnPage.filter((id) => !prev.includes(id)).slice(0, room)];
    });

  // A PHONE'S HOLD on a card picks it, or lets it go (the-phones-restock-card-is-held-to-select). With no box to be greyed,
  // a card that cannot be picked says why.
  function tapToPick(id: string, hasLabels: boolean) {
    if (!hasLabels) {
      toaster.create({ type: "info", title: t("restock.inbound.holdNoLabels") });
      return;
    }
    if (full && !picked.includes(id)) {
      toaster.create({ type: "info", title: t("restock.inbound.holdFull", { max: LABELS_MAX_RESTOCKS }) });
      return;
    }
    togglePick(id);
  }

  // One row's box — disabled, with no word about it, for a restock that has no labels. It stops the row's navigate:
  // ticking a box must not open the restock.
  function pickBox(id: string, hasLabels: boolean, label: string) {
    return (
      <Box display="inline-flex" onClick={(e) => e.stopPropagation()}>
        <Checkbox.Root
          size="sm"
          checked={picked.includes(id)}
          disabled={!hasLabels || (full && !picked.includes(id))}
          onCheckedChange={() => togglePick(id)}
          aria-label={label}
          data-testid={`restock-pick-${id}`}
        >
          <Checkbox.HiddenInput />
          <Checkbox.Control />
        </Checkbox.Root>
      </Box>
    );
  }

  // A reshipping's row is ticked by the same box, and its card by the same tap.
  const inboundPick = {
    pickBox: (p: InboundParcel) =>
      pickBox(inboundLabelId(p.id), inboundPrintable(p.status), t("restockResolution.inbound.pickOne", { id: p.id.toString() })),
    picked: (p: InboundParcel) => picked.includes(inboundLabelId(p.id)),
    onPick: (p: InboundParcel) => tapToPick(inboundLabelId(p.id), inboundPrintable(p.status)),
  };

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("restock.inbound.title")}</Heading>
        <Text color="fg.muted" data-testid="restock-inbound-no-team">
          {t("restock.selectTeam")}
        </Text>
      </Stack>
    );
  }

  const oldestUnix = inbound.data?.oldestPendingUnix ?? 0n;
  const cod = codPaid.data;
  const oldestDays = daysSinceUnix(oldestUnix);

  function list() {
    if (requests.length === 0 && parcels.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the filters; an empty tab:
      // which status has none; nothing yet: where restocks come from. No action then — a warehouse does not raise one.
      //
      // THE DATES ARE TOO NARROW (owner, the-empty-list-says-to-widen-the-dates) — the cards count restocks on their
      // way and at the door whatever the window, so when they count some and a bounded window shows none, the window is
      // what hides them. Only where that is the whole story: a tab the cards count (all, on its way, arrived), and no
      // search, tag or person narrowing the rows besides. Perlebar Tanggal opens the date panel — on a phone, the sheet
      // it sits in with it.
      const cardsCountThisTab = ["all", "ongoing", "arrived"].includes(activeTab.value);
      const onlyTheDatesNarrow = term === "" && tagPick.length === 0 && actorId === 0n;
      if (
        !isAllDates(range) &&
        (inbound.data?.restockCount ?? 0n) > 0n &&
        cardsCountThisTab &&
        onlyTheDatesNarrow
      ) {
        return (
          <EmptyHint
            icon={Calendar}
            title={t("restock.inbound.widenDatesTitle")}
            description={t("restock.inbound.widenDatesHint")}
            action={
              <Button
                variant="outline"
                colorPalette="gray"
                data-testid="restock-inbound-widen-dates"
                onClick={() => {
                  if (isMobile) setSheetOpen(true);
                  setDateOpen(true);
                }}
              >
                <Icon as={Calendar} boxSize="4" />
                {t("restock.inbound.widenDates")}
              </Button>
            }
            testId="restock-inbound-empty"
          />
        );
      }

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
            testId="restock-inbound-empty"
          />
        );
      }

      const wholeList = activeTab.status === RestockRequestStatus.UNSPECIFIED;

      return (
        <EmptyHint
          icon={PackageOpen}
          title={
            wholeList
              ? t("restock.inbound.empty")
              : t("restock.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
          }
          description={wholeList ? t("restock.inbound.emptyHint") : undefined}
          testId="restock-inbound-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH RESTOCK AS A BLOCK (a-phone-reads-each-line-as-a-block) — RestockPhoneBlock: a tap picks it for
      // printing, a hold opens it. The line above says so, and from the first pick on picks the rest of the page.
      return (
        <Stack gap="3" data-testid="restock-inbound-table">
          {(requests.length > 0 || parcels.length > 0) && (
            <PickAllLine
              picked={picked.length}
              all={allOnPage}
              some={someOnPage}
              disabled={headOff}
              onToggleAll={toggleAllOnPage}
              testId="restock-pick-all"
              hintTestId="restock-hold-hint"
            />
          )}
          <WarehouseInboundRows parcels={parcels} phone picturesFor={teamId} term={term} {...inboundPick} />
          {requests.map((request) => (
            <RestockPhoneBlock
              key={request.id.toString()}
              request={request}
              teamName={teamLabel(request.requestingTeamId)}
              byName={actorLabel(request.createdByUserId)}
              channel={couriers.data?.get(request.shipmentId.toString())}
              term={term}
              badges={
                <>
                  {missingBadge(request)}
                  {brokenBadge(request)}
                </>
              }
              picked={picked.includes(request.id.toString())}
              onPick={() => tapToPick(request.id.toString(), printable(request))}
              onOpen={() => open(request)}
            />
          ))}
        </Stack>
      );
    }

    return (
      // Eleven columns may not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="restock-inbound-table">
          <Table.Header>
            <Table.Row>
              {/* Every restock on this page that has labels — all, some (a dash), or none ticked. */}
              <Table.ColumnHeader width="1">
                <Checkbox.Root
                  size="sm"
                  checked={allOnPage ? true : someOnPage ? "indeterminate" : false}
                  disabled={headOff}
                  onCheckedChange={toggleAllOnPage}
                  aria-label={t("restock.inbound.pickAll")}
                  data-testid="restock-pick-all"
                >
                  <Checkbox.HiddenInput />
                  <Checkbox.Control />
                </Checkbox.Root>
              </Table.ColumnHeader>
              {/* The number says what it is; its heading is only spoken (the-restock-number-has-no-heading). */}
              <Table.ColumnHeader aria-label={t("restock.table.restock")} />
              <Table.ColumnHeader>{t("restock.table.from")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.shipment")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.invoiceLabel")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.product")}</Table.ColumnHeader>
              {/* THE STATUS BEFORE THE DATES (owner, the-inbound-status-sits-before-its-dates) — where it has got to,
                  then when it got there; the selling list's order. */}
              <Table.ColumnHeader>{t("restock.table.status")}</Table.ColumnHeader>
              {/* The restock's tags (#87), after where it has got to — always drawn, as the seller's. */}
              <Table.ColumnHeader>{t("restock.tags.column")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.created")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("restock.table.arrived")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("restock.table.actions")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>

          <Table.Body>
            <WarehouseInboundRows parcels={parcels} phone={false} picturesFor={teamId} term={term} {...inboundPick} />
            {requests.map((request) => (
              <RestockRowActs key={request.id.toString()} request={request} teamId={teamId} onTags={onTagsOf(request)}>
                {(acts) => (
              // IT OPENS THE RESTOCK, SO IT LIGHTS UP under the pointer (owner, 2026-12-16,
              // a-row-that-opens-its-record-lights-up) — ROW_OPENS on the row.
              <RowMenu title={acts.title} items={acts.items} testId={`restock-row-menu-${request.id}`}>
              <Table.Row
                data-testid={`restock-row-${request.id}`}
                {...ROW_OPENS}
                onClick={() => open(request)}
              >
                <Table.Cell>{pickBox(request.id.toString(), printable(request), t("restock.inbound.pickOne", { id: request.id.toString() }))}</Table.Cell>
                {/* The number alone — when it was raised has its own column now (the-inbound-row-says-who-and-when). */}
                <Table.Cell data-testid={`restock-open-${request.id}`}>
                  <Span fontWeight="medium">
                    <SearchMark text={`#${request.id}`} term={isRecordNumber(request.id, term) ? `#${request.id}` : undefined} />
                  </Span>
                </Table.Cell>
                <Table.Cell minW="36" data-testid={`restock-from-${request.id}`}>
                  {fromCell(request)}
                </Table.Cell>
                {/* PRODUK AND PENGIRIMAN OPEN THE RESTOCK — only Aksi and a Tag cell with its popup do not (owner,
                    every-cell-but-aksi-and-tag-opens-the-restock). Their own controls keep their click — +n lainnya
                    opens the product list, the resi copies — each stopping the row's itself. */}
                <Table.Cell data-testid={`restock-shipment-cell-${request.id}`}>{shipment(request)}</Table.Cell>
                {/* The order number at the store it was bought from — its invoice (a-restock-has-one-invoice). */}
                <Table.Cell data-testid={`restock-order-cell-${request.id}`}>
                  {request.invoiceRefId.trim() !== "" ? (
                    <CopyText
                      value={request.invoiceRefId.trim()}
                      fontSize="0.8125rem"
                      maxW="10rem"
                      highlight={term}
                      testId={`restock-invoice-${request.id}`}
                    />
                  ) : (
                    <Span color="fg.muted">—</Span>
                  )}
                </Table.Cell>
                <Table.Cell data-testid={`restock-items-cell-${request.id}`}>
                  {/* Unpriced here, deliberately — see the money note in this page's header comment. The warehouse's
                      DETAIL page still prices the same lines. */}
                  <RestockItemsCell
                    items={request.items}
                    showPrices={false}
                    picturesFor={teamId}
                    term={term}
                    title={t("restock.table.itemsTitle", { id: request.id.toString() })}
                  />
                </Table.Cell>
                <Table.Cell>
                  <Stack gap="1" align="start">
                    <RestockStatusBadge status={request.status} />
                    {problemBadges(request)}
                    {request.warehouseAdditionalCost > 0 && (
                      <IconHint hint={t("restock.table.doorChargeHint")}>
                        <Badge colorPalette="gray" variant="subtle" data-testid={`restock-door-charge-${request.id}`}>
                          {t("restock.table.doorCharge", { amount: formatRupiahNumber(request.warehouseAdditionalCost) })}
                        </Badge>
                      </IconHint>
                    )}
                  </Stack>
                </Table.Cell>
                {/* THE TAG CELL OPENS UBAH TAG, NOT THE RESTOCK — for whoever may tag (owner,
                    a-cell-with-a-modal-opens-it-not-the-record): the same popup as the ⋯'s *Ubah Tag*. A monitor has no
                    popup, so the click opens the restock. AND IT SAYS SO (owner, 2026-12-17,
                    the-restock-tag-cell-offers-a-plus-and-darkens): with no tag it holds a round grey + where the chips
                    would be, and under the pointer the cell alone goes a step darker than the lit row — only where the
                    click opens Ubah Tag. */}
                <Table.Cell
                  data-testid={`restock-tags-cell-${request.id}`}
                  data-opens={onTagsOf(request) ? "tags" : undefined}
                  // `&&&` — over the row's own lighting (ROW_OPENS: `.row:is(:hover):not(:disabled) > td`, three classes and an
                  // element); `&&` ties it at three classes and loses by the element.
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
                    <RestockTagChips tags={tagsOfRequest(request)} narrow testId={`restock-tags-${request.id}`} />
                  )}
                </Table.Cell>
                {/* CREATED AND ARRIVED (owner) — when it was raised and who raised it, and when the box reached the door
                    with who signed for it. */}
                <Table.Cell>
                  {whenCell(
                    request.createdAtUnix,
                    request.createdByUserId,
                    `restock-created-${request.id}`,
                    request.createdByIsOverride,
                    `restock-created-by-${request.id}`,
                  )}
                </Table.Cell>
                <Table.Cell>
                  {whenCell(
                    request.arrivedAtUnix,
                    request.arrivedByUserId,
                    `restock-arrived-${request.id}`,
                    request.arrivedByIsOverride,
                  )}
                </Table.Cell>
                {/* The one step at the row's end, then the ⋯ opening every act — on ONE line (#223): the narrow Tag column
                    gave the width back, so at 1440 beside the sidebar, in Indonesian, the ⋯ no longer drops under the
                    button. */}
                {/* …and the Aksi cell never opens the restock while it holds an act — a click beside the button is a
                    near-miss, not a wish to leave the list (a-cell-with-a-modal-opens-it-not-the-record). A row with no act
                    at all opens the restock from here as from anywhere. */}
                <Table.Cell
                  textAlign="end"
                  whiteSpace="nowrap"
                  data-testid={`restock-acts-cell-${request.id}`}
                  onClick={acts.step !== null || acts.items.length > 0 ? (e) => e.stopPropagation() : undefined}
                >
                  <Flex align="center" justify="flex-end" gap="1" wrap="nowrap">
                    {acts.step}
                    <RowMenuDots label={t("restock.actions.menu")} testId={`restock-actions-${request.id}`} />
                  </Flex>
                </Table.Cell>
              </Table.Row>
              </RowMenu>
                )}
              </RestockRowActs>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  // THE TICKED RESTOCKS, PRINTED AT ONCE (owner, the-warehouse-restock-prints-from-the-bulk-card) — on a desktop the order
  // list's card above the table: on screen from the start with an instruction and no button; a tick brings the count, Cetak
  // Label. On a phone the bar is at the foot of the screen, from the first pick on. The count is read
  // against the limit, not the list — the ticks outlast a tab and a filter, so "dari N restok" could read 12 of 9.
  const bulkBar = (
    <BulkBar
      count={picked.length}
      of={t("restock.inbound.pickOfMax", { max: LABELS_MAX_RESTOCKS })}
      title={t("restock.inbound.bulkTitle")}
      hint={t("restock.inbound.bulkHint")}
      // At the limit (at-most-fifty-restocks-a-print) — the boxes not ticked are off, and this says why.
      note={
        full && (
          <Text fontSize="xs" color="fg.muted" data-testid="restock-pick-full">
            {t("restock.inbound.pickFull", { max: LABELS_MAX_RESTOCKS })}
          </Text>
        )
      }
      onClear={() => setPicked([])}
      testId="restock-bulk"
    >
      <Button colorPalette="brand" onClick={printPicked} data-testid="restock-print-picked">
        <Icon as={Printer} boxSize="4" />
        {t("restock.labels.title")}
      </Button>
    </BulkBar>
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack {...(isMobile ? { ...FILLS_PHONE, flex: "1" } : {})} gap="section" animationStyle="enter" data-testid="restock-inbound-page">
      {/* THE PAGE NAMES ITSELF (the-desktop-shell-has-no-top-bar). No team badge (owner, 2026-07-30): the switcher names
          the team. No "New Restock": a warehouse does not order goods for itself — it receives what a selling team
          bought (#105). */}
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("restock.inbound.title")}</Heading>
          {/* ON A PHONE ONE LINE — a shorter sentence, not the long one cut (owner, 2026-12-21, a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={isMobile}>
            {t(isMobile ? "restock.inbound.subtitleShort" : "restock.inbound.subtitle")}
          </Text>
        </Stack>
      </Flex>

      {/* WHAT IS STILL TO DO (owner) — the order list's card strip (a-list-summary-is-the-order-lists-card-strip).
          Server-side totals over every restock targeting this warehouse that is ON ITS WAY OR AT THE DOOR, so they
          describe the queue rather than the visible page. THE COARSEST COUNT LEADS — how many deliveries, which is what a
          shift is planned by; the rest break the same queue down into products and pieces, and its oldest.
          Each card carries a small icon top-right and its figure two sizes up, to be read from further off (owner,
          the-warehouse-restock-cards-carry-an-icon-and-a-large-figure). */}
      <Stack gap="1.5">
        <SummaryStrip testId="restock-inbound-summary">
          <SummaryCard
            emphasis
            large
            small={isMobile}
            icon={ClipboardList}
            // On a phone the lead card stands at the left over two rows, its words larger, the other four beside and
            // under it.
            tall={isMobile ? "left" : undefined}
            label={t("restock.stat.inboundRestocks")}
            value={(inbound.data?.restockCount ?? 0n).toString()}
            note={t("restock.inbound.restocksHint")}
            testId="restock-stat-restocks"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={Package}
            label={t("restock.stat.inboundProducts")}
            value={(inbound.data?.productCount ?? 0n).toString()}
            note={t("restock.inbound.restocksHint")}
            testId="restock-stat-products"
          />
          <SummaryCard
            large
            small={isMobile}
            icon={Boxes}
            label={t("restock.stat.inboundUnits")}
            value={(inbound.data?.unitCount ?? 0n).toString()}
            unit={t("restock.stat.pcs")}
            note={t("restock.inbound.restocksHint")}
            testId="restock-stat-units"
          />
          {/* THE AGE, not the date, is the value — "3 days" is the thing worth acting on. The date it was raised goes
              under it, because that is what someone chases it by — data a phone keeps. An empty queue has no oldest.
              PAST 3 DAYS THE CARD IS PALE RED, as the lead card is pale blue (owner,
              the-longest-delivery-is-pale-red-past-three-days). */}
          <SummaryCard
            large
            small={isMobile}
            icon={Clock}
            tone={oldestUnix > 0n && oldestDays > 3 ? "error" : undefined}
            label={t("restock.stat.oldestPending")}
            value={oldestUnix > 0n ? t("restock.stat.oldestDays", { count: oldestDays }) : "—"}
            line={
              oldestUnix > 0n ? (
                <>
                  {t("restock.stat.oldestFrom")}{" "}
                  <Span data-testid="restock-stat-oldest-date">{formatUnixDate(oldestUnix)}</Span>
                </>
              ) : undefined
            }
            testId="restock-stat-oldest"
          />
          {/* THE COD IT PAID (the-warehouse-sees-the-cod-it-paid) — the courier's charge handed over at the door on the
              restocks it accepted this month. Not the queue, so last; summed on the server (RestockCodPaidStat) over this
              Jakarta month. No note: who it is billed back to goes without saying (owner). */}
          <SummaryCard
            large
            small={isMobile}
            icon={HandCoins}
            label={t("restock.stat.codPaid")}
            value={cod ? formatRupiahNumber(cod.amount) : "—"}
            line={cod ? t("restock.stat.codPaidLine", { count: cod.restocks }) : undefined}
            testId="restock-stat-cod"
          />
        </SummaryStrip>
        {/* WHAT THE FILTERS DO TO THE CARDS, said under them (owner,
            the-warehouse-restock-cards-say-which-filter-narrows-them) — and only what is true: *Dari* narrows the four
            queue cards; the COD paid follows nothing; the search, Tag, the person, the dates and the tab narrow the
            rows alone. */}
        <Flex align="center" gap="1.5" color="fg.muted" data-testid="restock-inbound-summary-caption">
          <Icon as={Info} boxSize="3.5" flexShrink={0} />
          <Text fontSize="xs">{t("restock.inbound.summaryCaption")}</Text>
        </Flex>
      </Stack>

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet, every-filter-clears-from-its-own-x) — the search stays in
          the row on a phone; the rest are in the sheet. On a desktop the search takes all the room the strip leaves and
          Reset ends it, there from the start and off while nothing narrows (owner,
          a-list-search-fills-the-strip-and-reset-ends-it):

            [⌕ Cari restok, resi, order ID, atau SKU      ] [Dari ⌄] [Tag ⌄] [Dibuat oleh ⌄│Siapa saja] [📅 7 hari] [↺ Reset] */}
      <FilterBar
        testId="restock-inbound-filter"
        active={filtering > 0}
        count={filtering}
        onClear={clearFilters}
        reset
        // A phone folds these in the sheet, so a line under the search names the ones set; a desktop shows them in the strip.
        applied={isMobile ? applied : undefined}
        sheetOpen={sheetOpen}
        onSheetOpenChange={setSheetOpen}
      >
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("restock.selling.searchPlaceholder")}
          testId="restock-inbound-search"
          fill
        />
        {/* WHO THE GOODS ARE COMING FROM — SELLING teams only (owner): buying is what a selling team does. A restock raised
            by the ROOT team still appears in the table but cannot be picked here. Every option is a selling team, so the
            pick is its name alone (a-one-type-picker-shows-the-name-alone). This lens narrows the cards above as well as
            the table, because it restates the question rather than picking rows out of an answer. */}
        <FilterField w="15rem" testId="restock-inbound-from">
          <TeamSelect
            icon={Users}
            value={requesterFilter > 0n ? requesterFilter : undefined}
            teamType={TeamType.SELLING}
            showType={false}
            optionCode
            placeholder={t("restock.inbound.fromAll")}
            onChange={(id) => refilter(() => setRequesterFilter(id))}
          />
        </FilterField>
        {/* WHICH TAGS it carries (#87): several picks of the app-wide list, a restock in when it carries ANY; × back to
            any — the seller's list's tag filter, after the team it comes from (this list has no courier filter). */}
        <FilterField w="15rem" testId="restock-tag-filter">
          <RestockTagFilter
            icon={Tags}
            tags={tagCatalogue.data ?? []}
            value={tagPick}
            onChange={(ids) => refilter(() => setTagPick(ids))}
          />
        </FilterField>
        {/* BY PERSON — the role and the picker read as ONE control (owner), in one bordered group: [ Dibuat oleh ▾ │ person ].
            THE ROLE DECIDES WHO IS OFFERED: the people who did THAT on this warehouse's restocks
            (a-who-filter-lists-the-people-on-its-rows). Switching the role CLEARS the person — the people valid for one
            role are mostly invalid for the other. "Counted by" implies an accepted restock, so with Ongoing it is empty. */}
        <FilterField w="22rem" testId="restock-inbound-person">
          <Flex data-filter-group borderWidth="1px" borderColor="border" borderRadius="l2" overflow="hidden" align="stretch" w="full">
            <Menu.Root>
              <Menu.Trigger asChild>
                <Button variant="ghost" borderRadius="0" flexShrink="0" data-testid="restock-inbound-actor-role">
                  <Icon as={UserRound} boxSize="4" color="fg.muted" data-testid="restock-inbound-actor-icon" />
                  <Text truncate>
                    {actorRole === "created" ? t("restock.inbound.actorCreated") : t("restock.inbound.actorAccepted")}
                  </Text>
                  <Icon as={ChevronDown} boxSize="4" color="fg.muted" />
                </Button>
              </Menu.Trigger>
              <Portal>
                <Menu.Positioner>
                  <Menu.Content>
                    {(["created", "accepted"] as ActorRole[]).map((role) => (
                      <Menu.Item
                        key={role}
                        value={role}
                        onSelect={() =>
                          refilter(() => {
                            setActorRole(role);
                            setActorId(0n);
                          })
                        }
                      >
                        <Icon as={Check} boxSize="4" visibility={role === actorRole ? "visible" : "hidden"} />
                        {role === "created" ? t("restock.inbound.actorCreated") : t("restock.inbound.actorAccepted")}
                      </Menu.Item>
                    ))}
                  </Menu.Content>
                </Menu.Positioner>
              </Portal>
            </Menu.Root>

            <Box borderRightWidth="1px" borderColor="border" />

            <Box flex="1" minW="0">
              <PersonFilterSelect
                // Remounted per role so the combobox drops the previous role's people.
                key={actorRole}
                flush
                panelFillsGroup={isMobile}
                people={actorPeople}
                error={actorPeopleIds.isError}
                value={actorId > 0n ? actorId : undefined}
                placeholder={t("restock.inbound.actorAll")}
                // A cleared picker emits undefined → 0n, "anyone" — the filter is removed, not stuck.
                onChange={(id) => refilter(() => setActorId(id ?? 0n))}
              />
            </Box>
          </Flex>
        </FilterField>
        {/* WHICH DATE, THEN WHICH WINDOW — one panel (a-date-type-is-picked-inside-the-range-panel). Opens on the last 7
            days — see DEFAULT_RANGE. */}
        <FilterField w="auto">
          <DateRangePicker
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={RESTOCK_DATE_FIELDS.map((f) => ({ value: f.value, label: t(f.labelKey) }))}
            field={dateField}
            onFieldChange={(v) => refilter(() => setDateField(v))}
            open={dateOpen}
            onOpenChange={setDateOpen}
            sheetOnPhone
            testId="restock-inbound-date"
          />
        </FilterField>
      </FilterBar>

      {/* One panel, whose value tracks the active tab: every tab shows the SAME list — only the `status` sent to the RPC
          differs. On a phone the tabs are pills, as many rows as they need, like the restock's own page. */}
      <Tabs.Root value={tab} onValueChange={(e) => refilter(() => setTab(e.value))}>
        {isMobile ? (
          <SectionNav
            compact
            wrap
            select
            sections={RESTOCK_STATUS_TABS.map((item) => ({ key: item.value, label: t(item.labelKey), icon: TAB_ICON[item.value] ?? List }))}
            ariaLabel={t("restock.inbound.statusNav")}
            active={tab}
            onSelect={(value) => refilter(() => setTab(value))}
            testIdOf={(value) => `restock-tab-${value}`}
          />
        ) : (
          <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
            {RESTOCK_STATUS_TABS.map((item) => (
              <Tabs.Trigger key={item.value} value={item.value} flexShrink={0} data-testid={`restock-tab-${item.value}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}
          </Tabs.List>
        )}

        <Tabs.Content value={tab}>
          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="restock-inbound-error">
                {error}
              </Text>
            )}

            {!isMobile && bulkBar}

            {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (motion-is-small-quick-and-shared).
                Once — a refresh keeps the rows mounted, so nothing fades again. */}
            {loading ? (
              <ListSkeleton testId="restock-inbound-loading" />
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
              hasNext={query.isPlaceholderData ? undefined : page * pageSize < Math.max(totalItems, parcelTotal)}
              resetKey={[
                tab,
                term,
                requesterFilter,
                actorRole,
                actorId,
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
              testId="restock-inbound-pager"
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

      {isMobile && bulkBar}
    </Stack>
  );
}

/**
 * ONE RESTOCK'S ROW ACTS (backlog #208) — a component, so each row holds its own Sign for Box state; the dialog is drawn
 * BESIDE the row, never inside it, so a click in it never reaches the row's own click.
 */
function RestockRowActs({
  request,
  teamId,
  onTags,
  children,
}: {
  request: RestockRequest;
  teamId: bigint | undefined;
  /** *Ubah Tag* — given only when the reader may tag (`mayTagRestock`); the page mounts the popup it opens. */
  onTags?: () => void;
  children: (acts: ReturnType<typeof useWarehouseRestockRow>) => ReactNode;
}) {
  const acts = useWarehouseRestockRow(request, teamId, onTags);

  return (
    <>
      {children(acts)}
      {acts.dialog}
    </>
  );
}
