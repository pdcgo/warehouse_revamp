import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  Heading,
  Icon,
  Separator,
  Spacer,
  Stack,
  Table,
  Tabs,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowRight, ClipboardList, Download, PackageOpen, PackageSearch, Printer, ScanBarcode, ScanLine, ScanSearch, SearchX, SquareCheck, X, Zap } from "lucide-react";
import { Menu, Portal } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { toaster } from "../../components/feedback/Toaster";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { PileSearchDialog } from "./components/PileSearchDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { type AppliedFilter, FilterBar, FilterField, FilterMore, FilterSearch } from "../../components/chrome/FilterBar";
import { FilterChipSet, FilterChips } from "../../components/chrome/FilterChips";
import { FilterGroup } from "../../components/chrome/FilterPanel";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { useShipmentChannelOptions } from "../../features/shipment/queries";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ALL_DATES, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { CopyText } from "../../components/chrome/CopyText";
import { OrderCourierBadge } from "../../features/orders/OrderCourierBadge";

import { canWrite, useTeam } from "../../features/team/TeamContext";
import { pickPath } from "../../features/picking/bulkPick";
import { fromHere } from "../../lib/cameFrom";
import { useOrders, useOrderStat } from "../../features/orders/queries";
import { OrderExportView, useOrderExport } from "../../features/orders/useOrderExport";
import type { OrderFilters } from "../../features/orders/queries";
import { summariseOrderStat } from "../../features/orders/stat";
import { useTeams } from "../../features/teams/queries";
import { ORDER_STATUSES } from "../../components/badges/OrderStatusBadge";
import {
  AwbCell,
  DateAgoCell,
  DeadlineCell,
  Nothing,
  PersonTeamCell,
  ShopRefCell,
} from "../../features/orders/OrderRowCells";
import { deadlineUrgency, hoursFromNow, orderDeadline, orderPlatformDate } from "../../features/orders/deadline";
import { useTypists } from "../../features/orders/typists";
import { ActorName, RootTeamBadge } from "../../components/entity/ActorName";
import { NO_SHOPS, useShopsByIds, type ShopNames } from "../../features/shops/queries";
import { useIsMobile, useIsWide } from "../../layouts/shell";
import { formatUnixDateTimeShort, formatUnixRelative } from "../../lib/datetime";
import { useDebounced } from "../../lib/useDebounced";
import { boolCodec, dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import type { WarehouseStep } from "./steps";
import { allowsMove, bulkMoves, hasMove, isBack, moveIcon, stepLabelKey, stepOfStatus } from "./steps";
import type { BulkMove } from "./steps";
import type { WarehouseTab } from "./tabs";
import { WAREHOUSE_TABS } from "./tabs";
import { useStepMove } from "./useStepMove";
import { orderRowActs } from "./components/RowActions";
import { RowMenu, RowMenuButton, RowMenuDots, useClosingMenuLetsGoOfTheFocus } from "../../components/chrome/RowMenu";
import { StepBackDialog } from "./components/StepBackDialog";
import { MoveConfirm } from "./components/MoveConfirm";
import type { MoveAsk } from "./components/MoveConfirm";
import { HandoverScanDialog } from "./components/HandoverScanDialog";
import { FindParcelDialog } from "./components/FindParcelDialog";
import { ReceiveReturnDialog } from "../../features/orders/ReceiveReturnDialog";
import { ScanLabelDialog } from "./components/ScanLabelDialog";
// KEMAS PESANAN — the pick station, a row's status popup and Paksa Dikemas (backlog #182,
// the-pick-station-prototype-is-accepted).
import { PickStation } from "./components/PickStation";
import type { StationOpening } from "./components/PickStation";
import { RowStatusPopup } from "./components/RowStatusPopup";
import { ForceConfirm } from "./components/ForceConfirm";
import { useAuth } from "../../features/auth/AuthContext";
import { printReceiptsPath } from "../print-receipts/path";
// CETAK ULANG LABEL (a-changed-label-asks-the-warehouse-to-reprint): the badge beside the status, the phone block's line
// and the *Perlu cetak ulang* filter — drawn from the server's `reprint_label` (the-reprint-label-prototype-is-accepted).
import { ReprintLabelBlockLine, ReprintLabelFilter, StatusWithReprint } from "../../features/orders/ReprintLabel";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { OrderTagFilter } from "../../features/orders/tags/OrderTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfOrder } from "../../features/orders/tags/orderTags";
import { NO_ORDER_TAGS, mayTagOrder, useOrderTagCatalogue } from "../../features/orders/tags/tagQueries";
import { OrderRowTagsPopup } from "../../features/orders/tags/OrderRowTags";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// Every tab is a status (or two) now, so any of them is read back from the URL — Retur included
// (the-warehouse-list-has-a-returns-tab).
const TAB_CODEC = oneOfCodec(WAREHOUSE_TABS.map((item) => item.id));
const MARKETPLACE_CODEC = enumCodec(MARKETPLACES);

/** Every status an order can be in — what "Semua" counts. */
const EVERY_STATUS = ORDER_STATUSES.map((meta) => meta.status);

// THE WAREHOUSE'S ORDER LIST — `/outbound/warehouse-orders`, the crew's screen, with the old system's columns
// (`the-warehouse-row-is-the-old-systems-columns`), accepted as the design with its gaps closed
// (`the-warehouse-order-list-is-accepted`).
//
// The owner's row: who wrote it down (person, team) · the storefront (marketplace + shop, the order id
// under it) · the AWB (courier, resi under it) · qty · status · when we wrote it down and how long ago ·
// when the buyer ordered and how long ago — or, when the order has one, the ship-by DEADLINE in place of
// that "ago", loud as it is on the seller's list, with an overdue row tinted. No money anywhere: a
// building that ships for many sellers has no business reading their prices.
//
// THE GAPS IT WENT LIVE WITH CLOSED:
//   · Mark Packed is the pick page's, after every line is scanned exact — no row menu or Change Step offers it
//     (the-item-scans-live-on-the-page); the item scan lives on that one page, opened by Scan Label
//     (the-pick-page-opens-first-by-the-label, scan-label-opens-the-pick-page);
//   · a label is looked up on the server, every match shown, cancelled ones skipped — Scan Label and the handover alike
//     (two-orders-on-one-label-are-shown-not-chosen);
//   · Retur after Sudah diserahkan, with Receive a Return in the header (the-warehouse-list-has-a-returns-tab);
//   · a monitoring team reads it all and writes nothing (canWrite, as the old page had it).
/** What the Filter panel holds (the-warehouse-filters-fold-behind-one-button) — its draft, applied on Terapkan. */
interface FoldedFilters {
  marketplace: Marketplace;
  courier: bigint;
  tagIds: bigint[];
  reprint: boolean;
}

const NO_FOLDED: FoldedFilters = { marketplace: Marketplace.UNSPECIFIED, courier: 0n, tagIds: [], reprint: false };
const NO_COURIERS: ShipmentChannel[] = [];

export function PickQueuePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const mobile = useIsMobile();
  // A row's step button only from 1440 wide (a-rows-button-shows-only-from-1440) — below, its ⋯ alone.
  const wide = useIsWide();

  // THE STEP TAB AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from an
  // order, opens the same narrowed list. The selection, the page and the dialogs do not.
  const [tab, setTab] = useUrlState("step", "toConfirm", TAB_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [range, setRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  // The crew's three filters — seller team, marketplace, courier (the-filter-gains-seller-marketplace-and-courier).
  // The shipment-state switch is gone: the status tabs are it.
  const [sellerId, setSellerId] = useUrlState("team", 0n, idCodec);
  const [marketplace, setMarketplace] = useUrlState("marketplace", Marketplace.UNSPECIFIED, MARKETPLACE_CODEC);
  // The courier is its shipment channel id (shipment-channel-is-an-id-into-shipment-service).
  const [courier, setCourier] = useUrlState("courier", 0n, idCodec);
  // PERLU CETAK ULANG (the-reprint-label-prototype-is-accepted): only the orders marked Cetak ulang label — on the server,
  // so the tab counts follow it; `?reprint=1` in the address like every filter here.
  const [reprint, setReprint] = useUrlState("reprint", false, boolCodec);
  // ORDER TAGS (backlog #100, the-order-tags-prototype-is-accepted): the warehouse sees and filters the same tags the
  // selling team does — the order's own — several at once, an order shown when it carries ANY; on the server
  // (`tag_ids`), so the tab counts and Ekspor follow; `?tag=1,2` in the address like every filter here.
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);

  // ── THE WORKBENCH (`a-warehouse-step-moves-by-the-old-systems-table`, `scanning-is-the-crews-hands`) ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [findOrder, setFindOrder] = useState<Order | null>(null);
  // *Ubah Tag* from a row's ⋯ (#233, ubah-tag-is-in-every-tagged-lists-row-menu): the order whose tag popup is open — the
  // page's, beside the rows, as Cari Paket's; `open` false keeps it a beat for its closing motion.
  const [tagging, setTagging] = useState<{ id: bigint; open: boolean } | null>(null);
  // SCAN LABEL (scan-label-opens-the-pick-page) and RECEIVE A RETURN (a-return-is-received-by-search-then-forced).
  const [scanLabelOpen, setScanLabelOpen] = useState(false);
  const [receiving, setReceiving] = useState(false);
  // CARI DI TUMPUKAN (find-in-the-pile-is-a-list-of-resi) — a list of resi found by scanning the pile; nothing asked.
  const [pileOpen, setPileOpen] = useState(false);
  // Orders on their way back to the queue — the one move that asks for a reason first.
  const [goingBack, setGoingBack] = useState<Order[] | null>(null);
  // A FORWARD MOVE WAITING ON ITS CONFIRM (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
  const [asking, setAsking] = useState<MoveAsk | null>(null);

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // The warehouse's Owner, Admin and Staff move orders and receive returns; a monitoring team reads only
  // (the-admin-team-monitors-read-only). Printing and exporting are reads, so they stay.
  const mayWrite = canWrite(current);
  // PINDAI UNTUK KEMAS (the-pick-station-design-is-accepted, its 🔄 point 3; named so by
  // both-scans-listen-with-a-pulse-under-the-manual-field): a writer's first header action opens the pick
  // station, in Scan Label's place — the phone's pinned icon too (scan-label-stays-an-icon-on-a-phone). A monitoring team
  // keeps Scan Label: it opens an order's pick page to read. `stationOpen` carries the order a row's *Kemas dengan scan*
  // put inside it, with a new token each opening so the station starts fresh.
  const [stationOpen, setStationOpen] = useState<StationOpening | null>(null);
  function openStation(order?: Order) {
    setStationOpen((prev) => ({ token: (prev?.token ?? 0) + 1, order: order ?? null }));
  }
  const scanDoor =
    mayWrite && warehouseId !== undefined
      ? {
          label: t("warehouseOrders.pickStation.door"),
          icon: ScanBarcode,
          testId: "warehouse-orders-pick-station",
          onClick: () => openStation(),
        }
      : {
          label: t("warehouseOrders.header.scanLabel"),
          icon: ScanBarcode,
          testId: "warehouse-orders-scan-label",
          onClick: () => setScanLabelOpen(true),
        };
  // PAKSA DIKEMAS FOR THE TICKED ORDERS (Ubah Langkah — a-warehouse-may-force-an-order-to-picked-without-scanning): the
  // orders waiting on its one confirm, and who the history will name.
  const [forcingMany, setForcingMany] = useState<Order[] | null>(null);
  const { identity } = useAuth();
  // The Tag filter's options — the orders' one list, every team's (OrderTagList, a picker feed).
  const tagCatalogue = useOrderTagCatalogue(current?.teamId).data ?? NO_ORDER_TAGS;
  // The couriers, for the Filter panel's chips — the courier picker's own feed.
  const couriers = useShipmentChannelOptions().data ?? NO_COURIERS;

  // THE FILTER PANEL'S DRAFT (the-warehouse-filters-fold-behind-one-button): on a desktop the panel's chips change this,
  // not the list — Terapkan applies it, Reset empties it, and opening the panel copies what is applied into it.
  const [draft, setDraft] = useState<FoldedFilters>(NO_FOLDED);
  const seedDraft = () => setDraft({ marketplace, courier, tagIds, reprint });
  const applyDraft = () =>
    refilter(() => {
      setMarketplace(draft.marketplace);
      setCourier(draft.courier);
      setTagIds(draft.tagIds);
      setReprint(draft.reprint);
    });

  const debouncedSearch = useDebounced(search.trim());
  const filters: OrderFilters = useMemo(() => {
    const { fromUnix, toUnix } = resolveRange(range);
    return {
      search: debouncedSearch,
      shopId: 0n,
      fromUnix,
      toUnix,
      sellerTeamId: sellerId,
      marketplace,
      shipmentChannelId: courier,
      reprintLabel: reprint,
      tagIds,
    };
  }, [debouncedSearch, range, sellerId, marketplace, courier, reprint, tagIds]);
  const filterCount = [
    search.trim() !== "",
    !isAllDates(range),
    sellerId > 0n,
    marketplace !== Marketplace.UNSPECIFIED,
    courier > 0n,
    reprint,
    tagIds.length > 0,
  ].filter(Boolean).length;
  const filtered = filterCount > 0;
  // The ones behind the desktop's Filter button (the-warehouse-filters-fold-behind-one-button) — its number, what is
  // APPLIED (the panel's draft is not counted until Terapkan).
  const moreCount = [marketplace !== Marketplace.UNSPECIFIED, courier > 0n, tagIds.length > 0, reprint].filter(Boolean).length;

  const activeTab = WAREHOUSE_TABS.find((item) => item.id === tab) ?? WAREHOUSE_TABS[0]!;
  const status = activeTab.status ?? OrderStatus.UNSPECIFIED;
  // Retur is two statuses at once — return and return_completed.
  const statuses = activeTab.statuses;

  const query = useOrders({ teamId: warehouseId, page, pageSize, status, statuses, filters });
  const stat = summariseOrderStat(useOrderStat({ teamId: warehouseId, filters }).data);
  const teams = useTeams({ page: 1, pageSize: 200, reference: true });
  const teamName = (id: bigint) => teams.data?.teams.find((team) => team.id === id)?.name ?? "";

  // WHAT THE PANEL IS NARROWING, NAMED (active-filters-are-a-line-of-chips-under-the-strip) — only the Filter panel's
  // four, in its order, each a chip with an × that sets it back at once. The search, the date and the team are not here:
  // their own controls already show what they hold. Each tag is a chip of its own.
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
    ...tagIds.map((id) => ({
      id: `tag-${id}`,
      group: group("tag"),
      label: tagCatalogue.find((tag) => tag.id === id)?.name ?? `#${id}`,
      onRemove: () => refilter(() => setTagIds(tagIds.filter((other) => other !== id))),
    })),
    ...(reprint
      ? [{ id: "reprint", group: group("reprint"), label: t("orders.reprintLabel.filter"), onRemove: () => refilter(() => setReprint(false)) }]
      : []),
  ];
  // The page's shops, named across teams in one read (the-warehouse-row-fills-from-shop-and-user-by-ids).
  const shopNames = useShopsByIds({ shopIds: (query.data?.orders ?? []).map((order) => order.shopId) }).data ?? NO_SHOPS;

  const orders = query.data?.orders ?? [];
  // The order whose tag popup is open — none once a Tag filter's re-read has dropped its row (the popup goes with it).
  const taggedOrder = tagging ? orders.find((order) => order.id === tagging.id) : undefined;
  // Who typed each order in — one UserByIDs for the page.
  const typistOf = useTypists(orders);
  const totalItems = query.data?.totalItems ?? 0;
  const loading = query.isPending && warehouseId !== undefined;
  const error = query.isError ? rpcError(query.error) : "";

  // The count on a tab — Retur's is its two statuses together, Semua's every status.
  function tabCount(item: WarehouseTab): number | undefined {
    if (item.status === undefined) return undefined;
    if (item.statuses) return item.statuses.reduce((n, s) => n + stat.count(s), 0);
    if (item.status === OrderStatus.UNSPECIFIED) return EVERY_STATUS.reduce((n, s) => n + stat.count(s), 0);
    return stat.count(item.status);
  }

  const { move } = useStepMove(warehouseId);
  const selectedOrders = orders.filter((order) => selected.has(String(order.id)));
  // WHAT EACH BULK ACTION TAKES (owner: *"keluarkan juga action yang relevan dengan statusnya, di button yang tidak bisa
  // mengubah semua line kasih jumlahnya"*, a-bulk-action-counts-the-orders-it-takes) — the card shows an action only when
  // it takes one of the ticked orders, and its number when it does not take them all.
  const tickedStatuses = selectedOrders.map((order) => order.status);
  const tickedMoves = bulkMoves(tickedStatuses);
  const movable = tickedStatuses.filter(hasMove).length;
  const pickable = tickedStatuses.filter((status) => status === OrderStatus.PROCESSED).length;

  const exporter = useOrderExport();
  // EXPORT — IN THE HEADER'S ACTIONS (owner: *"export masuk action di atas"*, export-is-a-header-action): EVERY row the
  // filters and the tab hold, the ticks never narrowing it (owner: *"export itu semuanya sesuai filter"*,
  // export-takes-every-row-the-filter-holds); never off. It reads, so a monitor has it too. Its test id is the one it had
  // on the bar — the tester's specs reach for it by that name.
  const exportLabel = exporter.progress
    ? t("orders.export.running", { done: exporter.progress.done, total: exporter.progress.total })
    : undefined;
  const exportOrders = () =>
    warehouseId !== undefined &&
    void exporter.start({
      teamId: warehouseId,
      filters,
      status,
      view: OrderExportView.WAREHOUSE,
      statuses,
    });
  const exportWords = t("warehouseOrders.bulk.exportAll");
  const allOnPageSelected = orders.length > 0 && orders.every((order) => selected.has(String(order.id)));

  function toggle(id: bigint) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(String(id))) next.delete(String(id));
      else next.add(String(id));
      return next;
    });
  }

  function toggleAll() {
    setSelected(allOnPageSelected ? new Set() : new Set(orders.map((order) => String(order.id))));
  }

  // A move from a row or the bulk bar — NOTHING RUNS UNTIL IT IS CONFIRMED (owner: *"action yang call api butuh confirm
  // dialog dulu, yang bulk kasih list ordernya"*, a-move-confirms-first-and-a-bulk-one-lists-its-orders). Going BACK asks
  // for a reason (StepBackDialog); a move forward asks MoveConfirm. `skipped`: the ticked orders it leaves out.
  function requestMove(list: Order[], to: WarehouseStep, skipped = 0) {
    const back = list.some((order) => {
      const from = stepOfStatus(order.status);
      return from !== undefined && isBack(from, to);
    });

    if (back) {
      setGoingBack(list);
      return;
    }

    setAsking({ list, to, skipped });
  }

  // ONE CALL for the whole list, each order with its own result — the toast says what did not move.
  async function applyMove(list: Order[], to: WarehouseStep, note = "") {
    await move(list, to, { note });
    setSelected(new Set());
  }

  // CETAK RESI OPENS THE PRINT PAGE (the-print-page-and-the-courier-count-prototype-is-accepted) with these orders, in the
  // list's order, opened with where it came from so Back returns to the list as it was (a-form-returns-where-it-was-opened).
  // The page prints them as one PDF (OrderLabels) and, with Konfirmasi setelah dicetak on, confirms the Perlu konfirmasi
  // ones it printed. Opening it prints and moves nothing.
  function openPrintPage(list: Order[]) {
    navigate(printReceiptsPath(list.map((order) => order.id)), { state: fromHere(location) });
  }

  // A ROW'S PRINT LABEL is the same page with that one order (a-rows-print-label-opens-the-print-page) — same switches,
  // same rules as the bar's Cetak Resi.
  function printOne(order: Order) {
    openPrintPage([order]);
  }

  // THE BAR'S CETAK RESI — the ticked rows.
  function printSelected() {
    openPrintPage(selectedOrders);
  }

  // AMBIL PESANAN (the-bulk-pick-list-prototype-is-accepted): the ticked orders that are Dikemas go onto the pick
  // list, in the list's order; the others are skipped and the toast says how many, as Hand Over does for what is not
  // packed (the-bulk-actions-are-always-on-screen). The page is opened with where it came from, so Back returns to the
  // list as it was (a-form-returns-where-it-was-opened). A read — it moves nothing.
  function openPickList() {
    const processed = selectedOrders.filter((order) => order.status === OrderStatus.PROCESSED);
    const skipped = selectedOrders.length - processed.length;

    if (processed.length === 0) {
      toaster.create({ type: "warning", title: t("bulkPick.noneConfirmed") });
      return;
    }

    if (skipped > 0) toaster.create({ type: "warning", title: t("bulkPick.skipped", { count: skipped }) });

    navigate(pickPath(processed.map((order) => order.id)), { state: fromHere(location) });
  }

  // MOVECONFIRM'S YES — the move, one call for the list. What it left out the confirm said before it ran.
  async function confirmMove() {
    if (!asking) return;
    await applyMove(asking.list, asking.to);
  }

  // A ROW OPENS THE ORDER'S PAGE (owner: *"dari order klik langsung buka detail saja"*,
  // the-pick-page-takes-any-number-of-orders) — to read it; picking is the bar's or a row's Ambil Pesanan,
  // or a scanned label. With the way back to the list as it was.
  function openDetail(orderId: bigint) {
    navigate(`/outbound/warehouse-orders/${orderId}/detail`, { state: fromHere(location) });
  }

  // A ROW'S ACTIONS (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click): its one step button, and
  // every action in its menu — the ⋯ at the row's end (a right-click opens nothing of ours) — the dialogs they open (Cari Paket,
  // going back, the tag popup) are the page's, beside the rows. *Ubah Tag* only for whoever may tag the order (#233 — the
  // order pages' gate: this warehouse ships it, every role but a monitor).
  function rowActs(order: Order) {
    return orderRowActs(
      order,
      {
        canMove: mayWrite,
        onMove: (to) => requestMove([order], to),
        onFind: () => setFindOrder(order),
        onPrint: () => printOne(order),
        onTags: mayTagOrder(current, mayWrite, order) ? () => setTagging({ id: order.id, open: true }) : undefined,
        // The one pick page with this order (the-pick-page-takes-any-number-of-orders), with the way back to the list as
        // it was — its tab and filters (a-form-returns-where-it-was-opened).
        onOpen: () => navigate(pickPath([order.id]), { state: fromHere(location) }),
      },
      t,
    );
  }

  // A phone's block: the ⋯ opening the row's menu as a bottom sheet — no step button, a phone being under 1440
  // (a-rows-button-shows-only-from-1440).
  function blockActions(order: Order): ReactNode {
    const acts = rowActs(order);

    return (
      <Flex align="center" gap="1">
        <RowMenuButton
          title={acts.title}
          items={acts.items}
          label={t("warehouseOrders.row.actions")}
          testId={`pick-queue-actions-${order.id}`}
          menuTestId={`pick-queue-row-menu-${order.id}`}
        />
      </Flex>
    );
  }

  function refilter(apply: () => void) {
    apply();
    setPage(1);
  }

  // The strip's Hapus Filter and the empty hint's are one function (an-empty-list-shows-a-hint).
  function clearFilters() {
    refilter(() => {
      setSearch("");
      setRange(ALL_DATES);
      setSellerId(0n);
      setMarketplace(Marketplace.UNSPECIFIED);
      setCourier(0n);
      setReprint(false);
      setTagIds(NO_TAGS);
    });
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("picking.title")}</Heading>
        <Text color="fg.muted" data-testid="pick-queue-no-team">
          {t("picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("picking.title")}</Heading>
        <Text color="fg.muted" data-testid="pick-queue-not-warehouse">
          {t("picking.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter">
      {/* THE HEADER'S ACTIONS, ONE LIST FOR BOTH SHELLS (HeaderActions). A phone's header is one row
          (the-phone-header-is-one-row), its actions their icons — past two they fold into ⋯ (a-phone-header-action-is-an-icon);
          Scan Label is PINNED, always its own icon (scan-label-stays-an-icon-on-a-phone): it is how the crew opens an order
          (scan-label-opens-the-pick-page), and it only reads, so a monitor has it too. A desktop shows three at most
          (a-desktop-header-shows-three-actions): past three the two IMPORTANT ones — the two scans the crew makes all day,
          Scan Label and Scan Handover (the-two-scans-stay-on-the-desktop-header) — and Export and Receive a Return behind ⋯. */}
      <Flex align="center" gap="card" wrap={mobile ? "nowrap" : "wrap"} data-testid="warehouse-orders-header">
        <Heading size="md" flexShrink={0}>
          {t("picking.title")}
        </Heading>
        <Badge colorPalette="brand" truncate minW="0">
          {current.teamName}
        </Badge>
        <Spacer />
        <HeaderActions
          menuLabel={t("orders.actions")}
          menuTestId="warehouse-orders-actions"
          actions={[
            {
              id: "scanLabel",
              label: scanDoor.label,
              icon: scanDoor.icon,
              testId: scanDoor.testId,
              pinned: true,
              important: true,
              onClick: scanDoor.onClick,
            },
            {
              id: "export",
              label: exportLabel ?? exportWords,
              icon: Download,
              testId: "pick-queue-bulk-export",
              loading: exportLabel !== undefined,
              onClick: exportOrders,
            },
            mayWrite && {
              id: "handover",
              label: t("warehouseOrders.header.scanHandover"),
              icon: ScanLine,
              testId: "warehouse-orders-handover",
              important: true,
              onClick: () => setHandoverOpen(true),
            },
            // RECEIVE A RETURN (a-return-is-received-by-search-then-forced) — the parcel came back to the door.
            mayWrite && {
              id: "receive",
              label: t("picking.action.receiveReturn"),
              icon: PackageOpen,
              primary: true,
              testId: "pick-queue-receive",
              onClick: () => setReceiving(true),
            },
            // CARI DI TUMPUKAN (find-in-the-pile-is-a-list-of-resi) — behind ⋯ on a desktop, after Terima Retur.
            mayWrite && {
              id: "pile",
              label: t("warehouseOrders.pile.title"),
              icon: ScanSearch,
              testId: "warehouse-orders-pile",
              onClick: () => setPileOpen(true),
            },
          ]}
        />
      </Flex>

      {/* THE CREW'S FILTERS (owner — `the-warehouse-filters-by-team-marketplace-and-courier`). No "filter
          type" and no second status: one search box looks everywhere, and the steps are the tabs. On a desktop the search
          and the date stay in the strip — the two used every visit — and the rest fold behind one Filter button
          (the-warehouse-filters-fold-behind-one-button); a phone has them all in its sheet already. The team stays in the
          strip too, and the panel's chips apply on Terapkan, not as they are clicked. */}
      <FilterBar
        active={filtered}
        count={filterCount}
        applied={applied}
        testId="warehouse-orders-filters"
        onClear={clearFilters}
      >
        {/* The search takes all the room the strip leaves (owner: *"search full"*, the-search-fills-the-strip). */}
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("orders.searchPlaceholder")}
          testId="warehouse-orders-search"
          fill
        />
        <FilterField w="auto">
          <DateRangePicker value={range} onChange={(r) => refilter(() => setRange(r))} testId="warehouse-orders-date" />
        </FilterField>

        {/* WHOSE ORDER — the selling team, in the strip (owner: *"tim keluar dari filter"*). A search select: sellers grow
            with the business. */}
        <FilterField w="15rem" testId="warehouse-orders-team-filter">
          <TeamSelect
            teamType={TeamType.SELLING}
            value={sellerId > 0n ? sellerId : undefined}
            placeholder={t("warehouseOrders.filter.team")}
            // Every option is a selling team — the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
            showType={false}
            onChange={(id) => refilter(() => setSellerId(id))}
          />
        </FilterField>

        <FilterMore count={moreCount} onOpen={seedDraft} onApply={applyDraft} onReset={() => setDraft(NO_FOLDED)}>
          {mobile ? (
            // A PHONE'S SHEET is unchanged — the pickers, each applied as it changes (a-phone-filters-from-a-sheet).
            <>
              <FilterField w="15rem" testId="warehouse-orders-marketplace-filter">
                <MarketplaceSelect
                  value={marketplace}
                  placeholder={t("orders.marketplaceAll")}
                  onChange={(m) => refilter(() => setMarketplace(m))}
                />
              </FilterField>
              <FilterField w="15rem" testId="warehouse-orders-courier-filter">
                <ShipmentChannelSelect
                  value={courier}
                  placeholder={t("warehouseOrders.filter.courier")}
                  onChange={(channelId) => refilter(() => setCourier(channelId))}
                />
              </FilterField>
              <FilterField w="15rem" testId="warehouse-orders-tag-filter">
                <OrderTagFilter tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
              </FilterField>
              <ReprintLabelFilter checked={reprint} onChange={(on) => refilter(() => setReprint(on))} />
            </>
          ) : (
            // A DESKTOP'S PANEL — every option a chip, one click; the pick is the draft until Terapkan.
            <>
              <FilterGroup label={t("warehouseOrders.filter.group.marketplace")} testId="warehouse-orders-marketplace-filter">
                <FilterChips
                  value={draft.marketplace}
                  all={Marketplace.UNSPECIFIED}
                  allLabel={t("common.all")}
                  // Each chip carries the logo its badge carries (a-marketplace-and-a-courier-carry-their-logo).
                  options={MARKETPLACES.map((m) => ({
                    value: m,
                    label: marketplaceLabel(m),
                    leading: <BrandLogo marketplace={m} />,
                  }))}
                  ariaLabel={t("warehouseOrders.filter.group.marketplace")}
                  onChange={(m) => setDraft((d) => ({ ...d, marketplace: m }))}
                  testId="warehouse-orders-marketplace-chip"
                />
              </FilterGroup>
              {/* THE COURIER — what parcels are grouped by before a pickup. */}
              <FilterGroup label={t("warehouseOrders.filter.group.courier")} testId="warehouse-orders-courier-filter">
                <FilterChips
                  value={draft.courier.toString()}
                  all="0"
                  allLabel={t("common.all")}
                  options={couriers.map((c) => ({
                    value: c.id.toString(),
                    label: c.name,
                    leading: <BrandLogo courier={c.code} />,
                  }))}
                  ariaLabel={t("warehouseOrders.filter.group.courier")}
                  onChange={(id) => setDraft((d) => ({ ...d, courier: BigInt(id) }))}
                  testId="warehouse-orders-courier-chip"
                />
              </FilterGroup>
              {/* THE TAGS — several at once, an order shown when it carries ANY. */}
              <FilterGroup label={t("warehouseOrders.filter.group.tag")} testId="warehouse-orders-tag-filter">
                <FilterChipSet
                  value={draft.tagIds.map(String)}
                  allLabel={t("common.all")}
                  options={tagCatalogue.map((tag) => ({ value: tag.id.toString(), label: tag.name }))}
                  ariaLabel={t("warehouseOrders.filter.group.tag")}
                  onChange={(ids) => setDraft((d) => ({ ...d, tagIds: ids.map((id) => BigInt(id)) }))}
                  testId="warehouse-orders-tag-chip"
                />
              </FilterGroup>
              <FilterGroup label={t("warehouseOrders.filter.group.reprint")} testId="warehouse-orders-reprint-filter">
                <FilterChips
                  value={draft.reprint ? "on" : "all"}
                  all="all"
                  allLabel={t("common.all")}
                  options={[{ value: "on", label: t("orders.reprintLabel.filter") }]}
                  ariaLabel={t("warehouseOrders.filter.group.reprint")}
                  onChange={(v) => setDraft((d) => ({ ...d, reprint: v === "on" }))}
                  testId="warehouse-orders-reprint-chip"
                />
              </FilterGroup>
            </>
          )}
        </FilterMore>
      </FilterBar>

      <Tabs.Root
        value={tab}
        onValueChange={(e) => {
          setTab(e.value);
          setSelected(new Set());
          setPage(1);
        }}
      >
        <Tabs.List flexWrap="wrap" rowGap="1">
          {WAREHOUSE_TABS.map((item) => {
            const count = tabCount(item);

            return (
              <Tabs.Trigger
                key={item.id}
                value={item.id}
                flexShrink="0"
                whiteSpace="nowrap"
                data-testid={`pick-tab-${item.id}`}
              >
                {t(item.labelKey)}
                {/* The count in the main tone (owner: *"angka di tab buat merah"*, a-tabs-count-is-in-the-main-tone). */}
                {count !== undefined && (
                  <Badge size="xs" variant="subtle" colorPalette="brand" data-testid={`pick-tab-count-${item.id}`}>
                    {count}
                  </Badge>
                )}
              </Tabs.Trigger>
            );
          })}

          {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). The rows under it do not
              fade: a tab here narrows the list (a-filter-answers-as-it-changes). */}
          <Tabs.Indicator />
        </Tabs.List>
      </Tabs.Root>

          <Stack gap="card">
            {error && (
              <Text color="error.fg" data-testid="pick-queue-error">
                {error}
              </Text>
            )}

            {/* THE ACTION CARD — ON SCREEN FROM THE START (owner: *"aksi yang perlu centang apa tidak bisa muncul
                dari awal saja?"*, the-bulk-actions-are-always-on-screen): an instruction until a row is ticked, the actions
                after (the-bulk-bar-instructs-until-a-tick). Tried in the table's header for a day and dropped (owner: *"jelek
                sih ternyata"*, the-bulk-actions-stay-above-the-table). Export is in the header's actions
                (export-is-a-header-action). */}
            <BulkBar
              count={selectedOrders.length}
              total={totalItems}
              canWrite={mayWrite}
              moves={tickedMoves}
              movable={movable}
              pickable={pickable}
              // A move runs on the ticked orders that allow it — its number on the menu said how many.
              onMove={(to) => {
                const takes = selectedOrders.filter((order) => allowsMove(order.status, to));
                requestMove(takes, to, selectedOrders.length - takes.length);
              }}
              // Paksa Selesai Dikemas takes the Dikemas ones, as Ambil Pesanan does — counted the same way.
              onForce={() => setForcingMany(selectedOrders.filter((order) => order.status === OrderStatus.PROCESSED))}
              onPickList={openPickList}
              onPrint={printSelected}
              onClear={() => setSelected(new Set())}
            />

            {/* The first load shows the rows' shape, never a spinner on an empty page (motion-is-small-quick-and-shared). */}
            {loading ? (
              <ListSkeleton testId="pick-queue-loading" />
            ) : (
              <RefreshOverlay busy={query.isFetching && !query.isPending}>
                {mobile ? (
                  <Stack gap="2" data-testid="pick-queue-blocks">
                    {orders.map((order) => (
                      <OrderBlock
                        key={String(order.id)}
                        order={order}
                        team={teamName(order.teamId)}
                        shops={shopNames}
                        typist={typistOf(order.createdByUserId)}
                        tags={tagsOfOrder(order)}
                        selected={selected.has(String(order.id))}
                        onToggle={() => toggle(order.id)}
                        onOpen={() => openDetail(order.id)}
                        actions={blockActions(order)}
                        status={<RowStatusPopup order={order} warehouseId={warehouseId} mayWrite={mayWrite} onPackWithScan={openStation} />}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Box overflowX="auto" w="full" maxW="full" minW="0">
                    <Table.Root size="sm" data-testid="pick-queue-table">
                      <Table.Header>
                        <Table.Row>
                          <Table.ColumnHeader w="1">
                            <Checkbox.Root
                              size="sm"
                              checked={allOnPageSelected}
                              onCheckedChange={toggleAll}
                              aria-label={t("warehouseOrders.row.selectAll")}
                              data-testid="pick-queue-select-all"
                            >
                              <Checkbox.HiddenInput />
                              <Checkbox.Control />
                            </Checkbox.Root>
                          </Table.ColumnHeader>
                          {/* The order's own number, right of its box (owner: *"#id ada di kanan checkbox"*,
                              the-order-id-is-right-of-the-box). */}
                          <Table.ColumnHeader ps="0" w="1">
                            {t("warehouseOrders.col.id")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            <Flex align="center" gap="1">
                              {t("warehouseOrders.col.createdBy")}
                            </Flex>
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            <Flex align="center" gap="1">
                              {t("warehouseOrders.col.shop")}
                            </Flex>
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>
                            <Flex align="center" gap="1">
                              {t("warehouseOrders.col.awb")}
                            </Flex>
                          </Table.ColumnHeader>
                          <Table.ColumnHeader textAlign="end">
                            <Flex align="center" gap="1" justify="flex-end">
                              {t("warehouseOrders.col.items")}
                            </Flex>
                          </Table.ColumnHeader>
                          <Table.ColumnHeader>{t("picking.table.status")}</Table.ColumnHeader>
                          {/* The order's tags after its status, as on the restock lists (the-order-tags-prototype-is-accepted).
                              The first chip + N on one line in a narrow column, padded 4px a side (#231, as Pesanan's
                              #223), so the name cells are not cut at 1440 beside the sidebar; a phone's block keeps three. */}
                          <Table.ColumnHeader px="1">{t("orders.tags.column")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("warehouseOrders.col.created")}</Table.ColumnHeader>
                          <Table.ColumnHeader>
                            {t("warehouseOrders.col.mpDate")}
                          </Table.ColumnHeader>
                          <Table.ColumnHeader w="1" />
                        </Table.Row>
                      </Table.Header>
                      <Table.Body>
                        {orders.map((order) => {
                          const facts = rowFacts(order, shopNames);
                          const acts = rowActs(order);
                          const tags = tagsOfOrder(order);

                          return (
                            <RowMenu key={String(order.id)} title={acts.title} items={acts.items} testId={`pick-queue-row-menu-${order.id}`}>
                            <Table.Row
                              cursor="pointer"
                              bg={facts.overdue ? "error.subtle" : undefined}
                              data-overdue={facts.overdue ? "true" : undefined}
                              onClick={() => openDetail(order.id)}
                              data-testid={`pick-queue-row-${order.id}`}
                            >
                              <Table.Cell onClick={(e) => e.stopPropagation()}>
                                <SelectBox id={order.id} checked={selected.has(String(order.id))} onToggle={() => toggle(order.id)} />
                              </Table.Cell>
                              <Table.Cell ps="0" whiteSpace="nowrap" fontVariantNumeric="tabular-nums" data-testid={`pick-queue-id-${order.id}`}>
                                #{String(order.id)}
                              </Table.Cell>
                              <Table.Cell>
                                <PersonTeamCell
                                  person={typistOf(order.createdByUserId)}
                                  team={teamName(order.teamId)}
                                  mark={order.isOverride ? <RootTeamBadge size="xs" /> : undefined}
                                />
                              </Table.Cell>
                              <Table.Cell>
                                <ShopRefCell shop={facts.shop} orderRefId={order.orderExternalRefId} />
                              </Table.Cell>
                              <Table.Cell>
                                <AwbCell channelId={order.shipmentChannelId} code={facts.resi} />
                              </Table.Cell>
                              <Table.Cell textAlign="end" data-testid={`pick-queue-qty-${order.id}`}>
                                {facts.quantity}
                              </Table.Cell>
                              <Table.Cell>
                                <StatusWithReprint
                                  order={order}
                                  status={
                                    <RowStatusPopup order={order} warehouseId={warehouseId} mayWrite={mayWrite} onPackWithScan={openStation} />
                                  }
                                />
                              </Table.Cell>
                              {/* No tag says so, as every empty cell of the table (owner: *"tag terlalu kosong kalau tidak
                                  ada"*, no-tag-is-a-dash). */}
                              <Table.Cell px="1" data-testid={`order-tags-cell-${order.id}`}>
                                {tags.length === 0 ? (
                                  <Nothing testId={`order-tags-${order.id}-none`} />
                                ) : (
                                  <RestockTagChips tags={tags} narrow testId={`order-tags-${order.id}`} />
                                )}
                              </Table.Cell>
                              <Table.Cell>
                                <DateAgoCell unix={order.createdAtUnix} testId={`pick-queue-created-${order.id}`} />
                              </Table.Cell>
                              <Table.Cell>
                                <DateAgoCell
                                  unix={facts.mpCreated}
                                  testId={`pick-queue-mp-${order.id}`}
                                  under={facts.deadline !== undefined ? <DeadlineCell unix={facts.deadline} /> : undefined}
                                />
                              </Table.Cell>
                              {/* The row's one step — from 1440 wide only (a-rows-button-shows-only-from-1440) — then the ⋯
                                  opening every action (a right-click opens nothing of ours); both stop their own click. On
                                  ONE line (#231): the cell never wraps, so at 1440 beside the sidebar, in Indonesian, the ⋯
                                  never drops under the button (the table scrolls in its box). */}
                              <Table.Cell textAlign="end" whiteSpace="nowrap">
                                <Flex align="center" justify="flex-end" gap="1" wrap="nowrap">
                                  {wide && acts.step}
                                  <RowMenuDots label={t("warehouseOrders.row.actions")} testId={`pick-queue-actions-${order.id}`} />
                                </Flex>
                              </Table.Cell>
                            </Table.Row>
                            </RowMenu>
                          );
                        })}
                      </Table.Body>
                    </Table.Root>
                  </Box>
                )}
              </RefreshOverlay>
            )}

            {/* WHICH EMPTINESS (an-empty-list-shows-a-hint): a filter that matches nothing says so and clears from here;
                an empty step keeps the sentence the screen said before, and the test id stays on it. */}
            {!loading && orders.length === 0 && !error && (
              <EmptyHint
                icon={filtered ? SearchX : PackageSearch}
                title={
                  filtered
                    ? t("orders.noOrdersMatching")
                    : statuses
                      ? t("warehouseOrders.emptyReturns")
                      : status === OrderStatus.UNSPECIFIED
                        ? t("picking.empty")
                        : t("picking.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
                }
                description={
                  filtered
                    ? t("emptyHint.noMatch")
                    : status === OrderStatus.UNSPECIFIED && !statuses
                      ? t("orders.noWarehouseOrdersHint")
                      : undefined
                }
                action={
                  filtered ? (
                    <Button variant="outline" data-testid="pick-queue-empty-clear" onClick={clearFilters}>
                      {t("orders.clearFilters")}
                    </Button>
                  ) : undefined
                }
                testId="pick-queue-empty"
              />
            )}

            {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen (every-list-pages-with-the-growing-pager,
                the-pager-is-always-on-screen). A new tab, filter or page size starts the trail over. */}
            {!loading && (
              <GrowingPager
                page={page}
                onPageChange={setPage}
                hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
                resetKey={[tab, debouncedSearch, JSON.stringify(range), sellerId, marketplace, courier, pageSize, tagIds.join(",")].join("|")}
                pageSize={pageSize}
                pageSizeOptions={PAGE_SIZE_OPTIONS}
                onPageSizeChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
                testId="pick-queue-pager"
              />
            )}
          </Stack>

      <ScanLabelDialog open={scanLabelOpen} warehouseId={warehouseId} onClose={() => setScanLabelOpen(false)} />
      {mayWrite && warehouseId !== undefined && (
        <PickStation warehouseId={warehouseId} opened={stationOpen} onClose={() => setStationOpen(null)} />
      )}
      {/* PAKSA DIKEMAS for the ticked Dikonfirmasi orders: one confirm, then ONE batch move with `forced` — each order moved
          or refused with its reason, as every batch move (one-status-change-for-every-plain-move). */}
      <ForceConfirm
        open={forcingMany !== null}
        count={forcingMany?.length ?? 0}
        orders={forcingMany ?? undefined}
        who={identity?.username ?? "—"}
        onClose={() => setForcingMany(null)}
        onConfirm={async () => {
          const list = forcingMany ?? [];
          setForcingMany(null);
          await move(list, "packed", { forced: true });
          setSelected(new Set());
        }}
      />
      {mayWrite && (
        <HandoverScanDialog open={handoverOpen} warehouseId={warehouseId} onClose={() => setHandoverOpen(false)} />
      )}
      {mayWrite && <ReceiveReturnDialog open={receiving} onOpenChange={setReceiving} warehouseId={current.teamId} />}
      {mayWrite && <PileSearchDialog open={pileOpen} onClose={() => setPileOpen(false)} />}
      <FindParcelDialog order={findOrder} onClose={() => setFindOrder(null)} />
      {/* UBAH TAG (#233): the order pages' Tag box in the shared row-tag shell — a dialog as the menu's other edits open, a
          bottom sheet on a phone. Mounted beside the rows, so it names the row's ⋯ for the focus to go back to. */}
      {taggedOrder && tagging && (
        <OrderRowTagsPopup
          key={String(taggedOrder.id)}
          order={taggedOrder}
          rowRef={`#${taggedOrder.id}`}
          phone={mobile}
          open={tagging.open}
          onOpenChange={(open) => setTagging({ id: taggedOrder.id, open })}
          returnFocus={() => document.querySelector<HTMLElement>(`[data-testid="pick-queue-actions-${taggedOrder.id}"]`)}
        />
      )}
      <MoveConfirm ask={asking} onClose={() => setAsking(null)} onConfirm={confirmMove} />
      <StepBackDialog
        open={goingBack !== null}
        count={goingBack?.length ?? 0}
        orders={goingBack ?? undefined}
        onClose={() => setGoingBack(null)}
        onConfirm={(reason) => {
          // The reason travels with the move and is kept on each order's history.
          const list = goingBack ?? [];
          setGoingBack(null);
          void applyMove(list, "toConfirm", reason);
        }}
      />
    </Stack>
  );
}

/** The row's facts in one place — every one of them the order's own now. */
function rowFacts(order: Order, shops: ShopNames) {
  // The marketplace's ship-by time while the parcel is still here; nothing once it has left.
  const deadline = orderDeadline(order);

  return {
    // ShopByIds, one read per page (the-warehouse-row-fills-from-shop-and-user-by-ids).
    shop: shops.get(order.shopId.toString()),
    // The tracking number typed at create (`receipt_code`); "" when nobody recorded one.
    resi: order.receiptCode,
    // Summed by the list query — the lines themselves never travel with a list.
    quantity: Number(order.itemQuantity),
    // When the buyer ordered on the storefront.
    mpCreated: orderPlatformDate(order),
    deadline,
    overdue: deadline !== undefined && deadlineUrgency(hoursFromNow(deadline)) === "overdue",
  };
}

/**
 * ONE ORDER ON A PHONE — a block, not seven clamped columns (CLAUDE.md, a phone gets its own
 * arrangement). The status and the deadline lead, because that is what decides which parcel is next.
 */
function OrderBlock({
  order,
  team,
  shops,
  typist,
  tags,
  selected,
  onToggle,
  onOpen,
  actions,
  status,
}: {
  order: Order;
  team: string;
  /** The page's shops by id, from ShopByIds. */
  shops: ShopNames;
  /** Who typed it in; "" when that was never recorded. */
  typist: string;
  /** The order's tags (the-order-tags-prototype-is-accepted), the system's first — a line of chips under the status. */
  tags: ReturnType<typeof tagsOfOrder>;
  selected: boolean;
  onToggle: () => void;
  onOpen: () => void;
  actions: ReactNode;
  /** The Status badge — a writer's opens the status popup (a-row-status-popup-offers-picked-two-ways). */
  status: ReactNode;
}) {
  const { t } = useTranslation();
  const facts = rowFacts(order, shops);

  return (
    <Box
      borderWidth="1px"
      borderColor={facts.overdue ? "error.emphasized" : "border"}
      bg={facts.overdue ? "error.subtle" : "bg"}
      borderRadius="l2"
      p="3"
      cursor="pointer"
      onClick={onOpen}
      data-testid={`pick-queue-block-${order.id}`}
      data-overdue={facts.overdue ? "true" : undefined}
    >
      <Stack gap="1.5">
        <Flex align="center" gap="2" wrap="wrap">
          <Box onClick={(e) => e.stopPropagation()}>
            <SelectBox id={order.id} checked={selected} onToggle={onToggle} />
          </Box>
          <Text fontSize="sm" fontVariantNumeric="tabular-nums" data-testid={`pick-queue-id-${order.id}`}>
            #{String(order.id)}
          </Text>
          {status}
          {facts.deadline !== undefined && (
            <DeadlineCell unix={facts.deadline} />
          )}
          <Spacer />
          <Flex align="center" gap="1">
            <Text fontSize="xs" color="fg.muted">
              {t("warehouseOrders.col.items")} {facts.quantity}
            </Text>
          </Flex>
          <Box onClick={(e) => e.stopPropagation()}>{actions}</Box>
        </Flex>
        <ReprintLabelBlockLine order={order} />
        {/* The order's tags — a line of chips under the status, wrapping across the block (as a restock's). */}
        {tags.length > 0 && <RestockTagChips tags={tags} max={3} wrap testId={`order-tags-${order.id}`} />}
        <Flex align="center" gap="1.5" minW="0" wrap="wrap">
          {facts.shop && (
            <Box as="span" display="inline-flex" flexShrink={0} title={marketplaceLabel(facts.shop.marketplace)}>
              <BrandLogo marketplace={facts.shop.marketplace} />
            </Box>
          )}
          <Text fontSize="sm" lineClamp={1}>
            {facts.shop?.name ?? "—"}
          </Text>
          {order.orderExternalRefId && <CopyText value={order.orderExternalRefId} fontSize="xs" />}
        </Flex>
        <Flex align="center" gap="1.5" wrap="wrap">
          {order.shipmentChannelId > 0n && <OrderCourierBadge channelId={order.shipmentChannelId} />}
          {facts.resi && <CopyText value={facts.resi} mono fontSize="xs" />}
        </Flex>
        <Flex align="center" gap="1" wrap="wrap">
          <Text fontSize="xs" color="fg.muted">
            {/* Who typed it in — with the "by Root team" badge when Root placed it from outside the team. */}
            <ActorName name={typist || "—"} isOverride={order.isOverride && typist !== ""} size="xs" /> · {team} ·{" "}
            {formatUnixDateTimeShort(order.createdAtUnix)} ({formatUnixRelative(order.createdAtUnix)})
          </Text>
        </Flex>
        {facts.mpCreated !== undefined && (
          <Text fontSize="xs" color="fg.muted">
            {t("warehouseOrders.col.mpDate")} {formatUnixDateTimeShort(facts.mpCreated)} ({formatUnixRelative(facts.mpCreated)})
          </Text>
        )}
      </Stack>
    </Box>
  );
}

function SelectBox({ id, checked, onToggle }: { id: bigint; checked: boolean; onToggle: () => void }) {
  const { t } = useTranslation();

  return (
    <Checkbox.Root
      size="sm"
      checked={checked}
      onCheckedChange={onToggle}
      aria-label={t("warehouseOrders.row.select", { id: String(id) })}
      data-testid={`pick-queue-select-${id}`}
    >
      <Checkbox.HiddenInput />
      <Checkbox.Control />
    </Checkbox.Root>
  );
}

/**
 * WHAT CAN BE DONE TO SEVERAL ORDERS AT ONCE — a card above the list, on screen from the start
 * (the-bulk-actions-are-always-on-screen), in two states (owner, drawn: *"Tidak perlu menampilkan empat tombol disabled.
 * Cukup berikan instruksi."*, the-bulk-bar-instructs-until-a-tick):
 *
 *   nothing ticked                                   3 ticked — 1 Perlu konfirmasi, 2 Dikemas
 *   ╭──────────────────────────────────────────╮     ╭──────────────────────────────────────────────╮
 *   │ ☑ Pilih order untuk aksi massal          │     │ (3 dipilih) dari 9 order    ✕ Batalkan Pilihan│
 *   ├──────────────────────────────────────────┤     ├──────────────────────────────────────────────┤
 *   │ Centang order yang ingin diproses …      │     │ [→ Ubah Status] [Ambil Pesanan 2] [Cetak Resi]│
 *   ╰──────────────────────────────────────────╯     ╰──────────────────────────────────────────────╯
 *
 * No disabled buttons while nothing is ticked — the instruction says what to do. A tick brings the actions THAT TAKE ONE
 * OF THE TICKED ORDERS, each with its number when it does not take them all (owner: *"keluarkan juga action yang relevan
 * dengan statusnya, di button yang tidak bisa mengubah semua line kasih jumlahnya"*,
 * a-bulk-action-counts-the-orders-it-takes): Ubah Status the one solid (a move per line of its menu, each counted the same
 * way), Ambil Pesanan (the Dikemas) and Cetak Resi (all of them — the print page says which label is not valid). Handing
 * over is a line of Ubah Status, *Pindah ke Sudah diserahkan* with the courier's truck — never a second button for the same
 * move (hand-over-is-a-line-of-ubah-status). No ⋯ (owner: *"ellipsisnya tidak perlu"*). On a wide screen each state is ONE
 * line (owner: *"mungkin kalau layar lebar bisa jadi 1 line"*). Both states are the same height, so the list under the
 * card never moves when the first row is ticked. A monitoring team gets the two that only read: Ambil Pesanan and Cetak
 * Resi.
 *
 * ⚠ UBAH STATUS OFFERS SELESAI DIKEMAS ONLY AS PAKSA SELESAI DIKEMAS (the-item-scans-live-on-the-page,
 * a-warehouse-may-force-an-order-to-picked-without-scanning): `moves` comes from the step table, which leaves the plain
 * processed → packed to the scan (the pick page, the station); when a ticked order is Dikemas the menu adds *Paksa Selesai
 * Dikemas* for those — one confirm, the batch moved `forced`.
 */
function BulkBar({
  count,
  total,
  canWrite: mayWrite,
  moves,
  movable,
  pickable,
  onMove,
  onForce,
  onPickList,
  onPrint,
  onClear,
}: {
  count: number;
  /** How many orders the list holds under its filters and tab — the "of n" beside the count. */
  total: number;
  /** Whether this person may move orders — false for a team they only monitor. */
  canWrite: boolean;
  /** Every move a ticked order allows, with how many of them allow it. */
  moves: BulkMove[];
  /** How many ticked orders may be moved anywhere — Ubah Status's own number. */
  movable: number;
  /** How many ticked orders are Dikemas — what Ambil Pesanan and Paksa Selesai Dikemas take. */
  pickable: number;
  onMove: (to: WarehouseStep) => void;
  /** Paksa Selesai Dikemas — the ticked Dikemas orders, moved `forced` after one confirm. */
  onForce: () => void;
  /** Ambil Pesanan — the ticked Dikemas orders' pick page (the-bulk-pick-list-prototype-is-accepted). */
  onPickList: () => void;
  /** Cetak Resi — opens the print page with the ticked orders. */
  onPrint: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const wide = useBreakpointValue({ base: false, xl: true }) ?? false;
  // Closing, the Change Step menu lets go of the focus — a confirm an item opens gives it back to the button (#246).
  const letGo = useClosingMenuLetsGoOfTheFocus();
  const ticked = count > 0;

  // WHAT IS PICKED — the instruction's title, or the count of the list's total.
  const head = ticked ? (
    <Flex align="center" gap="2" flexShrink="0">
      <Badge colorPalette="primary" variant="subtle" data-testid="pick-queue-bulk-count">
        {t("warehouseOrders.bulk.selected", { count })}
      </Badge>
      <Text textStyle="xs" color="fg.muted" whiteSpace="nowrap" data-testid="pick-queue-bulk-of">
        {t("warehouseOrders.bulk.ofTotal", { count: total })}
      </Text>
    </Flex>
  ) : (
    <Flex align="center" gap="2" flexShrink="0">
      <Icon as={SquareCheck} boxSize="4" color="fg.muted" />
      <Text textStyle="sm" fontWeight="bold" data-testid="pick-queue-bulk-title">
        {t("warehouseOrders.bulk.title")}
      </Text>
    </Flex>
  );

  // AT THE END — the way to let the ticks go; nothing while none is ticked (owner: *"0 dipilih tidak perlu"*,
  // the-empty-bulk-bar-counts-nothing).
  const end = ticked ? (
    <Button variant="ghost" colorPalette="error" flexShrink="0" data-testid="pick-queue-bulk-clear" onClick={onClear}>
      <Icon as={X} boxSize="4" />
      {t("warehouseOrders.bulk.clear")}
    </Button>
  ) : null;

  // WHAT TO DO — the instruction, or the actions that take one of the ticked orders.
  const body = ticked ? (
    <Flex align="center" gap="2" wrap="wrap">
      {mayWrite && movable > 0 && (
        <Menu.Root onOpenChange={letGo.onOpenChange}>
          <Menu.Trigger asChild>
            <Button colorPalette="brand" data-testid="pick-queue-bulk-move">
              <Icon as={ArrowRight} boxSize="4" />
              {t("warehouseOrders.bulk.changeStep")}
              <TakesCount n={movable} of={count} solid testId="pick-queue-bulk-move-count" />
            </Button>
          </Menu.Trigger>
          <Portal>
            <Menu.Positioner>
              <Menu.Content ref={letGo.contentRef}>
                {pickable > 0 && (
                  <Menu.Item value="force" data-testid="pick-queue-bulk-force" onClick={onForce}>
                    <Icon as={Zap} boxSize="4" />
                    {t("warehouseOrders.pickStation.force")}
                    <TakesCount n={pickable} of={count} ms="auto" testId="pick-queue-bulk-force-count" />
                  </Menu.Item>
                )}
                {moves.map(({ to, count: takes }) => (
                  <Menu.Item key={to} value={to} data-testid={`pick-queue-bulk-move-${to}`} onClick={() => onMove(to)}>
                    <Icon as={moveIcon(to, to === "toConfirm")} boxSize="4" />
                    {t(to === "toConfirm" ? "warehouseOrders.row.backTo" : "warehouseOrders.row.moveTo", {
                      step: t(stepLabelKey(to)),
                    })}
                    <TakesCount n={takes} of={count} ms="auto" testId={`pick-queue-bulk-move-${to}-count`} />
                  </Menu.Item>
                ))}
              </Menu.Content>
            </Menu.Positioner>
          </Portal>
        </Menu.Root>
      )}

      {/* AMBIL PESANAN — THE TICKED ORDERS' GOODS IN ONE WALK (the-bulk-pick-list-prototype-is-accepted): a read, so a
          monitor has it too; it takes the Dikemas only, so it is here only when one of them is. */}
      {pickable > 0 && (
        <Button variant="outline" data-testid="pick-queue-bulk-pick-list" onClick={onPickList}>
          <Icon as={ClipboardList} boxSize="4" />
          {t("bulkPick.bar")}
          <TakesCount n={pickable} of={count} testId="pick-queue-bulk-pick-list-count" />
        </Button>
      )}

      {/* Cetak Resi — the print page with every ticked order (the-print-page-and-the-courier-count-prototype-is-accepted);
          a label that cannot print is said there, under Tidak valid, so it carries no number here. */}
      <Button variant="outline" data-testid="pick-queue-bulk-print" onClick={onPrint}>
        <Icon as={Printer} boxSize="4" />
        {t("warehouseOrders.bulk.print")}
      </Button>

    </Flex>
  ) : (
    <Text textStyle="xs" color="fg.muted" data-testid="pick-queue-bulk-hint">
      {t("warehouseOrders.bulk.hint")}
    </Text>
  );

  return (
    <Box
      borderWidth="1px"
      borderColor="border"
      borderRadius="l3"
      px="4"
      py="3"
      data-testid="pick-queue-bulk-bar"
      data-ticked={ticked ? "true" : undefined}
    >
      {wide ? (
        // ONE LINE on a wide screen — 36px, whether a button is in it or not.
        <Flex align="center" gap="4" minH="9">
          {head}
          {body}
          <Spacer />
          {end}
        </Flex>
      ) : (
        // TWO ROWS split by a line — each 36px in both states, so the card keeps its height when the first row is ticked.
        <Stack gap="3">
          <Flex align="center" gap="2" minH="9">
            {head}
            <Spacer />
            {end}
          </Flex>
          <Separator />
          <Flex align="center" minH="9">
            {body}
          </Flex>
        </Stack>
      )}
    </Box>
  );
}

/**
 * HOW MANY OF THE TICKED ORDERS AN ACTION TAKES — a small round number after its label, shown only when it does not take
 * them all (a-bulk-action-counts-the-orders-it-takes): *Ambil Pesanan 2* with three ticked. Lighter on the solid button.
 */
function TakesCount({ n, of, solid = false, ms, testId }: { n: number; of: number; solid?: boolean; ms?: string; testId: string }) {
  if (n >= of) return null;

  return (
    <Box
      as="span"
      display="inline-flex"
      alignItems="center"
      justifyContent="center"
      minW="5"
      h="5"
      px="1.5"
      ms={ms}
      borderRadius="full"
      textStyle="xs"
      fontWeight="bold"
      bg={solid ? "whiteAlpha.300" : "bg.emphasized"}
      color={solid ? "inherit" : "fg"}
      data-testid={testId}
    >
      {n}
    </Box>
  );
}
