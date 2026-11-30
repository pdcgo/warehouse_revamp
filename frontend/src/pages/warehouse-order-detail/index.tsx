import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Box,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Icon,
  SimpleGrid,
  Stack,
  StackSeparator,
  Table,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ClipboardList, PackageCheck, PackageSearch, Printer, TriangleAlert, Undo2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import type { OrderAddress, OrderItem } from "../../gen/warehouse/selling/v1/order_pb";
import type { StockPickLocation } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { usePickOrder } from "../../features/picking/queries";
import { WarehouseStatusBadge } from "../../features/picking/WarehouseStatusBadge";
import { useShippingCatalogue } from "../../features/shipping/catalogue";
import { useShopsByIds } from "../../features/shops/queries";
import { useTeamsByIds } from "../../features/teams/queries";
import { useRacks } from "../../features/racks/queries";
import { useActors } from "../../features/users/queries";
import { useTypists } from "../../features/orders/typists";
import { OrderCourierBadge } from "../../features/orders/OrderCourierBadge";
import { ReceiptFile } from "../../features/orders/ReceiptCard";
import { NotesSection, noteWriter } from "../../features/orders/NotesSection";
import { Rail } from "../../features/orders/Rail";
import { statusLogs, timelineFromKey, timelineSlug, timelineTitleKey } from "../../features/orders/timelineLogs";
import { ReprintLabelPickLine } from "../../features/orders/ReprintLabel";
import { orderDeadline } from "../../features/orders/deadline";
import { DeadlineCell } from "../../features/orders/OrderRowCells";
import { useOpenReturnAccept } from "../../features/orders/returnAccept";
import { canForceReturn, useForceReturn } from "../../features/orders/useForceReturn";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import { ReportFoundFromOrderDialog } from "../../features/inventory/ReportFoundFromOrderDialog";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { CompactActions, type CompactAction } from "../../components/chrome/CompactActions";
import { CopyText } from "../../components/chrome/CopyText";
import { Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { InfoFact } from "../../components/chrome/InfoFact";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ActorName } from "../../components/entity/ActorName";
import { TeamItem } from "../../components/entity/TeamItem";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ProductListItem } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { canReportFound } from "../../lib/roles";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { formatUnixDateTime } from "../../lib/datetime";
import { personName } from "../../lib/users";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { printReceiptsPath } from "../print-receipts/path";
import { OrderTitleRow } from "./components/OrderTitleRow";
import {
  WAREHOUSE_ORDER_MAIN_SECTIONS,
  WAREHOUSE_ORDER_SECTION_KEYS,
  type WarehouseOrderSectionKey,
  warehouseOrderSection,
  warehouseOrderSectionDomId,
} from "./sections";

// A ROW LIGHTS UP UNDER THE POINTER, every cell of it (a-table-row-lights-up).
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;

// The steps the parcel is still in the building for — where the pick page and the print page still have work to do.
const IN_THE_BUILDING = new Set([OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED]);

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

/** The frozen address as lines — street, region narrowest first, kode pos — or nothing at all. */
function addressLines(address: OrderAddress | undefined): string[] {
  const region = [address?.desaName, address?.kecamatanName, address?.kabupatenName, address?.provinsiName]
    .filter((part) => part)
    .join(", ");

  return [address?.addressLine ?? "", region, address?.kodePos ?? ""].filter((line) => line !== "");
}

// THE WAREHOUSE'S ORDER PAGE — one order as the building reads it, at `/warehouse-orders/:orderId/detail` (owner, on the
// warehouse's order screens: *"buat halaman detail ordernya"*, the-warehouse-order-has-its-own-page). The pick page
// (`/warehouse-orders/:orderId`) is the crew's WORK page — racks, the item scan, Set Picked; this is the page somebody
// opens to READ the order: what goes in the parcel and from which racks, what was written about it, what has happened
// to it and who did it, and where it is going.
//
// ONE PAGE OF SECTIONS, AS EVERY DETAIL PAGE (the batch page's shape): the nav on the left, the title row sticking once
// it scrolls away, Info last (info-is-the-last-section); on a phone no nav — only the title bar sticks
// (a-phone-detail-page-has-no-section-chips).
//
//   ┌ Barang   ┐  ←  Pesanan #1234 ⧉  [Dikonfirmasi]  [Batas kirim …]          [Buka Daftar Ambil] [Cetak Resi]
//   │ Catatan  │     ┌───────────────────────────────────────────────────────────────────────────┐
//   │ Timeline │     │ [Shopee] Toko Melati · Order ID 2409… ⧉          │ Penjual  [TM] Toko Melati │
//   │ Pengirim.│     └───────────────────────────────────────────────────────────────────────────┘
//   │ Tag      │     ┌ Barang ── produk · jumlah · rak ───────────┐   ┌ Catatan ┐
//   └ Info     ┘     ┌ Timeline ──────────────────────────────────┐   ┌ Tag     ┐
//                    ┌ Pengiriman ── kurir · resi · penerima ─────┐   ┌ Info    ┐
//
// ⚠ NO MONEY. The building ships many sellers' orders; another team's harga beli and margin are none of its business
// (the-two-ends-are-two-screens), so this page carries no price, no total and no settlement.
//
// ⚠ The old warehouse detail at `/orders/:orderId` (tabs: Info, Timeline, Settlement) is left as it was — nothing on the
// warehouse's screens links to it any more, but tests still read it. Retiring it is the owner's call.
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

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  // The order AND the racks its take drew each line from, in one read — the pick page's own (usePickOrder), so opening
  // one page after the other asks nothing again.
  const query = usePickOrder({ warehouseId, orderId });
  const order = query.data?.order ?? null;
  const locations = query.data?.locations ?? [];
  // The courier's name, read beside the order rather than after it (the pick page's reason, #134).
  useShippingCatalogue();

  // THE NAMES AROUND THE ORDER — each a label, each one batched read: the shop (across teams, the list's own read), the
  // selling team, the person who typed it in, the people on the timeline and in the notes, the racks.
  const shops = useShopsByIds({ shopIds: order ? [order.shopId] : [] });
  const shop = order ? shops.data?.get(order.shopId.toString()) : undefined;
  const sellers = useTeamsByIds({ ids: order ? [order.teamId] : [] });
  const seller = order ? sellers.data?.[order.teamId.toString()] : undefined;
  const typistOf = useTypists(order ? [order] : []);
  const actors = useActors(order?.timelineLogs.map((log) => log.actorId) ?? []);
  const racks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const rackNames = useMemo(
    () => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])),
    [racks.data],
  );

  // THE ORDER'S TAGS (backlog #100): the crew sees and tags the same set the selling team does.
  const tagsApi = useOrderTags(order ?? undefined);
  // The return and the lost parcel, from the warehouse's side — as the pick page offers them.
  const forceReturn = useForceReturn({ teamId: warehouseId });
  const openReturnAccept = useOpenReturnAccept();
  const [reportingFound, setReportingFound] = useState(false);

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  // The side column only where there is room for it beside the nav — Chakra's `xl`, as the batch and seller pages.
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(order !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    order !== null,
    stick.bar,
    WAREHOUSE_ORDER_SECTION_KEYS,
    warehouseOrderSectionDomId,
    wide ? WAREHOUSE_ORDER_MAIN_SECTIONS : undefined,
  );
  const navSections = useMemo(
    () =>
      WAREHOUSE_ORDER_SECTION_KEYS.map((key) => ({
        key,
        label: t(warehouseOrderSection(key).titleKey),
        icon: warehouseOrderSection(key).icon,
      })),
    [t],
  );

  const back = () => navigate(backTo);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("orders.orderTitle", { id: String(orderId) })}</Heading>
        <Text color="fg.muted" data-testid="warehouse-order-no-team">
          {t("picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("orders.orderTitle", { id: String(orderId) })}</Heading>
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
          stuck={false}
          title={t("orders.orderTitle", { id: String(orderId) })}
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
  const inTheBuilding = IN_THE_BUILDING.has(order.status);
  const hasLabel = Boolean(order.receipt?.documentId);
  const deadline = orderDeadline(order);
  const acceptable = order.status === OrderStatus.RETURN && writer;
  const forceable = canForceReturn(order.status) && writer;
  const lostHere = order.status === OrderStatus.LOST && order.warehouseId === current.teamId;
  const reportable = lostHere && writer && canReportFound(current.role);
  const units = order.items.reduce((sum, item) => sum + item.quantity, 0);

  // The print page with this one order, opened with the way back here (a-rows-print-label-opens-the-print-page).
  const openPrint = () => navigate(printReceiptsPath([order.id]), { state: fromHere(location) });
  // The pick page — racks for the walk, the item scan, Set Picked — with the way back here.
  const openPick = () => navigate(`/warehouse-orders/${order.id}`, { state: fromHere(location) });

  // ── THE ACTS. Two READS the crew reaches for from an order — its pick list and its label — while the parcel is in the
  // building; a monitor keeps both (monitoring-keeps-what-only-reads), the print page locks its own switch. Then the
  // pick page's three for a parcel that came back or turned up (writers only). On a phone, icons (CompactActions); the
  // bar's copy suffixes its test ids `-sticky`, so a test finds the page's once.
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
        onClick: () => forceReturn.ask({ id: order.id, status: order.status }),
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
      t("orders.orderTitle", { id: order.id.toString() })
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

  const titleRow = (stuck: boolean) => (
    <OrderTitleRow
      stuck={stuck}
      title={title(!stuck)}
      badges={stuck ? undefined : badges}
      subtitle={stuck ? shop?.name : undefined}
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

  // THE HEADING — the title row, then WHOSE parcel it is: the shop it was sold in, with the marketplace's own order id,
  // and the selling team beside it at the same size (a-detail-leads-with-its-subject-card). Under it, the reprint line
  // when the seller changed the label after it was printed.
  const heading = (
    <Stack gap="2" ref={stick.title}>
      {titleRow(false)}
      <Card.Root data-testid="warehouse-order-subject">
        <Card.Body>
          <Flex direction={isMobile ? "column" : "row"} align={isMobile ? "stretch" : "center"} gap="card">
            <Stack gap="1" flex="1" minW="0" data-testid="warehouse-order-shop">
              <Flex align="center" gap="2" minW="0" wrap="wrap">
                {shop && <MarketplaceBadge marketplace={shop.marketplace} />}
                <Text fontSize="lg" fontWeight="bold" truncate minW="0">
                  {shop?.name || t("warehouseOrderDetail.shopRef", { id: order.shopId.toString() })}
                </Text>
              </Flex>
              <Flex align="center" gap="1.5" fontSize="sm" color="fg.muted" minW="0">
                <Text>{t("warehouseOrderDetail.orderRef")}</Text>
                {order.orderExternalRefId ? (
                  <CopyText value={order.orderExternalRefId} />
                ) : (
                  <Text color="fg.subtle">—</Text>
                )}
              </Flex>
            </Stack>
            <Box
              data-testid="warehouse-order-seller"
              minW="0"
              flexShrink={0}
              {...(isMobile
                ? { borderTopWidth: "1px", pt: "card" }
                : { borderStartWidth: "1px", ps: "section", minW: "16rem" })}
            >
              <TeamItem
                size={isMobile ? "md" : "lg"}
                caption={t("warehouseOrderDetail.seller")}
                team={{
                  teamId: order.teamId,
                  teamName: seller?.name,
                  teamType: TeamType.SELLING,
                  imageUrl: seller?.imageUrl,
                }}
              />
            </Box>
          </Flex>
        </Card.Body>
      </Card.Root>
      <ReprintLabelPickLine order={order} onPrint={openPrint} />
    </Stack>
  );

  /** A section card, keyed by its entry in `sections.ts` — its id, icon and title come from there. */
  const section = (key: WarehouseOrderSectionKey, children: ReactNode, testId: string, description?: ReactNode) => {
    const entry = warehouseOrderSection(key);

    return (
      <Section
        id={warehouseOrderSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        description={description}
        testId={testId}
      >
        {children}
      </Section>
    );
  };

  // A rack as every screen lists it — its code, bold, its name under it when it has one (a-rack-is-its-code-with-its-
  // name-under); the unplaced pile by its name.
  const rackCell = (loc: StockPickLocation) => {
    const name = loc.rackId === 0n ? "" : (rackNames.get(loc.rackId.toString()) ?? "");

    return (
      <Flex
        key={`${loc.rackId}-${loc.rackCode}`}
        align="flex-start"
        gap="2"
        data-testid={`warehouse-order-rack-${loc.productId}-${loc.rackId}`}
      >
        <Stack gap="0" minW="0">
          <Text fontWeight="bold" fontSize="sm">
            {loc.rackId === 0n ? t("picking.table.unplaced") : loc.rackCode}
          </Text>
          {name && (
            <Text fontSize="xs" color="fg.muted" truncate>
              {name}
            </Text>
          )}
        </Stack>
        <Text fontSize="sm" color="fg.muted" flexShrink={0}>
          ×{loc.quantity.toString()}
        </Text>
      </Flex>
    );
  };

  // The racks one line was taken from, in the order the take drained them (#149) — every one, each with its own
  // quantity, never one chosen on the reader's behalf (#135/#151). None recorded is said in words: an order placed before
  // stock was integrated took nothing, and a blank would read as "we forgot".
  const racksOf = (item: OrderItem) => {
    const shelves = locations.filter((loc) => loc.productId === item.productId);

    if (shelves.length === 0) {
      return (
        <Flex align="center" gap="1" color="fg.muted" data-testid={`warehouse-order-norack-${item.productId}`}>
          <Icon as={TriangleAlert} boxSize="4" />
          <Text fontSize="sm">{t("picking.table.noRecordedShelf")}</Text>
        </Flex>
      );
    }

    return <Stack gap="1.5">{shelves.map(rackCell)}</Stack>;
  };

  const lineProduct = (item: OrderItem) => ({ id: item.productId, name: item.name, productCode: item.productCode });

  // BARANG — what goes in the parcel, and the racks each line came off. No price: see the page's head.
  const items = section(
    "items",
    order.items.length === 0 ? (
      <SectionEmpty>{t("orderDetail.items.empty")}</SectionEmpty>
    ) : isMobile ? (
      // A PHONE READS EACH LINE AS A BLOCK (a-phone-reads-each-line-as-a-block) — the product at full width, then its
      // quantity and its racks.
      <Stack gap="0" separator={<StackSeparator />} data-testid="warehouse-order-items">
        {order.items.map((item) => (
          <Stack key={item.id.toString()} gap="2" py="3" data-testid={`warehouse-order-item-${item.productId}`}>
            <ProductListItem productCodeCopyable product={lineProduct(item)} />
            <Flex gap="card" align="flex-start">
              <Text fontSize="sm" color="fg.muted" flexShrink={0}>
                {t("orders.qty")} <Text as="span" fontWeight="bold" color="fg">{item.quantity}</Text>
              </Text>
              <Box minW="0">{racksOf(item)}</Box>
            </Flex>
          </Stack>
        ))}
      </Stack>
    ) : (
      <Box overflowX="auto" maxW="full">
        <Table.Root size="sm" data-testid="warehouse-order-items">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("orders.product")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("orders.qty")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("picking.table.shelf")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {order.items.map((item) => (
              <Table.Row key={item.id.toString()} css={LIGHTS_UP} data-testid={`warehouse-order-item-${item.productId}`}>
                <Table.Cell>
                  <ProductListItem productCodeCopyable product={lineProduct(item)} />
                </Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold">
                  {item.quantity}
                </Table.Cell>
                <Table.Cell>{racksOf(item)}</Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    ),
    "warehouse-order-items-panel",
    t("warehouseOrderDetail.itemsLine", { count: units }),
  );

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
          const fromKey = timelineFromKey(log.from);
          const when = [formatUnixDateTime(log.createdAtUnix), fromKey ? t(fromKey) : ""].filter(Boolean).join(" · ");

          return {
            key: log.id.toString(),
            testId: `order-timeline-${timelineSlug(log)}`,
            title: t(timelineTitleKey(log, steps.indexOf(log))),
            meta: who ? (
              <>
                {when}
                {when ? " · " : ""}
                <ActorName name={who} isOverride={log.isOverride} size="xs" />
                {log.note ? ` · ${log.note}` : ""}
              </>
            ) : (
              [when, log.note].filter(Boolean).join(" · ")
            ),
          };
        })}
      />
    ),
    "warehouse-order-timeline-panel",
  );

  // PENGIRIMAN — what the crew writes on the parcel and hands over: the courier, the tracking number, the label file;
  // then who it goes to. Label over value, a line between (a-detail-info-is-label-over-value).
  const address = addressLines(order.address);
  const shipping = section(
    "shipping",
    <SimpleGrid columns={{ base: 1, md: 2 }} gap="card" data-testid="warehouse-order-shipping">
      <InfoFact label={t("warehouseOrderDetail.courier")}>
        {order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : undefined}
      </InfoFact>
      <InfoFact label={t("orders.receiptCode")}>
        {order.receiptCode ? <CopyText value={order.receiptCode} /> : undefined}
      </InfoFact>
      <InfoFact label={t("warehouseOrderDetail.labelFile")}>
        {hasLabel ? <ReceiptFile order={order} teamId={current.teamId} /> : undefined}
      </InfoFact>
      <InfoFact label={t("orderDetail.shipping.deadline")}>
        {deadline !== undefined ? formatUnixDateTime(deadline) : undefined}
      </InfoFact>
      <InfoFact label={t("orderDetail.recipient.title")}>{order.customerName || undefined}</InfoFact>
      <InfoFact label={t("orders.phone")}>
        {order.customerPhone ? <CopyText value={order.customerPhone} /> : undefined}
      </InfoFact>
      <Box gridColumn={{ md: "span 2" }}>
        <InfoFact label={t("orders.address")}>
          {address.length > 0 ? (
            <Stack gap="0" fontWeight="normal" data-testid="warehouse-order-address">
              {address.map((line) => (
                <Text key={line} fontSize="sm">
                  {line}
                </Text>
              ))}
            </Stack>
          ) : undefined}
        </InfoFact>
      </Box>
    </SimpleGrid>,
    "warehouse-order-shipping-panel",
  );

  // TAG (backlog #100) — the order's own tags, an add box over the orders' one list.
  const tags = section(
    "tags",
    <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} />,
    "warehouse-order-tags-panel",
  );

  // INFO — the order's own record, the lowest priority: who typed it in and when, and when the buyer ordered.
  const typist = typistOf(order.createdByUserId);
  const info = section(
    "info",
    <Stack gap="3" separator={<StackSeparator />} data-testid="warehouse-order-info">
      <InfoFact label={t("warehouseOrders.col.createdBy")}>{typist || undefined}</InfoFact>
      <InfoFact label={t("orderDetail.info.createdAt")}>{formatUnixDateTime(order.createdAtUnix)}</InfoFact>
      <InfoFact label={t("orderDetail.info.platformCreatedAt")}>
        {order.platformCreatedAtUnix > 0n ? formatUnixDateTime(order.platformCreatedAtUnix) : undefined}
      </InfoFact>
      <InfoFact label={t("orders.buyerUsername")}>{order.buyerUsername || undefined}</InfoFact>
    </Stack>,
    "warehouse-order-info-panel",
  );

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block its own `enter`, one step after the block above.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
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

        {/* THE PARCEL, ITS STORY AND ITS WAY OUT IN THE MAIN COLUMN; the notes, tags and record beside it where there is
            room — in the nav's order in one column otherwise. A JS branch, so no card exists twice. */}
        {wide ? (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "warehouse-order-enter-heading")}
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              <Stack gap="section" minW="0">
                {arrives(1, items, "warehouse-order-enter-items")}
                {arrives(2, timeline, "warehouse-order-enter-timeline")}
                {arrives(3, shipping, "warehouse-order-enter-shipping")}
              </Stack>
              <Stack gap="section" minW="0">
                {arrives(1, notes, "warehouse-order-enter-notes")}
                {arrives(2, tags, "warehouse-order-enter-tags")}
                {arrives(3, info, "warehouse-order-enter-info")}
              </Stack>
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "warehouse-order-enter-heading")}
            {arrives(1, items, "warehouse-order-enter-items")}
            {arrives(2, notes, "warehouse-order-enter-notes")}
            {arrives(3, timeline, "warehouse-order-enter-timeline")}
            {arrives(4, shipping, "warehouse-order-enter-shipping")}
            {arrives(5, tags, "warehouse-order-enter-tags")}
            {arrives(6, info, "warehouse-order-enter-info")}
          </Stack>
        )}
      </Grid>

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
