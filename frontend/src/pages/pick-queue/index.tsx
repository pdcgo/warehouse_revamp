import { useMemo, useState } from "react";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { Trans, useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Checkbox,
  Flex,
  HStack,
  Heading,
  Icon,
  Kbd,
  Link,
  Stack,
  Table,
  Tabs,
  Text,
} from "@chakra-ui/react";
import {
  Ban,
  ClipboardCheck,
  ClipboardList,
  Clock,
  Download,
  Info,
  List,
  Package,
  PackageCheck,
  PackageSearch,
  Plus,
  Printer,
  ScanBarcode,
  ScanLine,
  ScanSearch,
  SearchX,
  ShoppingBasket,
  Store,
  Tags,
  Truck,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { BulkBar as SharedBulkBar } from "../../components/chrome/BulkBar";

import { rpcError } from "../../api/clients";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderDeadlineWindow, OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { PickAllLine } from "../../components/chrome/PickAllLine";
import { SectionNav } from "../../components/chrome/SectionNav";
import { PileSearchDialog } from "./components/PileSearchDialog";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { type AppliedFilter, FilterBar, FilterField, FilterMore, SettledSearch } from "../../components/chrome/FilterBar";
import { FilterChipSet, FilterChips } from "../../components/chrome/FilterChips";
import { FilterGroup } from "../../components/chrome/FilterPanel";
import { marketplaceLabel } from "../../components/badges/MarketplaceBadge";
import { orderStatusMeta } from "../../components/badges/OrderStatusBadge";
import { BrandLogo } from "../../components/badges/BrandLogo";
import { useShipmentChannelOptions } from "../../features/shipment/queries";
import type { ShipmentChannel } from "../../gen/warehouse/shipment/v1/shipment_pb";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { ChoiceFilter } from "../../components/pickers/ChoiceFilter";
import { MARKETPLACES, MarketplaceSelect } from "../../components/pickers/MarketplaceSelect";
import { ShipmentChannelSelect } from "../../components/pickers/ShipmentChannelSelect";
import { Marketplace } from "../../gen/warehouse/marketplace/v1/marketplace_pb";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ALL_DATES, DateRangePicker, dateRangeLabel, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../../features/orders/SummaryCard";

import { canWrite, useTeam } from "../../features/team/TeamContext";
import { OrderPickDialog } from "../../features/picking/OrderPickDialog";
import { WarehouseStatusBadge } from "../../features/picking/WarehouseStatusBadge";
import { fromHere } from "../../lib/cameFrom";
import { NO_ORDER_FILTERS, useOrders, useOrderStat } from "../../features/orders/queries";
import { OrderExportView, useOrderExport } from "../../features/orders/useOrderExport";
import type { OrderFilters } from "../../features/orders/queries";
import { summariseOrderStat } from "../../features/orders/stat";
import { useTeams } from "../../features/teams/queries";
import { AwbCell, DateAgoCell, DeadlineCell, FoundBuyer, OrderNumber, SellerCell, ShopRefCell } from "../../features/orders/OrderRowCells";
import { useTypists } from "../../features/orders/typists";
import { NO_SHOPS, useShopsByIds } from "../../features/shops/queries";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { ROW_OPENS } from "../../lib/motion";
import { boolCodec, dateRangeCodec, enumCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import type { WarehouseStep } from "../../features/picking/steps";
import type { StepAct } from "../../features/picking/steps";
import { actsOf, isBack, printsLabel, stepOfStatus } from "../../features/picking/steps";
import { WAREHOUSE_TABS } from "./tabs";
import { WAREHOUSE_DATE_TYPES } from "./dateTypes";
import { WAREHOUSE_ORDERS_PENDING } from "./pending";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { useActiveRow } from "./useActiveRow";
import { useShiftRange } from "./useShiftRange";
import { usePageScan } from "./usePageScan";
import { useStepMove } from "../../features/picking/useStepMove";
import { BulkStatusPopup } from "./components/BulkStatusPopup";
import { TakesCount } from "../../features/picking/MoveBox";
import { orderRowActs } from "./components/RowActions";
import { ACTIVE_ROW, OrderPhoneBlock, PlacedCell, StatusCell, rangeRow, rowFacts } from "./components/OrderRow";
import { RowMenu, RowMenuDots } from "../../components/chrome/RowMenu";
import { StepBackDialog } from "../../features/picking/StepBackDialog";
import { MoveConfirm } from "../../features/picking/MoveConfirm";
import type { MoveAsk } from "../../features/picking/MoveConfirm";
import { HandoverScanDialog } from "./components/HandoverScanDialog";
import { PackScanDialog } from "./components/PackScanDialog";
import { ValidateDialog } from "../../features/picking/ValidateDialog";
import { FindParcelDialog } from "../../features/picking/FindParcelDialog";
import { ScanLabelDialog } from "./components/ScanLabelDialog";
// PINDAI UNTUK AMBIL — the pick station — a row's status popup and Paksa Selesai Dikemas (backlog #182,
// the-pick-station-prototype-is-accepted).
import { PickStation } from "./components/PickStation";
import type { StationOpening } from "./components/PickStation";
import { RowStatusPopup, statusOpens } from "./components/RowStatusPopup";
import { ForceConfirm } from "../../features/picking/ForceConfirm";
import { useAuth } from "../../features/auth/AuthContext";
import { printReceiptsPath } from "../print-receipts/path";
// CETAK ULANG LABEL (a-changed-label-asks-the-warehouse-to-reprint): the badge under the status and the *Perlu cetak ulang*
// filter — drawn from the server's `reprint_label` (the-reprint-label-prototype-is-accepted).
import { ReprintLabelFilter } from "../../features/orders/ReprintLabel";
import { RestockTagChips } from "../../features/restock/RestockTagChips";
import { OrderTagFilter } from "../../features/orders/tags/OrderTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfOrder } from "../../features/orders/tags/orderTags";
import { NO_ORDER_TAGS, mayTagOrder, useOrderTagCatalogue } from "../../features/orders/tags/tagQueries";
import { OrderRowTagsPopup } from "../../features/orders/tags/OrderRowTags";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// Every tab is a status now, so any of them is read back from the URL. There is no Retur tab: the returns are handled by
// Retur in Inventaris (returns-are-handled-by-retur-not-the-order-list) — an old `?tab=return` reads as the first tab.
const TAB_CODEC = oneOfCodec(WAREHOUSE_TABS.map((item) => item.id));
const MARKETPLACE_CODEC = enumCodec(MARKETPLACES);
const DATE_TYPE_CODEC = oneOfCodec(WAREHOUSE_DATE_TYPES.map((type) => type.id));

/**
 * The Filter panel's ship-by deadline (the-warehouse-list-filters-by-ship-by-deadline) — each pick is the server's window
 * (`OrderListFilter.shipment_deadline`), so the rows, their count and Ekspor narrow alike.
 */
const DEADLINES = ["overdue", "today", "later"] as const;
type DeadlineChoice = (typeof DEADLINES)[number];
type DeadlinePick = "all" | DeadlineChoice;
const DEADLINE_CODEC = oneOfCodec<DeadlinePick>(["all", ...DEADLINES]);
const DEADLINE_WINDOW: Record<DeadlinePick, OrderDeadlineWindow> = {
  all: OrderDeadlineWindow.UNSPECIFIED,
  overdue: OrderDeadlineWindow.OVERDUE,
  today: OrderDeadlineWindow.TODAY,
  later: OrderDeadlineWindow.LATER,
};

/** Each step's icon — its card's and its pill's on a phone. */
const TAB_ICON: Record<string, LucideIcon> = {
  toConfirm: ClipboardCheck,
  confirm: ShoppingBasket,
  picked: Package,
  packed: PackageCheck,
  handover: Truck,
  cancelled: Ban,
  all: List,
};

// THE WAREHOUSE'S ORDER LIST — `/warehouse-orders`, the crew's screen, built up as the restock list is
// (the-warehouse-list-is-laid-out-as-the-restock-list):
//
//   Pesanan Gudang                                                       [Pindai untuk Kemas] [… Diserahkan] [⋯]
//   [Perlu diproses] [Perlu konfirmasi] [Pengambilan] [Pengemasan] [Selesai dikemas]   what a parcel has yet to leave
//   [search …………] [team] [date] [Filter] [Reset]
//   Perlu konfirmasi · Pengambilan · Pengemasan · Selesai dikemas · Sudah diserahkan · Dibatalkan · Semua
//   ┌ the bulk card ─────────────────────────────────────────────────────────────┐   not on the two tabs to look at
//   ☐ #id │ team, its code │ shop, order id │ resi │ pcs │ status │ tags │ created, by │ MP date, deadline │ ⋯
//
// No money anywhere: a building that ships for many sellers has no business reading their prices.
//
//   · a click on a row ticks it; its #id and its ⋯ open the order, its Status and Tag cells their own popups; on a phone a
//     tap picks the card and holding it opens the order;
//   · a Pengambilan order moves forward in the pick alone, after every line is scanned exact — no row menu or Ubah Status
//     offers it plain (the-item-scans-live-on-the-page); the pick opens as a dialog over the list. Picked, its label is
//     scanned once more when it is packed (picked-stands-between-confirmed-and-packed);
//   · a label is looked up on the server, every match shown, cancelled ones skipped — Scan Label, the two scans alike
//     (two-orders-on-one-label-are-shown-not-chosen);
//   · no returns here: they are Retur's in Inventaris (returns-are-handled-by-retur-not-the-order-list) — an order in
//     return is still found under Semua;
//   · a monitoring team reads it all and writes nothing (canWrite).
/** What the Filter panel holds (the-warehouse-filters-fold-behind-one-button) — its draft, applied on Terapkan. */
interface FoldedFilters {
  deadline: DeadlinePick;
  marketplace: Marketplace;
  courier: bigint;
  tagIds: bigint[];
  reprint: boolean;
}

const NO_FOLDED: FoldedFilters = { deadline: "all", marketplace: Marketplace.UNSPECIFIED, courier: 0n, tagIds: [], reprint: false };
const NO_COURIERS: ShipmentChannel[] = [];

export function PickQueuePage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t, i18n } = useTranslation();
  const mobile = useIsMobile();

  // The orders being picked in the dialog — null while it is closed.
  const [picking, setPicking] = useState<bigint[] | null>(null);
  // VALIDASI — the one order whose products are being scanned; `open` false keeps it a beat for its closing motion.
  const [validating, setValidating] = useState<{ order: Order; open: boolean } | null>(null);
  const openValidate = (order: Order) => setValidating({ order, open: true });
  // THE STEP TAB AND THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from an
  // order, opens the same narrowed list. The selection, the page and the dialogs do not.
  const [tab, setTab] = useUrlState("step", "toConfirm", TAB_CODEC);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useUrlState("q", "", textCodec);
  // Which date the window reads — created, or the day a status was entered — then the window.
  const [dateType, setDateType] = useUrlState("date", "created", DATE_TYPE_CODEC);
  const [range, setRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [deadline, setDeadline] = useUrlState<DeadlinePick>("deadline", "all", DEADLINE_CODEC);
  // The crew's three filters — seller team, marketplace, courier (the-filter-gains-seller-marketplace-and-courier).
  // The shipment-state switch is gone: the status tabs are it.
  const [sellerId, setSellerId] = useUrlState("team", 0n, idCodec);
  const [marketplace, setMarketplace] = useUrlState("marketplace", Marketplace.UNSPECIFIED, MARKETPLACE_CODEC);
  // The courier is its shipment channel id (shipment-channel-is-an-id-into-shipment-service).
  const [courier, setCourier] = useUrlState("courier", 0n, idCodec);
  // PERLU CETAK ULANG (the-reprint-label-prototype-is-accepted): only the orders marked Cetak ulang label — on the server,
  // so Ekspor follows it; `?reprint=1` in the address like every filter here.
  const [reprint, setReprint] = useUrlState("reprint", false, boolCodec);
  // ORDER TAGS (backlog #100, the-order-tags-prototype-is-accepted): the warehouse sees and filters the same tags the
  // selling team does — the order's own — several at once, an order shown when it carries ANY; on the server
  // (`tag_ids`), so Ekspor follows; `?tag=1,2` in the address like every filter here.
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);

  // ── THE WORKBENCH (`a-warehouse-step-moves-by-the-old-systems-table`, `scanning-is-the-crews-hands`) ──
  const [selected, setSelected] = useState<Set<string>>(new Set());
  // THE ACTIVE LINE — the order whose ⋯ was opened last, until a click outside its row (ACTIVE_ROW).
  const [active, setActive] = useActiveRow();
  const [handoverOpen, setHandoverOpen] = useState(false);
  const [packOpen, setPackOpen] = useState(false);
  const [findOrder, setFindOrder] = useState<Order | null>(null);
  // *Ubah Tag* from a row's ⋯ (#233, ubah-tag-is-in-every-tagged-lists-row-menu): the order whose tag popup is open — the
  // page's, beside the rows, as Cari Paket's; `open` false keeps it a beat for its closing motion.
  const [tagging, setTagging] = useState<{ id: bigint; open: boolean } | null>(null);
  // SCAN LABEL (scan-label-opens-the-pick-page).
  const [scanLabelOpen, setScanLabelOpen] = useState(false);
  // CARI DI TUMPUKAN (find-in-the-pile-is-a-list-of-resi) — a list of resi found by scanning the pile; nothing asked.
  const [pileOpen, setPileOpen] = useState(false);
  // Orders on their way back to the queue — the one move that asks for a reason first.
  const [goingBack, setGoingBack] = useState<Order[] | null>(null);
  // A FORWARD MOVE WAITING ON ITS CONFIRM (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
  const [asking, setAsking] = useState<MoveAsk | null>(null);

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;
  // The warehouse's Owner, Admin and Staff move orders; a monitoring team reads only
  // (the-admin-team-monitors-read-only). Printing and exporting are reads, so they stay.
  const mayWrite = canWrite(current);
  // A resi scanned with nothing open over the list opens its order's Validasi.
  usePageScan({ warehouseId, enabled: mayWrite, onFound: openValidate });
  // PINDAI UNTUK AMBIL (the-pick-station-design-is-accepted): a writer's scan that opens the pick station, in Scan Label's
  // place — the phone's pinned icon too (scan-label-stays-an-icon-on-a-phone). A monitoring team keeps Scan Label: it opens
  // an order's pick to read. `stationOpen` has a new token each opening so the station starts fresh.
  const [stationOpen, setStationOpen] = useState<StationOpening | null>(null);
  function openStation() {
    setStationOpen((prev) => ({ token: (prev?.token ?? 0) + 1 }));
  }
  const scanDoor =
    mayWrite && warehouseId !== undefined
      ? {
          label: t("warehouseOrders.pickStation.door"),
          icon: ScanBarcode,
          testId: "warehouse-orders-pick-station",
          onClick: openStation,
        }
      : {
          label: t("warehouseOrders.header.scanLabel"),
          icon: ScanBarcode,
          testId: "warehouse-orders-scan-label",
          onClick: () => setScanLabelOpen(true),
        };
  // PAKSA DIKEMAS FOR THE TICKED ORDERS, OR A ROW'S ONE (its ⋯ — a-warehouse-may-force-an-order-to-picked-without-scanning): the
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
  const seedDraft = () => setDraft({ deadline, marketplace, courier, tagIds, reprint });
  const applyDraft = () =>
    refilter(() => {
      setDeadline(draft.deadline);
      setMarketplace(draft.marketplace);
      setCourier(draft.courier);
      setTagIds(draft.tagIds);
      setReprint(draft.reprint);
    });

  // Settled by the search box itself (SettledSearch, #500): a word is one read, and a key draws the box alone, never
  // this page.
  const settledSearch = search.trim();
  const filters: OrderFilters = useMemo(() => {
    const dateField = WAREHOUSE_DATE_TYPES.find((type) => type.id === dateType)?.field;
    // A date the server cannot read yet narrows nothing, rather than narrowing by another one.
    const { fromUnix, toUnix } = resolveRange(dateField === undefined ? ALL_DATES : range);
    return {
      search: settledSearch,
      shopId: 0n,
      fromUnix,
      toUnix,
      dateField,
      sellerTeamId: sellerId,
      marketplace,
      shipmentChannelId: courier,
      reprintLabel: reprint,
      tagIds,
      shipmentDeadline: DEADLINE_WINDOW[deadline],
    };
  }, [settledSearch, dateType, range, sellerId, marketplace, courier, reprint, tagIds, deadline]);
  const filterCount = [
    search.trim() !== "",
    !isAllDates(range),
    sellerId > 0n,
    deadline !== "all",
    marketplace !== Marketplace.UNSPECIFIED,
    courier > 0n,
    reprint,
    tagIds.length > 0,
  ].filter(Boolean).length;
  const filtered = filterCount > 0;
  // The ones behind the desktop's Filter button (the-warehouse-filters-fold-behind-one-button) — its number, what is
  // APPLIED (the panel's draft is not counted until Terapkan).
  const moreCount = [
    deadline !== "all",
    marketplace !== Marketplace.UNSPECIFIED,
    courier > 0n,
    tagIds.length > 0,
    reprint,
  ].filter(Boolean).length;

  const activeTab = WAREHOUSE_TABS.find((item) => item.id === tab) ?? WAREHOUSE_TABS[0]!;
  const status = activeTab.status ?? OrderStatus.UNSPECIFIED;
  // A TAB TO LOOK AT — handed over, cancelled: nothing is done to several of its orders at once, so it has no bulk card and
  // no tick boxes. Every status that moves also prints.
  const ticks = status === OrderStatus.UNSPECIFIED || printsLabel(status);

  const query = useOrders({ teamId: warehouseId, page, pageSize, status, filters });
  // WHAT IS STILL OWED (a-list-counts-the-statuses-still-open) — the cards follow the Team filter alone, never the search, the
  // dates or the tab: they say what is waiting whatever is being looked at. The tabs carry no count of their own.
  const owedStat = useOrderStat({ teamId: warehouseId, filters: { ...NO_ORDER_FILTERS, sellerTeamId: sellerId } });
  const owed = summariseOrderStat(owedStat.data);
  const toConfirm = owed.count(OrderStatus.PENDING);
  const toPick = owed.count(OrderStatus.PROCESSED);
  const toPack = owed.count(OrderStatus.PICKED);
  const toHandOver = owed.count(OrderStatus.PACKED);
  const figure = (count: number) => (owedStat.data ? count.toString() : "—");
  // A card's figure in its status's own hue, the badge's below — only while something waits there.
  const hueOf = (status: OrderStatus, count: number) => (count > 0 ? orderStatusMeta(status)?.color : undefined);
  const teams = useTeams({ page: 1, pageSize: 200, reference: true });
  const teamOf = (id: bigint) => teams.data?.teams.find((team) => team.id === id);
  const teamName = (id: bigint) => teamOf(id)?.name ?? "";

  // WHAT THE PANEL IS NARROWING, NAMED (active-filters-are-a-line-of-chips-under-the-strip) — only the Filter panel's
  // four, in its order, each a chip with an × that sets it back at once. The search, the date and the team are not here:
  // their own controls already show what they hold. Each tag is a chip of its own.
  const group = (key: string) => t(`warehouseOrders.filter.group.${key}`);
  const pickedCourier = couriers.find((c) => c.id === courier);
  const dateTypeKey = WAREHOUSE_DATE_TYPES.find((type) => type.id === dateType)?.labelKey ?? "restock.table.created";
  const applied: AppliedFilter[] = [
    // On a phone the team and the date are in the sheet too, so the line under the search names them as well.
    ...(mobile && sellerId > 0n
      ? [{ id: "team", group: t("warehouseOrders.col.seller"), label: teamName(sellerId) || `#${sellerId}`, onRemove: () => refilter(() => setSellerId(0n)) }]
      : []),
    ...(mobile && !isAllDates(range)
      ? [{ id: "date", group: t(dateTypeKey), label: dateRangeLabel(range, t, i18n.language), onRemove: () => refilter(() => setRange(ALL_DATES)) }]
      : []),
    ...(deadline !== "all"
      ? [
          {
            id: "deadline",
            group: group("deadline"),
            label: t(`warehouseOrders.filter.deadline.${deadline}`),
            onRemove: () => refilter(() => setDeadline("all")),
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

  const { move } = useStepMove(warehouseId);
  const selectedOrders = orders.filter((order) => selected.has(String(order.id)));

  const exporter = useOrderExport();
  // EXPORT — IN THE HEADER'S ACTIONS (export-is-a-header-action): EVERY row the filters and the tab hold, the ticks never
  // narrowing it (export-takes-every-row-the-filter-holds); never off. It reads, so a monitor has it too. Its test id is the
  // one it had on the bar — the tester's specs reach for it by that name.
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
    });
  const exportWords = t("warehouseOrders.bulk.exportAll");
  const allOnPageSelected = orders.length > 0 && orders.every((order) => selected.has(String(order.id)));
  const someOnPageSelected = selectedOrders.length > 0;

  function toggle(id: bigint) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(String(id))) next.delete(String(id));
      else next.add(String(id));
      return next;
    });
  }

  // A PRESS OF SHIFT ticks the row under the pointer, and every row it is pulled over until a click (useShiftRange).
  const shiftRange = useShiftRange(
    orders.map((order) => String(order.id)),
    selected,
    setSelected,
  );

  function toggleAll() {
    setSelected(allOnPageSelected ? new Set() : new Set(orders.map((order) => String(order.id))));
  }

  // A move from a row or the bulk bar — NOTHING RUNS UNTIL IT IS CONFIRMED
  // (a-move-confirms-first-and-a-bulk-one-lists-its-orders). Going BACK asks for a reason (StepBackDialog); a move forward
  // asks MoveConfirm. `skipped`: the ticked orders it leaves out.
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

  // AN ACT OF UBAH STATUS on the orders it takes — a row's ⋯ and the bulk boxes alike: the pick's dialog, a row's Validasi,
  // the forced move's confirm, or the move's own.
  function runAct(list: Order[], act: StepAct, skipped = 0) {
    if (act === "pick") setPicking(list.map((order) => order.id));
    else if (act === "validate") openValidate(list[0]!);
    else if (act === "force") setForcingMany(list);
    else requestMove(list, act, skipped);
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

  // THE BAR'S CETAK RESI — the ticked orders not handed over yet, and none cancelled.
  function printSelected() {
    openPrintPage(selectedOrders.filter((order) => printsLabel(order.status)));
  }

  // MOVECONFIRM'S YES — the move, one call for the orders still ticked in it. What it left out the confirm said before it ran.
  async function confirmMove(list: Order[]) {
    if (!asking) return;
    await applyMove(list, asking.to);
  }

  // THE ORDER'S OWN PAGE — from a row's #id and its ⋯, a held card on a phone — with the way back to the list as it was.
  const detailPath = (orderId: bigint) => `/warehouse-orders/${orderId}/detail`;

  function openDetail(orderId: bigint) {
    navigate(detailPath(orderId), { state: fromHere(location) });
  }

  // Opens an order's tag popup — only for whoever may tag it: its Tag cell and its ⋯.
  const onTagsOf = (order: Order) =>
    mayTagOrder(current, mayWrite, order) ? () => setTagging({ id: order.id, open: true }) : undefined;

  // A ROW'S ACTIONS — every one in its menu, the ⋯ at the row's end; the dialogs they open (Cari Paket, going back, the tag
  // popup) are the page's, beside the rows. *Ubah Tag* only for whoever may tag the order (#233 — the order pages' gate:
  // this warehouse ships it, every role but a monitor).
  function rowActs(order: Order) {
    return orderRowActs(
      order,
      {
        canMove: mayWrite,
        onAct: (act) => runAct([order], act),
        onDetail: () => openDetail(order.id),
        onFind: () => setFindOrder(order),
        onPrint: () => printOne(order),
        onTags: onTagsOf(order),
      },
      t,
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
      setDateType("created");
      setRange(ALL_DATES);
      setSellerId(0n);
      setDeadline("all");
      setMarketplace(Marketplace.UNSPECIFIED);
      setCourier(0n);
      setReprint(false);
      setTagIds(NO_TAGS);
    });
  }

  // A tab picked — its pill on a phone, its tab on a desktop. The ticks belong to the tab they were made on.
  function pickTab(next: string) {
    setTab(next);
    setSelected(new Set());
    setPage(1);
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

  // THE ACTION CARD — ON SCREEN FROM THE START (the-bulk-actions-are-always-on-screen): an instruction until a row is
  // ticked, the actions after (the-bulk-bar-instructs-until-a-tick). On a phone it is at the foot of the screen, from the
  // first pick on.
  const bulkBar = (
    <BulkBar
      orders={selectedOrders}
      total={totalItems}
      canWrite={mayWrite}
      // An act runs on the ticked orders that have it — its box said how many.
      onAct={(act) => {
        const takes = selectedOrders.filter((order) => actsOf(order.status).includes(act));
        runAct(takes, act, selectedOrders.length - takes.length);
      }}
      onPrint={printSelected}
      onClear={() => setSelected(new Set())}
    />
  );

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack {...(mobile ? { ...FILLS_PHONE, flex: "1" } : {})} gap="section" animationStyle="enter" data-testid="warehouse-orders-page">
      {/* THE PAGE NAMES ITSELF AND NO TEAM — the switcher does.

          THE HEADER'S ACTIONS, ONE LIST FOR BOTH SHELLS (HeaderActions). A phone's header is one row
          (the-phone-header-is-one-row), its actions their icons — past two they fold into ⋯ (a-phone-header-action-is-an-icon);
          the scan that opens a pick is PINNED, always its own icon (scan-label-stays-an-icon-on-a-phone) — Pindai untuk Ambil, a
          monitor's Scan Label. A desktop shows three at most (a-desktop-header-shows-three-actions): past three the two
          IMPORTANT ones — the two scans that move a parcel on by its label alone, Pindai untuk Kemas and Pindai untuk
          Diserahkan (the-two-scans-stay-on-the-desktop-header) — and the rest behind ⋯, Pindai untuk Ambil first: a pick is
          opened from the list's ticks as well.
          Receive a Return is not here: it is Retur's (returns-are-handled-by-retur-not-the-order-list). */}
      <Flex align="flex-start" gap="card" data-testid="warehouse-orders-header">
        <Stack gap="0" flex="1" minW="0">
          <Heading size="md">{t("picking.title")}</Heading>
          {/* On a phone one line — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
          <Text fontSize="sm" color="fg.muted" truncate={mobile}>
            {t(mobile ? "warehouseOrders.subtitleShort" : "warehouseOrders.subtitle")}
          </Text>
        </Stack>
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
              // A monitor has no other scan.
              important: !mayWrite,
              onClick: scanDoor.onClick,
            },
            mayWrite && {
              id: "pack",
              label: t("warehouseOrders.packScan.title"),
              icon: PackageCheck,
              testId: "warehouse-orders-pack-scan",
              important: true,
              onClick: () => setPackOpen(true),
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
            // CARI DI TUMPUKAN (find-in-the-pile-is-a-list-of-resi) — behind ⋯ on a desktop, after Export.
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

      <NotImplementedSummary list={WAREHOUSE_ORDERS_PENDING} />

      {/* WHAT IS STILL OWED (a-list-counts-the-statuses-still-open) — a card per step a parcel has yet to leave, their sum first;
          an order handed over is done here, so it has none. The figure alone takes a tone, and only while something waits. */}
      <Stack gap="1.5">
        <SummaryStrip testId="warehouse-orders-summary">
          <SummaryCard
            emphasis
            large
            small={mobile}
            // Five cards: on a phone the lead stands over two rows, so none is left alone.
            tall={tallWhenOdd(5, mobile)}
            icon={ClipboardList}
            label={t("warehouseOrders.stat.open")}
            value={figure(toConfirm + toPick + toPack + toHandOver)}
            unit={t("warehouseOrders.stat.unit")}
            note={t("warehouseOrders.stat.openNote")}
            testId="warehouse-orders-stat-open"
          />
          <SummaryCard
            large
            small={mobile}
            icon={TAB_ICON.toConfirm}
            valueTone={hueOf(OrderStatus.PENDING, toConfirm)}
            label={t("warehouseOrders.tab.toConfirm")}
            value={figure(toConfirm)}
            unit={t("warehouseOrders.stat.unit")}
            note={t("warehouseOrders.stat.toConfirmNote")}
            testId="warehouse-orders-stat-to-confirm"
          />
          <SummaryCard
            large
            small={mobile}
            icon={TAB_ICON.confirm}
            valueTone={hueOf(OrderStatus.PROCESSED, toPick)}
            label={t("orders.step.confirm")}
            value={figure(toPick)}
            unit={t("warehouseOrders.stat.unit")}
            note={t("warehouseOrders.stat.toPickNote")}
            testId="warehouse-orders-stat-to-pick"
          />
          <SummaryCard
            large
            small={mobile}
            icon={TAB_ICON.picked}
            valueTone={hueOf(OrderStatus.PICKED, toPack)}
            label={t("orders.step.picked")}
            value={figure(toPack)}
            unit={t("warehouseOrders.stat.unit")}
            note={t("warehouseOrders.stat.toPackNote")}
            testId="warehouse-orders-stat-to-pack"
          />
          <SummaryCard
            large
            small={mobile}
            icon={TAB_ICON.packed}
            valueTone={hueOf(OrderStatus.PACKED, toHandOver)}
            label={t("orders.step.packed")}
            value={figure(toHandOver)}
            unit={t("warehouseOrders.stat.unit")}
            note={t("warehouseOrders.stat.toHandOverNote")}
            testId="warehouse-orders-stat-to-hand-over"
          />
        </SummaryStrip>
        <Flex align="center" gap="1.5" color="fg.muted" data-testid="warehouse-orders-summary-caption">
          <Icon as={Info} boxSize="3.5" flexShrink={0} />
          <Text fontSize="xs">{t("warehouseOrders.stat.caption")}</Text>
        </Flex>
      </Stack>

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
        {/* The search takes all the room the strip leaves (the-search-fills-the-strip). */}
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("returnList.searchPlaceholder")}
          testId="warehouse-orders-search"
          fill
        />
        {/* WHOSE ORDER — the selling team, in the strip. A search select: sellers grow with the business. */}
        <FilterField w="15rem" testId="warehouse-orders-team-filter">
          <TeamSelect
            icon={Users}
            optionCode
            teamType={TeamType.SELLING}
            value={sellerId > 0n ? sellerId : undefined}
            placeholder={t("warehouseOrders.filter.team")}
            // Every option is a selling team — the pick reads as its name alone (a-one-type-picker-shows-the-name-alone).
            showType={false}
            onChange={(id) => refilter(() => setSellerId(id))}
          />
        </FilterField>
        <FilterField w="auto">
          {/* WHICH DATE, THEN WHICH WINDOW — one panel (a-date-type-is-picked-inside-the-range-panel). */}
          <DateRangePicker
            value={range}
            onChange={(r) => refilter(() => setRange(r))}
            fields={WAREHOUSE_DATE_TYPES.map((type) => ({ value: type.id, label: t(type.labelKey) }))}
            field={dateType}
            onFieldChange={(type) => refilter(() => setDateType(type))}
            sheetOnPhone
            testId="warehouse-orders-date"
          />
        </FilterField>

        <FilterMore count={moreCount} onOpen={seedDraft} onApply={applyDraft} onReset={() => setDraft(NO_FOLDED)}>
          {mobile ? (
            // A PHONE'S SHEET is unchanged — the pickers, each applied as it changes (a-phone-filters-from-a-sheet).
            <>
              <DeadlineSelect value={deadline} onChange={(pick) => refilter(() => setDeadline(pick))} />
              <FilterField w="15rem" testId="warehouse-orders-marketplace-filter">
                <MarketplaceSelect
                  icon={Store}
                  value={marketplace}
                  placeholder={t("orders.marketplaceAll")}
                  onChange={(m) => refilter(() => setMarketplace(m))}
                />
              </FilterField>
              <FilterField w="15rem" testId="warehouse-orders-courier-filter">
                <ShipmentChannelSelect
                  icon={Truck}
                  value={courier}
                  placeholder={t("warehouseOrders.filter.courier")}
                  onChange={(channelId) => refilter(() => setCourier(channelId))}
                />
              </FilterField>
              <FilterField w="15rem" testId="warehouse-orders-tag-filter">
                <OrderTagFilter icon={Tags} tags={tagCatalogue} value={tagIds} onChange={(ids) => refilter(() => setTagIds(ids))} />
              </FilterField>
              <ReprintLabelFilter checked={reprint} onChange={(on) => refilter(() => setReprint(on))} />
            </>
          ) : (
            // A DESKTOP'S PANEL — every option a chip, one click; the pick is the draft until Terapkan.
            <>
              <DeadlineFilter value={draft.deadline} onChange={(pick) => setDraft((d) => ({ ...d, deadline: pick }))} />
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

      {/* On a phone the steps are pills, as many rows as they need; on a desktop tabs. The cards count. */}
      {mobile ? (
        <SectionNav
          compact
          wrap
          select
          sections={WAREHOUSE_TABS.map((item) => ({
            key: item.id,
            label: t(item.labelKey),
            icon: TAB_ICON[item.id] ?? List,
          }))}
          ariaLabel={t("warehouseOrders.tab.nav")}
          active={tab}
          onSelect={pickTab}
          testIdOf={(id) => `pick-tab-${id}`}
        />
      ) : (
        <Tabs.Root value={tab} onValueChange={(e) => pickTab(e.value)}>
          <Tabs.List flexWrap="nowrap" overflowX="auto" overflowY="hidden">
            {WAREHOUSE_TABS.map((item) => (
              <Tabs.Trigger key={item.id} value={item.id} flexShrink="0" whiteSpace="nowrap" data-testid={`pick-tab-${item.id}`}>
                {t(item.labelKey)}
              </Tabs.Trigger>
            ))}

            {/* One underline, sliding to the picked tab (motion-is-small-quick-and-shared). The rows under it do not
                fade: a tab here narrows the list (a-filter-answers-as-it-changes). */}
            <Tabs.Indicator />
          </Tabs.List>
        </Tabs.Root>
      )}

          <Stack gap="section">
            {error && (
              <Text color="error.fg" data-testid="pick-queue-error">
                {error}
              </Text>
            )}

            {!mobile && ticks && bulkBar}

            {/* The first load shows the rows' shape, never a spinner on an empty page (motion-is-small-quick-and-shared). */}
            {loading ? (
              <ListSkeleton testId="pick-queue-loading" />
            ) : (
              <RefreshOverlay busy={query.isFetching && !query.isPending}>
                {mobile ? (
                  <Stack gap="3" data-testid="pick-queue-blocks">
                    {ticks && orders.length > 0 && (
                      <PickAllLine
                        picked={selectedOrders.length}
                        all={allOnPageSelected}
                        some={someOnPageSelected}
                        onToggleAll={toggleAll}
                        testId="pick-queue-select-all"
                        hintTestId="pick-queue-hold-hint"
                      />
                    )}
                    {orders.map((order) => (
                      <OrderPhoneBlock
                        key={String(order.id)}
                        order={order}
                        team={teamName(order.teamId)}
                        shops={shopNames}
                        typist={typistOf(order.createdByUserId)}
                        term={settledSearch}
                        picked={selected.has(String(order.id))}
                        onPick={ticks ? () => toggle(order.id) : undefined}
                        onOpen={() => openDetail(order.id)}
                      />
                    ))}
                  </Stack>
                ) : (
                  <Box overflowX="auto" w="full" maxW="full" minW="0">
                    <Table.Root
                      size="sm"
                      // While a row is ticked the table's text cannot be selected, so a click or a pulled range only ticks.
                      // `&& *` — over a copyable text's own `user-select` (CopyText).
                      css={someOnPageSelected ? { "&, && *": { userSelect: "none" } } : undefined}
                      data-testid="pick-queue-table"
                    >
                      <Table.Header>
                        <Table.Row>
                          {ticks && (
                            <Table.ColumnHeader w="1">
                              <Checkbox.Root
                                size="sm"
                                checked={allOnPageSelected ? true : someOnPageSelected ? "indeterminate" : false}
                                onCheckedChange={toggleAll}
                                aria-label={t("warehouseOrders.row.selectAll")}
                                data-testid="pick-queue-select-all"
                              >
                                <Checkbox.HiddenInput />
                                <Checkbox.Control />
                              </Checkbox.Root>
                            </Table.ColumnHeader>
                          )}
                          {/* The order's own number, right of its box (the-order-id-is-right-of-the-box); its heading is spoken,
                              not drawn, as every list's. */}
                          <Table.ColumnHeader ps={ticks ? "0" : undefined} w="1" aria-label={t("warehouseOrders.col.id")} />
                          <Table.ColumnHeader>{t("warehouseOrders.col.seller")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("warehouseOrders.col.shop")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("warehouseOrders.col.awb")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("warehouseOrders.col.items")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("picking.table.status")}</Table.ColumnHeader>
                          {/* The order's tags after its status, as on the restock lists (the-order-tags-prototype-is-accepted):
                              the first chip + N on one line in a narrow column (#231). */}
                          <Table.ColumnHeader>{t("orders.tags.column")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("restock.table.created")}</Table.ColumnHeader>
                          <Table.ColumnHeader>{t("warehouseOrders.col.mpDate")}</Table.ColumnHeader>
                          <Table.ColumnHeader textAlign="end">{t("restock.table.actions")}</Table.ColumnHeader>
                        </Table.Row>
                      </Table.Header>
                      <Table.Body {...(ticks ? shiftRange.bodyProps : {})}>
                        {orders.map((order) => {
                          const facts = rowFacts(order, shopNames);
                          const acts = rowActs(order);
                          const tags = tagsOfOrder(order);
                          const onTags = onTagsOf(order);
                          const inRange = shiftRange.placeOf(String(order.id));
                          const changes = statusOpens(order, warehouseId, mayWrite);
                          // A cell that opens something of its own is a step darker than its row under the pointer. `&&&` —
                          // over the row's own lighting (ROW_OPENS), three classes and an element.
                          const cellOpens = {
                            "&&&:is(:hover, [data-hover])": { bg: facts.overdue ? "error.emphasized" : "bg.emphasized" },
                          };

                          return (
                            <RowMenu
                              key={String(order.id)}
                              title={acts.title}
                              items={acts.items}
                              testId={`pick-queue-row-menu-${order.id}`}
                              onOpenChange={(open) => open && setActive(order.id)}
                            >
                            <Table.Row
                              {...(ticks ? ROW_OPENS : {})}
                              // Past its ship-by time the row is pale red, a step darker under the pointer.
                              {...(facts.overdue ? { bg: "error.subtle", ...(ticks ? { _hover: { "& > td": { bg: "error.muted" } } } : {}) } : {})}
                              {...(inRange ? rangeRow(inRange) : active === order.id ? ACTIVE_ROW : {})}
                              data-row-id={String(order.id)}
                              data-overdue={facts.overdue ? "true" : undefined}
                              // A CLICK ON THE ROW TICKS IT. The order's own page opens from its #id and from the ⋯ (Lihat
                              // Detail); the Status and Tag cells open their own popups.
                              onClick={ticks ? () => toggle(order.id) : undefined}
                              data-testid={`pick-queue-row-${order.id}`}
                            >
                              {ticks && (
                                <Table.Cell>
                                  <SelectBox
                                    id={order.id}
                                    checked={selected.has(String(order.id))}
                                    onToggle={() => toggle(order.id)}
                                  />
                                </Table.Cell>
                              )}
                              <Table.Cell ps={ticks ? "0" : undefined} maxW="10rem" data-testid={`pick-queue-id-${order.id}`}>
                                <Link
                                  asChild
                                  color="brand.fg"
                                  fontWeight="medium"
                                  whiteSpace="nowrap"
                                  fontVariantNumeric="tabular-nums"
                                  onClick={(e) => e.stopPropagation()}
                                  data-testid={`pick-queue-open-detail-${order.id}`}
                                >
                                  <RouterLink to={detailPath(order.id)} state={fromHere(location)}>
                                    <OrderNumber id={order.id} term={settledSearch} />
                                  </RouterLink>
                                </Link>
                                <FoundBuyer order={order} term={settledSearch} testId={`pick-queue-found-buyer-${order.id}`} />
                              </Table.Cell>
                              <Table.Cell minW="24" maxW="12rem">
                                <SellerCell testId={`pick-queue-seller-${order.id}`} codeTestId={`pick-queue-seller-code-${order.id}`} name={teamName(order.teamId)} code={teamOf(order.teamId)?.teamCode} />
                              </Table.Cell>
                              <Table.Cell>
                                <ShopRefCell shop={facts.shop} orderRefId={order.orderExternalRefId} highlight={settledSearch} />
                              </Table.Cell>
                              <Table.Cell>
                                <AwbCell channelId={order.shipmentChannelId} code={facts.resi} highlight={settledSearch} />
                              </Table.Cell>
                              <Table.Cell whiteSpace="nowrap" data-testid={`pick-queue-qty-${order.id}`}>
                                {t("restock.inbound.unitsBadge", { units: facts.quantity })}
                              </Table.Cell>
                              {/* THE STATUS CELL OPENS ITS POPUP, wherever it is clicked — RowStatusPopup stretches its badge over it. */}
                              <Table.Cell
                                position="relative"
                                data-testid={`pick-queue-status-cell-${order.id}`}
                                data-opens={changes ? "status" : undefined}
                                css={changes ? cellOpens : undefined}
                              >
                                <StatusCell
                                  order={order}
                                  status={
                                    <RowStatusPopup
                                      order={order}
                                      warehouseId={warehouseId}
                                      mayWrite={mayWrite}
                                      onPick={(one) => setPicking([one.id])}
                                      onValidate={openValidate}
                                      onBack={(one) => requestMove([one], "toConfirm")}
                                    />
                                  }
                                />
                              </Table.Cell>
                              {/* THE TAG CELL OPENS UBAH TAG for whoever may tag: a round + while it holds none, and
                                  the cell alone a step darker under the pointer (a-tag-cell-offers-a-plus-and-opens-its-editor). */}
                              <Table.Cell
                                data-testid={`order-tags-cell-${order.id}`}
                                data-opens={onTags ? "tags" : undefined}
                                css={onTags ? cellOpens : undefined}
                                onClick={
                                  onTags
                                    ? (e) => {
                                        e.stopPropagation();
                                        onTags();
                                      }
                                    : undefined
                                }
                              >
                                {onTags && tags.length === 0 ? (
                                  <Badge
                                    colorPalette="gray"
                                    variant="subtle"
                                    rounded="full"
                                    boxSize="6"
                                    p="0"
                                    justifyContent="center"
                                    role="img"
                                    aria-label={t("orders.tags.editItem")}
                                    data-testid={`order-tags-add-${order.id}`}
                                  >
                                    <Icon as={Plus} boxSize="3.5" />
                                  </Badge>
                                ) : (
                                  <RestockTagChips tags={tags} narrow testId={`order-tags-${order.id}`} />
                                )}
                              </Table.Cell>
                              <Table.Cell>
                                <PlacedCell order={order} typist={typistOf(order.createdByUserId)} />
                              </Table.Cell>
                              <Table.Cell>
                                <DateAgoCell
                                  unix={facts.mpCreated}
                                  testId={`pick-queue-mp-${order.id}`}
                                  under={facts.deadline !== undefined ? <DeadlineCell unix={facts.deadline} /> : undefined}
                                />
                              </Table.Cell>
                              {/* The ⋯ opening every action (a right-click opens nothing of ours); it stops its own click. */}
                              <Table.Cell textAlign="end" whiteSpace="nowrap" onClick={(e) => e.stopPropagation()}>
                                <RowMenuDots label={t("warehouseOrders.row.actions")} testId={`pick-queue-actions-${order.id}`} />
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
                    : status === OrderStatus.UNSPECIFIED
                      ? t("picking.empty")
                      : t("picking.emptyFiltered", { status: t(activeTab.labelKey).toLowerCase() })
                }
                description={
                  filtered
                    ? t("emptyHint.noMatch")
                    : status === OrderStatus.UNSPECIFIED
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
                resetKey={[tab, settledSearch, dateType, JSON.stringify(range), deadline, sellerId, marketplace, courier, pageSize, tagIds.join(",")].join("|")}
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

      <ScanLabelDialog open={scanLabelOpen} warehouseId={warehouseId} onClose={() => setScanLabelOpen(false)} onPick={setPicking} />
      {/* AMBIL PESANAN IS A DIALOG OVER THE LIST — the bar's, a row's, a scanned label's and the station's; the pick page stays. */}
      <OrderPickDialog ids={picking} onClose={() => setPicking(null)} onOpen={openDetail} />
      {mayWrite && warehouseId !== undefined && (
        <PickStation warehouseId={warehouseId} opened={stationOpen} onClose={() => setStationOpen(null)} onPick={setPicking} />
      )}
      {mayWrite && warehouseId !== undefined && (
        <ValidateDialog
          order={validating?.order}
          open={validating?.open ?? false}
          warehouseId={warehouseId}
          onClose={() => setValidating((prev) => prev && { ...prev, open: false })}
        />
      )}
      {/* PAKSA SELESAI DIKEMAS for the ticked orders not picked yet, or a row's one: one confirm, then ONE batch move with `forced` — each order moved
          or refused with its reason, as every batch move (one-status-change-for-every-plain-move). */}
      <ForceConfirm
        open={forcingMany !== null}
        orders={forcingMany ?? undefined}
        who={identity?.username ?? "—"}
        onClose={() => setForcingMany(null)}
        onConfirm={async (list) => {
          setForcingMany(null);
          await move(list, "packed", { forced: true });
          setSelected(new Set());
        }}
      />
      {mayWrite && (
        <HandoverScanDialog open={handoverOpen} warehouseId={warehouseId} onClose={() => setHandoverOpen(false)} />
      )}
      {mayWrite && <PackScanDialog open={packOpen} warehouseId={warehouseId} onClose={() => setPackOpen(false)} />}
      {mayWrite && <PileSearchDialog open={pileOpen} warehouseId={warehouseId} onClose={() => setPileOpen(false)} />}
      <FindParcelDialog order={findOrder} shops={shopNames} onClose={() => setFindOrder(null)} />
      {/* UBAH TAG (#233): the order pages' Tag box in the shared row-tag shell — a dialog as the menu's other edits open, a
          bottom sheet on a phone. Mounted beside the rows, so it names the row's ⋯ for the focus to go back to. */}
      {taggedOrder && tagging && (
        <OrderRowTagsPopup
          key={String(taggedOrder.id)}
          order={taggedOrder}
          rowRef={`#${taggedOrder.id}`}
          status={<WarehouseStatusBadge status={taggedOrder.status} />}
          phone={mobile}
          open={tagging.open}
          onOpenChange={(open) => setTagging({ id: taggedOrder.id, open })}
          returnFocus={() => document.querySelector<HTMLElement>(`[data-testid="pick-queue-actions-${taggedOrder.id}"]`)}
        />
      )}
      <MoveConfirm ask={asking} onClose={() => setAsking(null)} onConfirm={confirmMove} />
      <StepBackDialog
        open={goingBack !== null}
        orders={goingBack ?? undefined}
        onClose={() => setGoingBack(null)}
        onConfirm={(reason, list) => {
          // The reason travels with the move and is kept on each order's history.
          setGoingBack(null);
          void applyMove(list, "toConfirm", reason);
        }}
      />

      {mobile && bulkBar}
    </Stack>
  );
}

/** HOW LONG AN ORDER HAS LEFT — past its ship-by time, due today, or later: chips in the desktop's panel. */
function DeadlineFilter({ value, onChange }: { value: DeadlinePick; onChange: (pick: DeadlinePick) => void }) {
  const { t } = useTranslation();

  return (
    <FilterGroup label={t("warehouseOrders.filter.group.deadline")} testId="warehouse-orders-deadline-filter">
      <FilterChips<DeadlinePick>
        value={value}
        all="all"
        allLabel={t("common.all")}
        options={DEADLINES.map((pick) => ({ value: pick, label: t(`warehouseOrders.filter.deadline.${pick}`) }))}
        ariaLabel={t("warehouseOrders.filter.group.deadline")}
        onChange={onChange}
        testId="warehouse-orders-deadline-chip"
      />
    </FilterGroup>
  );
}

/** The same on a phone — a select like its sheet's other filters. */
function DeadlineSelect({ value, onChange }: { value: DeadlinePick; onChange: (pick: DeadlinePick) => void }) {
  const { t } = useTranslation();

  return (
    <HStack gap="2" w="full" data-testid="warehouse-orders-deadline-filter">
      <Box flex="1" minW="0">
        <ChoiceFilter<DeadlineChoice>
          value={value === "all" ? undefined : value}
          options={DEADLINES.map((pick) => ({ value: pick, label: t(`warehouseOrders.filter.deadline.${pick}`) }))}
          placeholder={t("warehouseOrders.filter.deadline.all")}
          name={t("warehouseOrders.filter.group.deadline")}
          icon={Clock}
          onChange={(pick) => onChange(pick ?? "all")}
          testId="warehouse-orders-deadline"
        />
      </Box>
    </HStack>
  );
}

function SelectBox({ id, checked, onToggle }: { id: bigint; checked: boolean; onToggle: () => void }) {
  const { t } = useTranslation();

  return (
    <Checkbox.Root
      size="sm"
      checked={checked}
      // Its own click ticks it; reaching the row, which ticks too, it would untick it again.
      onClick={(e) => e.stopPropagation()}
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
 * (the-bulk-actions-are-always-on-screen), in two states (the-bulk-bar-instructs-until-a-tick):
 *
 *   nothing ticked
 *   │ ☑ Pilih order untuk aksi massal                                                        │
 *   │   Centang order yang ingin diproses …                                                  │
 *   3 ticked — 1 Perlu konfirmasi, 2 Pengambilan
 *   │ ☑ Pilih order untuk aksi massal                          [→ Ubah Status] [Cetak Resi]  │
 *   │   (3 dipilih) dari 9 order                                                             │
 *
 * No disabled buttons while nothing is ticked — the instruction says what to do. A tick brings Ubah Status, the one solid —
 * its popup of boxes, each with how many of the ticked orders it takes (BulkStatusPopup), the pick among them — and
 * Cetak Resi, those not handed over yet and not cancelled (the print page says which label is not valid). No ⋯. Both states
 * are the same height, so the list under the card never moves when the first row is ticked. A monitoring team gets the one
 * that only reads: Cetak Resi. Ticked orders that neither takes — handed over, cancelled — get a sentence saying so.
 */
function BulkBar({
  orders,
  total,
  canWrite: mayWrite,
  onAct,
  onPrint,
  onClear,
}: {
  /** The ticked orders. */
  orders: Order[];
  /** How many orders the list holds under its filters and tab — the "of n" beside the count. */
  total: number;
  /** Whether this person may move orders — false for a team they only monitor. */
  canWrite: boolean;
  /** An act of Ubah Status, on the ticked orders that have it. */
  onAct: (act: StepAct) => void;
  /** Cetak Resi — opens the print page with the ticked orders. */
  onPrint: () => void;
  onClear: () => void;
}) {
  const { t } = useTranslation();
  const movable = mayWrite && orders.some((order) => actsOf(order.status).length > 0);
  const printable = orders.filter((order) => printsLabel(order.status)).length;

  // The card — its two states, the count — is the shared one (components/chrome/BulkBar); what is
  // the order list's own is its words and the actions that take one of the ticked orders.
  return (
    <SharedBulkBar
      count={orders.length}
      of={t("warehouseOrders.bulk.ofTotal", { count: total })}
      title={t("warehouseOrders.bulk.title")}
      hint={<Trans i18nKey="warehouseOrders.bulk.hint" components={{ kbd: <Kbd size="sm" /> }} />}
      onClear={onClear}
      testId="pick-queue-bulk"
    >
      {movable && (
        <BulkStatusPopup orders={orders} onAct={onAct} />
      )}

      {/* Cetak Resi — the print page with them (the-print-page-and-the-courier-count-prototype-is-accepted); a label that
          cannot print is said there, under Tidak valid. */}
      {printable > 0 && (
        <Button variant="outline" data-testid="pick-queue-bulk-print" onClick={onPrint}>
          <Icon as={Printer} boxSize="4" />
          {t("warehouseOrders.bulk.print")}
          <TakesCount n={printable} of={orders.length} testId="pick-queue-bulk-print-count" />
        </Button>
      )}

      {!movable && printable === 0 && (
        <Text textStyle="sm" color="fg.muted" data-testid="pick-queue-bulk-none">
          {t("warehouseOrders.bulk.none")}
        </Text>
      )}
    </SharedBulkBar>
  );
}
