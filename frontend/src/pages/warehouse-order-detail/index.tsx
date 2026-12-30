import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Collapsible,
  Flex,
  Grid,
  Heading,
  Icon,
  Stack,
  StackSeparator,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ChevronDown, ChevronUp, ClipboardList, PackageCheck, PackageSearch, Printer, Undo2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { usePickOrder } from "../../features/picking/queries";
import { WarehouseStatusBadge } from "../../features/picking/WarehouseStatusBadge";
import { useShippingCatalogue } from "../../features/shipping/catalogue";
import { useRacks } from "../../features/racks/queries";
import { useActors } from "../../features/users/queries";
import { useTypists } from "../../features/orders/typists";
import { OrderTitleRow } from "../../features/orders/OrderTitleRow";
import { useOrderParties } from "./useOrderParties";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { TeamItem } from "../../components/entity/TeamItem";
import { UserItem } from "../../components/entity/UserItem";
import { OrderShippingFacts } from "./components/OrderShippingFacts";
import { PickLines } from "./components/PickLines";
import { ReturnSection } from "./components/ReturnSection";
import { WAREHOUSE_ORDER_PENDING } from "./pending";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { NotesSection, noteWriter } from "../../features/orders/NotesSection";
import { Rail } from "../../features/orders/Rail";
import { statusLogs, timelineFromKey, timelineSlug, timelineTitleKey } from "../../features/orders/timelineLogs";
import { OrderSideBadge } from "../../features/orders/OrderSideBadge";
import { ReprintLabelPickLine } from "../../features/orders/ReprintLabel";
import { orderDeadline } from "../../features/orders/deadline";
import { DeadlineCell } from "../../features/orders/OrderRowCells";
import { acceptsReturnHere, useOpenReturnAccept } from "../../features/orders/returnAccept";
import { canForceReturn, useForceReturn } from "../../features/orders/useForceReturn";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import { ReportFoundFromOrderDialog } from "../../features/inventory/ReportFoundFromOrderDialog";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { CompactActions, type CompactAction } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import { Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ActorName } from "../../components/entity/ActorName";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { useProductsByIds } from "../../features/products/queries";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { canReportFound } from "../../lib/roles";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { formatUnixDateTime } from "../../lib/datetime";
import { personName } from "../../lib/users";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { printReceiptsPath } from "../print-receipts/path";
import { FindParcelDialog } from "../../features/picking/FindParcelDialog";
import { OrderPickDialog } from "../../features/picking/OrderPickDialog";
import {
  WAREHOUSE_ORDER_MAIN_SECTIONS,
  WAREHOUSE_ORDER_SIDE_SECTIONS,
  type WarehouseOrderSectionKey,
  warehouseOrderSection,
  warehouseOrderSectionDomId,
  warehouseOrderSectionKeys,
} from "./sections";

// The steps the parcel is still in the building for — where the pick page and the print page still have work to do.
const IN_THE_BUILDING = new Set([OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED, OrderStatus.PACKED]);

// The steps a return is read in — on its way back, and accepted (the-warehouse-order-page-has-a-retur-section).
const A_RETURN = new Set([OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED]);

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// THE WAREHOUSE'S ORDER PAGE — one order as the building reads it, at `/warehouse-orders/:orderId/detail` (owner, on the
// warehouse's order screens: *"buat halaman detail ordernya"*, the-warehouse-order-has-its-own-page) — what a row of the
// warehouse list opens. The pick page (`/warehouse-orders/pick?ids=…`, the-pick-page-takes-any-number-of-orders) is the
// crew's WORK page — the products to walk to, the item scan, Set Picked; this is the page somebody opens to READ the
// order: what goes in the parcel and from which racks, what was written about it, where it is going, and what has
// happened to it and who did it.
//
// ONE PAGE OF SECTIONS, AS EVERY DETAIL PAGE (the batch page's shape): the nav on the left, the title row sticking once
// it scrolls away, Info — whose order it is, and its record, folded under Dibuat oleh — right under Barang
// (info-carries-the-subject-above-tag, info-folds-under-created-by), Catatan above Tag (notes-sit-above-tags), Pengiriman
// above Timeline (shipping-sits-above-the-timeline); on a phone no nav — only the title bar sticks
// (a-phone-detail-page-has-no-section-chips).
//
//   ┌ Barang     ┐  ←  Pesanan #1234 ⧉  [Pengambilan]  [Batas kirim …]            [Ambil Pesanan] [Cetak Resi]
//   │ Info       │     ┌ Barang ── produk · jumlah · (▦ rak) ───────┐   ┌ Info ── Order ID 2409… ⧉      ┐
//   │ Catatan    │     ┌ Pengiriman ── kurir · resi · penerima ─────┐   │  Tim (TM) · Dibuat oleh (EP)   │
//   │ Tag        │     ┌ Timeline ──────────────────────────────────┐   │  ⌄ Lihat Selengkapnya          │
//   │ Pengiriman │                                                       ┌ Catatan ┐
//   └ Timeline   ┘                                                       ┌ Tag     ┐
//
// ⚠ NO MONEY. The building ships many sellers' orders; another team's harga beli and margin are none of its business
// (the-two-ends-are-two-screens), so this page carries no price, no total and no settlement.
//
// ⚠ The old warehouse detail at `/orders/:orderId` (tabs: Info, Timeline, Settlement) is left as it was — nothing on the
// warehouse's screens links to it any more, but tests still read it. Retiring it is the owner's call.
//
// A RETURN HAS ITS OWN PAGE AND ADDRESS too (a-return-has-its-own-address, pages/return-detail).
export function WarehouseOrderDetailPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { orderId: raw } = useParams();
  const orderId = parseId(raw);
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its tab and filters,
  // or the pick page; by a link, the list.
  const backTo = cameFrom(location) ?? "/warehouse-orders";
  const titleOf = (id: string) => t("orders.orderTitle", { id });

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  // The order AND the racks its take drew each line from, in one read (usePickOrder) — the page draws once both are in.
  const { query, ahead } = usePickOrder({ warehouseId, orderId });
  const order = query.data?.order ?? null;
  const locations = query.data?.locations ?? [];
  // The courier's name, read beside the order rather than after it (the pick page's reason, #134).
  useShippingCatalogue();

  // THE NAMES AROUND THE ORDER — each a label, each one batched read: the shop (across teams, the list's own read), the
  // selling team, the person who typed it in, the people on the timeline and in the notes, the racks. Asked from `ahead`,
  // the order the moment OrderDetail answers: they need only its ids, so they go out beside the shelves, never after
  // them (#325, the-speed-audits-old-findings-are-fixed-smallest-first).
  const { shop, seller } = useOrderParties(ahead);
  const typistOf = useTypists(ahead ? [ahead] : []);
  // The person themself, for their picture — the same read useTypists makes, so it is asked once.
  const typists = useActors(ahead ? [ahead.createdByUserId] : []);
  const actors = useActors(ahead?.timelineLogs.map((log) => log.actorId) ?? []);
  const racks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const rackNames = useMemo(
    () => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])),
    [racks.data],
  );

  // THE PICTURES — the lines carry none, so the page looks every product up in ONE batched ProductByIds
  // (a-product-line-shows-its-picture); a picture opens big on a click (a-small-picture-opens-its-preview).
  const covers = useProductsByIds({ teamId: warehouseId, productIds: ahead?.items.map((item) => item.productId) ?? [] }).data;
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  // Info's fold — shut on arrival (info-folds-under-created-by).
  const [infoOpen, setInfoOpen] = useState(false);

  // THE ORDER'S TAGS (backlog #100): the crew sees and tags the same set the selling team does.
  const tagsApi = useOrderTags(order ?? undefined);
  // The return and the lost parcel, from the warehouse's side — as the pick page offers them.
  const forceReturn = useForceReturn({ teamId: warehouseId });
  const openReturnAccept = useOpenReturnAccept();
  const [reportingFound, setReportingFound] = useState(false);
  // Ambil Pesanan is a dialog over this page; the pick page itself stays.
  const [picking, setPicking] = useState(false);
  // Cari Paket, the list's own dialog: the way in to it on a phone, whose list has no ⋯.
  const [finding, setFinding] = useState(false);

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  // The side column only where there is room for it beside the nav — Chakra's `xl`, as the batch and seller pages.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(order !== null, isMobile);
  // Retur is a section of a return only — so the nav and the scroll spy read THIS order's keys.
  const isReturn = order !== null && A_RETURN.has(order.status);
  const sectionKeys = useMemo(() => warehouseOrderSectionKeys(isReturn), [isReturn]);
  const { active, scrollTo } = useScrollSpy(
    order !== null,
    stick.bar,
    sectionKeys,
    warehouseOrderSectionDomId,
    wide ? WAREHOUSE_ORDER_MAIN_SECTIONS : undefined,
  );
  const navSections = useMemo(
    () =>
      sectionKeys.map((key) => ({
        key,
        label: t(warehouseOrderSection(key).titleKey),
        icon: warehouseOrderSection(key).icon,
      })),
    [t, sectionKeys],
  );

  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found. At /detail a sub-page, so its title's own word leads
  // (*Pesanan #101*). Never the buyer: a tab title lands in the history.
  usePageTitle({
    heading: t("orders.orderTitleLabel"),
    record: isWarehouse && !query.isError && order ? `#${order.id.toString()}` : undefined,
  });

  const back = () => navigate(backTo);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{titleOf(String(orderId))}</Heading>
        <Text color="fg.muted" data-testid="warehouse-order-no-team">
          {t("picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{titleOf(String(orderId))}</Heading>
        <Text color="fg.muted" data-testid="warehouse-order-not-warehouse">
          {t("picking.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  // The page's shape while the order loads (motion-is-small-quick-and-shared).
  if (query.isPending && orderId !== 0n) {
    return <ListSkeleton heading rows={3} testId="warehouse-order-loading" />;
  }

  if (orderId === 0n || query.isError || !order) {
    return (
      <Stack gap="section">
        <OrderTitleRow
          prefix="warehouse-order"
          stuck={false}
          title={titleOf(String(orderId))}
          backLabel={t("picking.detail.back")}
          onBack={back}
        />
        <Text color="error.fg" data-testid="warehouse-order-error">
          {orderId === 0n
            ? t("orders.invalidOrderId")
            : query.isError
              ? rpcError(query.error)
              : t("picking.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const writer = canWrite(current);
  // Sudah diserahkan — its parcel is in the pile, and may have to be found there (as the list's ⋯ offers it, RowActions).
  const inThePile = order.status === OrderStatus.SHIPPING;
  const inTheBuilding = IN_THE_BUILDING.has(order.status);
  const hasLabel = Boolean(order.receipt?.documentId);
  const deadline = orderDeadline(order);
  // Terima Retur only where the accept page would take it — the order's return warehouse, as Retur's row offers Terima
  // (only-the-return-warehouse-accepts-a-return): the warehouse that shipped a return bound elsewhere gets none.
  const acceptable = acceptsReturnHere(order, warehouseId, writer);
  const returnAccepted = order.status === OrderStatus.RETURN_COMPLETED;
  const forceable = canForceReturn(order.status) && writer;
  const lostHere = order.status === OrderStatus.LOST && order.warehouseId === current.teamId;
  const reportable = lostHere && writer && canReportFound(current.role);
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);

  // The print page with this one order, opened with the way back here (a-rows-print-label-opens-the-print-page).
  const openPrint = () => navigate(printReceiptsPath([order.id]), { state: fromHere(location) });
  // The pick over this page — racks for the walk, the item scan, Sudah Diambil or Selesai Dikemas.
  const openPick = () => setPicking(true);

  // ── THE ACTS. Two READS the crew reaches for from an order — its pick list and its label — while the parcel is in the
  // building; a monitor keeps both (monitoring-keeps-what-only-reads), the print page locks its own switch. Handed over,
  // Cari Paket in their place, a read too. Then the three for a parcel that came back or turned up (writers only). On a
  // phone, icons (CompactActions); the bar's copy suffixes its test ids `-sticky`, so a test finds the page's once.
  const actions = (compact: boolean, suffix = "") => {
    const list: (CompactAction | false)[] = [
      inTheBuilding && {
        id: "pick",
        label: t("warehouseOrders.row.open"),
        icon: ClipboardList,
        testId: `warehouse-order-open-pick${suffix}`,
        onClick: openPick,
      },
      inTheBuilding &&
        hasLabel && {
          id: "print",
          label: t("warehouseOrders.row.printLabel"),
          icon: Printer,
          testId: `warehouse-order-print${suffix}`,
          onClick: openPrint,
        },
      inThePile && {
        id: "find",
        label: t("warehouseOrders.row.findParcel"),
        icon: PackageSearch,
        testId: `warehouse-order-find${suffix}`,
        onClick: () => setFinding(true),
      },
      acceptable && {
        id: "acceptReturn",
        label: t("picking.action.acceptReturn"),
        icon: PackageCheck,
        primary: true,
        testId: `warehouse-order-accept-return${suffix}`,
        onClick: () => openReturnAccept(order.id),
      },
      forceable && {
        id: "forceReturn",
        label: t("picking.action.forceReturn"),
        icon: Undo2,
        danger: true,
        disabled: forceReturn.busy,
        testId: `warehouse-order-force-return${suffix}`,
        onClick: () => forceReturn.ask(order),
      },
      reportable && {
        id: "reportFound",
        label: t("picking.action.reportFound"),
        icon: PackageSearch,
        testId: `warehouse-order-report-found${suffix}`,
        onClick: () => setReportingFound(true),
      },
    ];

    if (compact) {
      return <CompactActions menuLabel={t("warehouseOrders.row.actions")} actions={list} />;
    }

    const shown = list.filter((item): item is CompactAction => item !== false);
    if (shown.length === 0) return null;

    return (
      <Flex gap="2" flexShrink={0}>
        {shown.map((item) => (
          <Button
            key={item.id}
            variant={item.primary ? "solid" : "outline"}
            colorPalette={item.primary ? "brand" : item.danger ? "error" : undefined}
            loading={item.id === "forceReturn" ? forceReturn.busy : undefined}
            onClick={item.onClick}
            data-testid={item.testId}
          >
            <Icon as={item.icon} boxSize="4" />
            {item.label}
          </Button>
        ))}
      </Flex>
    );
  };

  // The number is the thing people QUOTE — in a chat, to the seller — so the title copies it.
  const title = (copy: boolean) =>
    copy ? (
      <Flex gap="1.5" align="center" as="span">
        {t("orders.orderTitleLabel")}
        <CopyText value={`#${order.id.toString()}`} fontSize="inherit" />
      </Flex>
    ) : (
      titleOf(order.id.toString())
    );

  // Beside the number: the step in the warehouse's own words (the-warehouse-tabs-are-the-processed-steps), and when the
  // marketplace wants it out by, while it is still in the building.
  const badges = (
    <>
      <WarehouseStatusBadge status={order.status} />
      {deadline !== undefined && (
        <Box data-testid="warehouse-order-deadline">
          <DeadlineCell unix={deadline} />
        </Box>
      )}
    </>
  );

  // THE BAR'S LINE UNDER THE NUMBER — the step, and the deadline while there is one; not the shop (owner: *"di heading
  // sticky, di bawah pesanan ganti status dan deadline jika ada"*, the-sticky-bar-says-the-step-and-the-deadline). Its own
  // ids: the bar is always on the page, only hidden, and the title row carries the same two.
  const stickyLine = (
    <Flex align="center" gap="2" data-testid="warehouse-order-sticky-status">
      <WarehouseStatusBadge status={order.status} testId="warehouse-order-sticky-step" />
      {deadline !== undefined && (
        <Box data-testid="warehouse-order-sticky-deadline">
          <DeadlineCell unix={deadline} />
        </Box>
      )}
    </Flex>
  );

  const titleRow = (stuck: boolean) => (
    <OrderTitleRow
      prefix="warehouse-order"
      stuck={stuck}
      title={title(!stuck)}
      badges={stuck ? undefined : badges}
      subtitle={stuck ? stickyLine : undefined}
      backLabel={t("picking.detail.back")}
      onBack={back}
      actions={
        stuck ? (
          <Box data-testid="warehouse-order-sticky-actions">{actions(true, "-sticky")}</Box>
        ) : (
          actions(isMobile)
        )
      }
    />
  );

  // THE HEADING — the title row, and under it the reprint line when the seller changed the label after it was printed.
  // WHOSE parcel it is — the shop, its Order ID, the seller — is in Info, not a card up here (owner: *"order id dan info
  // di atas taruh saja di info order"*, info-carries-the-subject-above-tag).
  const heading = (
    <Stack gap="2" ref={stick.title}>
      {titleRow(false)}
      <ReprintLabelPickLine order={order} onPrint={openPrint} />
      {/* What the page cannot show yet — only where it applies: an accepted return's count. */}
      {returnAccepted && <NotImplementedSummary list={WAREHOUSE_ORDER_PENDING} />}
    </Stack>
  );

  /** A section card, keyed by its entry in `sections.ts` — its id, icon and title come from there. */
  const section = (
    key: WarehouseOrderSectionKey,
    children: ReactNode,
    testId: string,
    description?: ReactNode,
    marks?: ReactNode,
  ) => {
    const entry = warehouseOrderSection(key);

    return (
      <Section
        id={warehouseOrderSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        description={description}
        marks={marks}
        testId={testId}
      >
        {children}
      </Section>
    );
  };

  // BARANG — what goes in the parcel, and the racks each line came off. No price: see the page's head.
  const items = section(
    "items",
    order.items.length === 0 ? (
      <SectionEmpty>{t("orderDetail.items.empty")}</SectionEmpty>
    ) : (
      <PickLines
        items={order.items}
        locations={locations}
        rackNames={rackNames}
        isMobile={isMobile}
        covers={covers}
        onPreview={setPreview}
        testIds={{
          list: "warehouse-order-items",
          line: (productId) => `warehouse-order-item-${productId}`,
          rack: (productId, rackId) => `warehouse-order-rack-${productId}-${rackId}`,
          noRack: (productId) => `warehouse-order-norack-${productId}`,
        }}
      />
    ),
    "warehouse-order-items-panel",
    t("warehouseOrderDetail.itemsLine", { count: units }),
  );

  // RETUR — what came back, on a return only (the-warehouse-order-page-has-a-retur-section): the five cards Terima Retur
  // and a restock's page show, and the return's dates. Accepted, its figures are not read back yet — marked.
  const returned = isReturn
    ? section(
        "return",
        <ReturnSection order={order} personOf={(id) => personName(actors.data?.get(id.toString()))} />,
        "warehouse-order-return-panel",
        undefined,
        returnAccepted ? <NotImplemented list={WAREHOUSE_ORDER_PENDING} id="returnCount" /> : undefined,
      )
    : null;

  // CATATAN — the order's notes, newest first, and the box to add one: the warehouse writes as itself ("stok kosong di
  // Rak A" is the building telling the seller something). `key` drops a half-typed note when the order changes.
  const notes = section(
    "notes",
    <NotesSection
      key={order.id.toString()}
      teamId={noteWriter(current.teamId, order)}
      orderId={order.id}
      logs={order.timelineLogs}
      actors={actors.data}
    />,
    "warehouse-order-notes-panel",
  );

  // TIMELINE — every status the order went through, newest first, who moved it, from which side, and why when the move
  // needed a reason. The seller's rail and its row names (timelineTitleKey), so the two ends name an event alike. A row
  // with no status is a note, and is in Catatan (a-note-is-a-timeline-row); an actor of 0 is "not recorded".
  const steps = statusLogs(order.timelineLogs);
  const timeline = section(
    "timeline",
    steps.length === 0 ? (
      <SectionEmpty>{t("orderDetail.timeline.empty")}</SectionEmpty>
    ) : (
      <Rail
        testId="warehouse-order-timeline"
        items={[...steps].reverse().map((log) => {
          const who = personName(actors.data?.get(log.actorId.toString()));
          const when = formatUnixDateTime(log.createdAtUnix);
          // WHICH SIDE, AS ITS BADGE (owner: *"di timeline gudang dan penjual juga"*, OrderSideBadge) — after the time, before who.
          const side = timelineFromKey(log.from) ? (
            <>
              {" · "}
              <OrderSideBadge from={log.from} />
            </>
          ) : null;

          return {
            key: log.id.toString(),
            testId: `order-timeline-${timelineSlug(log)}`,
            // PAKSA DIKEMAS (a-warehouse-may-force-an-order-to-picked-without-scanning, 🔄 *Stored as a mark*): the move
            // made without the item scan reads *Dikemas · dipaksa, tanpa scan · oleh <who>* — as on the seller's rail.
            title: log.forced ? (
              <>
                {t(timelineTitleKey(log, steps.indexOf(log)))}
                <span data-testid={`order-timeline-${timelineSlug(log)}-forced`}>
                  {" · "}
                  {who ? t("orders.timeline.forced", { who }) : t("orders.timeline.forcedNoActor")}
                </span>
              </>
            ) : (
              t(timelineTitleKey(log, steps.indexOf(log)))
            ),
            meta: (
              <>
                {when}
                {side}
                {who ? (
                  <>
                    {side ? " " : " · "}
                    <ActorName name={who} isOverride={log.isOverride} size="xs" />
                  </>
                ) : null}
                {log.note ? ` · ${log.note}` : ""}
              </>
            ),
          };
        })}
      />
    ),
    "warehouse-order-timeline-panel",
  );

  // PENGIRIMAN — what the crew writes on the parcel and hands over: the courier, the tracking number, the label file;
  // then who it goes to. Label over value, a line between (a-detail-info-is-label-over-value).
  const shipping = section(
    "shipping",
    <OrderShippingFacts prefix="warehouse-order" order={order} teamId={current.teamId} deadline={deadline} />,
    "warehouse-order-shipping-panel",
  );

  // TAG (backlog #100) — the order's own tags, an add box over the orders' one list.
  const tags = section(
    "tags",
    <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} />,
    "warehouse-order-tags-panel",
  );

  // INFO — WHOSE order it is, right under Barang (owner: *"order id dan info di atas taruh saja di info order, info order di
  // atas tag"*, info-carries-the-subject-above-tag): the marketplace's Order ID (copies), the team, the person who typed it
  // in — always shown; then, FOLDED, the shop it was sold in and the record — when it was written down, when the buyer
  // ordered, the buyer's username (owner: *"shop di bawah created by, lalu info bisa collapse, yang dicollapse yang di
  // bawah created by"*, info-folds-under-created-by). Folded on arrival; the reader opens it.
  const typist = typistOf(order.createdByUserId);
  const info = section(
    "info",
    <Stack gap="3" data-testid="warehouse-order-info">
      <Stack gap="3" separator={<StackSeparator />} data-testid="warehouse-order-info-head">
        <InfoFact label={t("warehouseOrderDetail.orderRef")}>
          {order.orderExternalRefId ? (
            <Box data-testid="warehouse-order-ref">
              <CopyText value={order.orderExternalRefId} />
            </Box>
          ) : undefined}
        </InfoFact>
        {/* THE TEAM, not *Penjual* (owner: *"ganti aja jadi tim"*) — its picture when its manager set one (Pengaturan), and the
            picture opens big (a-small-picture-opens-its-preview); its initials when not, which open nothing. The TEAM AND
            THE PERSON WHO TYPED IT IN each with their picture, SMALL AND ROUND (owner: *"created by juga punya gambar, gambar
            keduanya buat lebih kecil dan circle"*) — the shared TeamItem and UserItem at `xs`, the team's as a circle. */}
        <InfoFact label={t("warehouseOrderDetail.team")}>
          <Box data-testid="warehouse-order-seller">
            <TeamItem
              size="xs"
              shape="full"
              team={{ teamId: order.teamId, teamName: seller?.name, teamType: TeamType.SELLING, imageUrl: seller?.imageUrl }}
              onImageClick={
                seller?.imageUrl ? () => setPreview({ src: seller.imageUrl, title: seller.name }) : undefined
              }
            />
          </Box>
        </InfoFact>
        <InfoFact label={t("warehouseOrders.col.createdBy")}>
          {typist ? (
            <Box data-testid="warehouse-order-typist">
              <UserItem
                size="xs"
                user={typists.data?.get(order.createdByUserId.toString()) ?? { name: typist, username: "", avatarUrl: "" }}
              />
            </Box>
          ) : undefined}
        </InfoFact>
      </Stack>

      <Collapsible.Root open={infoOpen} onOpenChange={(details) => setInfoOpen(details.open)}>
        <Collapsible.Content>
          <Stack
            gap="3"
            separator={<StackSeparator />}
            borderTopWidth="1px"
            pt="3"
            pb="1"
            data-testid="warehouse-order-info-more"
          >
            <InfoFact label={t("orders.shop")}>
              <Flex align="center" gap="2" minW="0" wrap="wrap" data-testid="warehouse-order-shop">
                {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
                <Text truncate minW="0">
                  {shop?.name || t("warehouseOrderDetail.shopRef", { id: order.shopId.toString() })}
                </Text>
              </Flex>
            </InfoFact>
            <InfoFact label={t("orderDetail.info.createdAt")}>{formatUnixDateTime(order.createdAtUnix)}</InfoFact>
            <InfoFact label={t("orderDetail.info.platformCreatedAt")}>
              {order.platformCreatedAtUnix > 0n ? formatUnixDateTime(order.platformCreatedAtUnix) : undefined}
            </InfoFact>
            <InfoFact label={t("orders.buyerUsername")}>{order.buyerUsername || undefined}</InfoFact>
          </Stack>
        </Collapsible.Content>
        <Collapsible.Trigger asChild>
          <Button variant="plain" size="xs" px="0" h="auto" color="fg.muted" data-testid="warehouse-order-info-toggle">
            <Icon as={infoOpen ? ChevronUp : ChevronDown} boxSize="4" />
            {t(infoOpen ? "warehouseOrderDetail.infoLess" : "warehouseOrderDetail.infoMore")}
          </Button>
        </Collapsible.Trigger>
      </Collapsible.Root>
    </Stack>,
    "warehouse-order-info-panel",
  );

  // EACH SECTION BY ITS KEY, laid out in THIS page's order (sections.ts) — the main column's and the side column's where
  // there is room, the nav's otherwise.
  const blocks: Record<WarehouseOrderSectionKey, ReactNode> = {
    items,
    return: returned,
    info,
    notes,
    tags,
    shipping,
    timeline,
  };
  const mainKeys = sectionKeys.filter((key) => WAREHOUSE_ORDER_MAIN_SECTIONS.includes(key));
  const sideKeys = sectionKeys.filter((key) => WAREHOUSE_ORDER_SIDE_SECTIONS.includes(key));

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block its own `enter`, one step after the block above.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box key={testId} minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );

  return (
    // NO GAP OVER THE HEADING (a-detail-heading-starts-at-the-gutter): the strip is 0 tall where it holds nothing.
    <Box data-testid="warehouse-order-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {/* THE STICKY STRIP — the title bar, drawn over the page once the heading has gone behind it. On a phone no section
          chips (a-phone-detail-page-has-no-section-chips): the sections are read by scrolling, the bar alone sticks. */}
      <ProductStickyStrip
        prefix="warehouse-order"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={isMobile}
      >
        {titleRow(true)}
      </ProductStickyStrip>

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so a wide table scrolls in its own box. */}
      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
            <SectionNav
              sections={navSections}
              ariaLabel={t("orderDetail.nav.label")}
              active={active}
              onSelect={scrollTo}
            />
          </Box>
        )}

        {/* THE PARCEL, ITS WAY OUT AND ITS STORY IN THE MAIN COLUMN; whose it is (Info), its tags and notes beside it where
            there is room — in the nav's order in one column otherwise. A JS branch, so no card exists twice. */}
        {wide ? (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "warehouse-order-enter-heading")}
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              <Stack gap="section" minW="0">
                {mainKeys.map((key, i) => arrives(i + 1, blocks[key], `warehouse-order-enter-${key}`))}
              </Stack>
              <Stack gap="section" minW="0">
                {sideKeys.map((key, i) => arrives(i + 1, blocks[key], `warehouse-order-enter-${key}`))}
              </Stack>
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "warehouse-order-enter-heading")}
            {sectionKeys.map((key, i) => arrives(i + 1, blocks[key], `warehouse-order-enter-${key}`))}
          </Stack>
        )}
      </Grid>

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
      {/* The order in the dialog's list is this very page: opening it only closes the dialog. */}
      <OrderPickDialog ids={picking ? [order.id] : null} onClose={() => setPicking(false)} onOpen={() => undefined} />
      <FindParcelDialog
        order={finding ? order : null}
        shops={shop && new Map([[order.shopId.toString(), shop]])}
        onClose={() => setFinding(false)}
      />
      {forceReturn.dialog}
      {lostHere && (
        <ReportFoundFromOrderDialog
          key={order.id.toString()}
          warehouseId={current.teamId}
          orderId={order.id}
          lines={order.items.map((i) => ({
            productId: i.productId,
            productCode: i.productCode,
            name: i.name,
            quantity: i.quantity,
          }))}
          open={reportingFound}
          onOpenChange={setReportingFound}
        />
      )}
    </Box>
  );
}
