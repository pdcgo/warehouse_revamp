import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import {
  Box,
  Button,
  Flex,
  Grid,
  Heading,
  Icon,
  Separator,
  SimpleGrid,
  Spacer,
  Stack,
  Table,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { useTeam } from "../../features/team/TeamContext";
import { useOrder } from "../../features/orders/queries";
import { useProductsByIds } from "../../features/products/queries";
import { useActors } from "../../features/users/queries";
import { ActorName } from "../../components/entity/ActorName";
import { useTeams } from "../../features/teams/queries";
import { useShopOptions } from "../../features/shops/queries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import type { PendingList } from "../../features/pending/registry";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import { stageOfStatus } from "../../features/orders/stages";
import { timelineSlug, timelineTitleKey } from "../../features/orders/timelineLogs";
import { OrderSideBadge } from "../../features/orders/OrderSideBadge";
import { statusLogs, timelineFromKey } from "../../features/orders/timelineLogs";
import { SettlementTab } from "./components/SettlementTab";
import { lineTotalBeli, lineUnitBeli, linesGoodsCost, orderFee, orderSpend } from "../../features/orders/margin";
import { orderBuyerPaid, orderSale } from "../../features/orders/orderSale";
import { ReceiptFile } from "../../features/orders/ReceiptCard";
import type { OrderAddress, OrderItem } from "../../gen/warehouse/selling/v1/order_pb";
import { ProductListItem } from "../../components/products/ProductListItem";
import { CustomerLineItem } from "../../components/customers/CustomerLineItem";
import { MarketplaceBadge } from "../../components/badges/MarketplaceBadge";
import { ChangeShopAction } from "../../features/orders/ChangeShopDialog";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { orderDeadline } from "../../features/orders/deadline";
import { DeadlineCell } from "../../features/orders/OrderRowCells";
import { Fact, Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { OrderActionBar } from "./components/OrderActionBar";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SECTION_KEYS, SECTIONS, sectionDomId, sectionIcon } from "./sections";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import type { SectionKey } from "./sections";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { MoneyBreakdown } from "./components/MoneyBreakdown";
import { ORDER_DETAIL_PENDING, type PendingId } from "./pending";
import { useShipmentTracking } from "../../features/shipment/tracking";
import { ShipmentLeg } from "./components/ShipmentLeg";
import { OrderReferences } from "./components/OrderReferences";
import { NotesSection, noteWriter } from "../../features/orders/NotesSection";
import { actingTeamFor } from "../../features/orders/actingTeam";
import { Rail } from "../../features/orders/Rail";

import { StageStepper } from "./components/StageStepper";
import { SummaryTiles } from "./components/SummaryTiles";
import { CopyText } from "../../components/chrome/CopyText";
import { ItemBlocks, lineProductOf } from "./components/ItemBlocks";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { personName } from "../../lib/users";

// THE SELLER'S ORDER DETAIL — the owner's page of sections, approved as a preview and now routed at
// `/orders/:orderId` for every team that is not a warehouse (the picker is `index.tsx`).
//
// Sections down one page: info, notes, items (with the money derived under them), timeline, shipping,
// recipient, settlement. The warehouse's page files its facts under three TABS; the
// difference is argued in `components/Section.tsx`.
//
// ⚠ WHAT IS REAL AND WHAT IS NOT is the pending list (`pending.ts`), and every entry has its ⚠ on
// screen. Two wired features came across from the page this replaced so that applying the preview took
// nothing away: the settlement ledger, and the uploaded receipt document.

function parseOrderId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

/** The frozen address as lines — street, region narrowest first, kode pos — or nothing at all. */
function addressLines(address: OrderAddress | undefined) {
  const region = [address?.desaName, address?.kecamatanName, address?.kabupatenName, address?.provinsiName]
    .filter((part) => part)
    .join(", ");
  const lines = [address?.addressLine ?? "", region, address?.kodePos ?? ""].filter((line) => line !== "");

  if (lines.length === 0) {
    return undefined;
  }

  return (
    <Stack gap="0" data-testid="order-detail-address">
      {lines.map((line) => (
        <Text key={line} fontSize="sm">
          {line}
        </Text>
      ))}
    </Stack>
  );
}

/**
 * The sections that live in the MAIN column when there is a side one — and so the only ones scrolling
 * lights. Info is NOT among them even though it opens the page: it tops the side column at the same
 * height as Items, so it would tie with Items and win for the whole of the items card. Before anything
 * has passed the line the spy falls back to the first section, which is Info anyway.
 */
const MAIN_COLUMN: SectionKey[] = ["items", "timeline", "shipping", "settlement"];

export function SellerOrderDetailPage() {
  const { t } = useTranslation();
  const { orderId } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();

  const id = parseOrderId(orderId);
  const teamId = current?.teamId;

  const query = useOrder({ teamId, orderId: id });
  const order = query.data ?? null;
  const loading = query.isPending && id !== 0n;
  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads or is not found. Never the buyer: a tab title lands in the history.
  usePageTitle({ record: order ? `#${order.id.toString()}` : undefined });
  // THE TEAM ITS ACTIONS ARE SENT AS — this team's own; from the ROOT team, the order's selling team, so Root's and the
  // Administrator's moves, Edit Resi, Ganti toko and notes land on the order as that team's, each an override
  // (root-manages-every-teams-orders-from-the-root-team). The page still READS as the root team, which reads every order.
  const actingTeam = order ? actingTeamFor(current, order) : undefined;

  // The people on the timeline AND in Catatan — a note is a timeline row too (a-note-is-a-timeline-row), so one
  // lookup names both. The ids come from the rows; the order itself records no actor at all.
  const actors = useActors(order?.timelineLogs.map((log) => log.actorId) ?? []);

  // The selling team's name, for the items table's Team column. One batched read.
  const teamOptions = useTeams({ page: 1, pageSize: 200, reference: true });
  const teamName =
    teamOptions.data?.teams.find((team) => team.id === order?.teamId)?.name ?? "";

  // The fulfilling warehouse BY NAME — it is a team, so the same lookup. An id with no name still says
  // something ("Gudang #14"), where a blank would read as an order with no warehouse.
  const warehouseName =
    order && order.warehouseId > 0n
      ? (teamOptions.data?.teams.find((team) => team.id === order.warehouseId)?.name ??
        t("orderDetail.info.warehouseRef", { id: order.warehouseId.toString() }))
      : undefined;

  // ⚠ THE MARKETPLACE IS THE SHOP'S, NOT THE ORDER'S. An order records which shop sold it; which
  // storefront that shop is on lives on the Shop. Same lookup the list uses for its Toko column.
  const shopOptions = useShopOptions({ teamId: order?.teamId ?? 0n });
  const shop = shopOptions.data?.find((item) => item.id === order?.shopId);

  // THE LINES' PICTURES. `OrderItem` carries sku and name but no cover; the cover lives on `Product`, so
  // the page looks every line's product up in ONE batched `ProductByIds` — never one read per line.
  const covers = useProductsByIds({ teamId, productIds: order?.items.map((item) => item.productId) ?? [] });

  // THE ORDER'S TAGS (backlog #100, orders-have-their-own-tag-list): the orders' own list and the writes, for the Tag
  // section — this team may tag the order when it is one of its two sides (OrderTagAdd answers NotFound otherwise).
  const tagsApi = useOrderTags(order ?? undefined);

  // THE PARCEL'S TRACKING (an-orders-tracking-is-read-through-biteship, the-biteship-tracking-design-is-accepted): read
  // ONCE here and handed to the two places that draw it — the chip after Info's resi, the trail in Pengiriman. Asked only
  // when the order has a courier and a resi.
  const tracking = useShipmentTracking(order?.shipmentChannelId, order?.receiptCode);
  // ⚠ THE TRAIL'S MARK, AND THE PAGE'S STRIP, STAY ONLY WHILE THE SERVER READS NO TRACKING (no Biteship key): then the
  // leg reads exactly as before. Read from any courier, the trail is no longer a missing part of the screen.
  const pending: PendingList<PendingId> =
    tracking.kind === "notConfigured" ? ORDER_DETAIL_PENDING : { ...ORDER_DETAIL_PENDING, parts: [] };

  // ── The layout's own state. All of it before the early returns: hooks may not be conditional.
  const mobile = useIsMobile();
  // The side column only where there is room for it beside the nav: Chakra's `xl`.
  // `ssr: false` READS THE SCREEN ON THE FIRST RENDER. By default the hook answers its `base` value first and the real
  // one a frame later, so a wide screen painted the one-column layout — Info the full width, its picture large — and then
  // jumped (owner, on the product page: *"ukuran gambarnya tidak konsisten, besar di awal dan jadi sesuai … tiba-tiba"*).
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;

  // THE STICKY HEADER'S HEIGHT, measured and published as `--detail-header-h`. The sections' scroll
  // margin and the nav's sticky offset both read it, so a jump lands the title just below the header
  // however tall the header has grown — it gains a line when the action buttons wrap, and on a phone
  // it carries the section chips too.
  const header = useRef<HTMLDivElement>(null);
  const [headerHeight, setHeaderHeight] = useState(0);

  const { active, scrollTo } = useScrollSpy(order !== null, header, SECTION_KEYS, sectionDomId, wide ? MAIN_COLUMN : undefined);
  // The nav's items — the short labels, translated (the card keeps its full title).
  const navSections = SECTIONS.map((s) => ({ key: s.key, label: t(s.navKey), icon: s.icon }));

  useEffect(() => {
    const el = header.current;

    if (!el) {
      return;
    }

    const measure = () => setHeaderHeight(el.getBoundingClientRect().height);
    const observer = new ResizeObserver(measure);

    measure();
    observer.observe(el);

    return () => observer.disconnect();
  }, [order !== null, mobile]);

  // The page's shape while the order loads, not a spinner on an empty page (motion-is-small-quick-and-shared).
  if (loading) {
    return <ListSkeleton heading testId="order-detail-loading" />;
  }

  // ⚠ AN ORDER THIS TEAM MAY NOT READ IS "NOT FOUND", and a malformed id never reaches the server —
  // both carried over from the page this replaced. The way back stays: a dead end with no back button
  // is how somebody gets stuck on a URL they mistyped.
  if (!order) {
    return (
      <Stack gap="section">
        <Button
          size="xs"
          variant="ghost"
          alignSelf="flex-start"
          data-testid="order-detail-back"
          onClick={() => navigate("/orders")}
        >
          <Icon as={ArrowLeft} boxSize="4" />
          {t("orders.backToOrders")}
        </Button>
        <Text color="fg.muted" data-testid="order-detail-error">
          {id === 0n ? t("orders.invalidOrderId") : t("orders.orderNotFound")}
        </Text>
      </Stack>
    );
  }

  const stage = stageOfStatus(order.status);
  // The marketplace's ship-by time while the parcel is still in the building; nothing once it has left.
  const deadline = orderDeadline(order);
  // The number printed on the slip, as it was typed at create. "" = not recorded, shown as such.
  const receiptCode = order.receiptCode;

  // ⚠ THE COST SIDE, summed off the lines — see `MoneyBreakdown` for why this is what "total produk"
  // means. Each line at its HARGA BELI — what the goods cost the seller, a borrowed line WITH its owner's markup
  // (the-cross-charge-lives-on-the-line) — so the lines add up to the order's `goods_cost`. A line with no recorded
  // cost contributes nothing, and the panel then refuses rather than showing a total that quietly left a product out.
  const productCost = linesGoodsCost(order.items);
  const anyCostMissing = order.items.some((item) => item.unitCost <= 0n);

  // The warehouse's fee as it was frozen at create — the same figure the list's Beli column adds. `null` on an
  // order placed before fees were frozen, and every total built on it then refuses.
  const fees = orderFee(order);

  // A line's product as `ProductListItem` draws it: the LINE's sku and name — what was ordered, frozen on
  // the order — and the catalogue's picture from the batched lookup above. While that read is in flight,
  // or for a product it does not answer for, there is no picture and the component draws its
  // placeholder: the line reads exactly as it did without the lookup, never blank.
  const lineProduct = (item: OrderItem) => lineProductOf(item, covers.data);

  // ── The sections, built once and placed by the layout below.
  // ── 1. INFO ORDER — the facts the create form asked for, read back ────────────────────────
  const infoSection = (
    <Section title={t("orderDetail.info.title")} id={sectionDomId("info")}
      icon={sectionIcon("info")}
      testId="section-info">
      <Stack gap="card">
        {/* THE REFERENCES FIRST — the resi and the marketplace id, the two numbers somebody opened
            this page to carry elsewhere. In the first card rather than the sticky header (owner:
            *"jangan di sticky"*), so they are read on arrival and scroll away. */}
        <OrderReferences
          channelId={order.shipmentChannelId}
          receiptCode={receiptCode}
          orderRefId={order.orderExternalRefId}
          tracking={tracking}
        />

        <Separator />

        <SimpleGrid columns={{ base: 1, sm: 2, lg: 3 }} gap="card">
          <Fact label={t("orders.team")}>{teamName}</Fact>
          <Fact label={t("orders.marketplace")}>
            {shop ? <MarketplaceBadge marketplace={shop.marketplace} size="sm" /> : undefined}
          </Fact>
          {/* THE SHOP IT IS FILED UNDER — and, in every status, the fix of a wrong one beside it
              (an-orders-shop-is-fixed-and-counted-on-the-day). */}
          <Fact label={t("orders.shop")}>
            {shop ? (
              <Flex gap="2" align="center" wrap="wrap">
                <Text fontSize="sm" data-testid="order-shop-name">
                  {shop.name}
                </Text>
                <ChangeShopAction teamId={actingTeam} order={order} />
              </Flex>
            ) : undefined}
          </Fact>
          <Fact label={t("orderDetail.info.createdAt")}>{formatUnixDateTime(order.createdAtUnix)}</Fact>
          {/* WHEN THE BUYER ORDERED, beside when we wrote it down — two facts, and an order typed in on Monday for a
              Saturday sale carries both (platform-created-at-is-required-at-finalize). */}
          <Fact label={t("orderDetail.info.platformCreatedAt")}>
            {order.platformCreatedAtUnix > 0n ? formatUnixDateTime(order.platformCreatedAtUnix) : undefined}
          </Fact>
          <Fact label={t("orders.warehouse")}>{warehouseName}</Fact>
          {/* THE RECEIPT DOCUMENT — real, uploaded on the order form and opened through a signed URL. Carried over
              from the page this replaced, beside the resi code above: the slip and the number on it. */}
          {order.receipt?.documentId ? (
            <Fact label={t("orders.receipt")} full>
              <ReceiptFile order={order} teamId={teamId} />
            </Fact>
          ) : null}
        </SimpleGrid>
      </Stack>
    </Section>
  );

  // ── CATATAN — the order's note rows, newest first, and the box to add one ─────────────────
  // Second, right after Info: a note is usually an instruction to the people packing, and it is read before the lines
  // it is about. Never edited, never deleted (a-note-is-a-timeline-row). `key` drops a half-typed note when the
  // order changes under it.
  const notesSection = (
    <Section
      title={t("orderDetail.notes.title")}
      id={sectionDomId("notes")}
      icon={sectionIcon("notes")}
      testId="section-notes"
    >
      <NotesSection
        key={order.id.toString()}
        teamId={noteWriter(actingTeam, order)}
        orderId={order.id}
        logs={order.timelineLogs}
        actors={actors.data}
      />
    </Section>
  );

  // ── TAG (backlog #100): the order's own tags, an add box over the orders' one list, × on a custom tag; the admins'
  // system tags locked for a team's user, and Kelola tag for Root / the Administrator (OrderTagsBox).
  const tagsSection = (
    <Section title={t("orders.tags.title")} id={sectionDomId("tags")} icon={sectionIcon("tags")} testId="section-tags">
      <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} />
    </Section>
  );

  // ── 2. ORDER ITEMS, with the money derived under them ─────────────────────────────────────
  const itemsSection = (
    <Section
      title={t("orderDetail.items.title")}
      id={sectionDomId("items")}
      icon={sectionIcon("items")}
      testId="section-items"
    >
      <Stack gap="card">
        {order.items.length === 0 ? (
          <SectionEmpty>{t("orderDetail.items.empty")}</SectionEmpty>
        ) : mobile ? (
          // ⚠ A PHONE GETS ONE BLOCK PER LINE, NOT THE TABLE (owner: *"product itemsnya kepotong-potong
          // karena terlalu sempit"*). Five columns in 360px clamped both product names to a word each, and
          // the qty and line total sat off the edge in the scroll box. Here each name gets the full width
          // and the arithmetic reads as a sentence: harga beli × qty = line total. The warehouse's Info tab draws
          // the same blocks (`ItemBlocks`, backlog #105).
          <ItemBlocks
            items={order.items}
            productOf={lineProduct}
            teamName={teamName}
            testId="order-items-list"
            itemTestId={(item) => `order-item-${item.id}`}
          />
        ) : (
          <Box overflowX="auto" maxW="full">
            {/* ⚠ ITS OWN SCROLL BOX. A table is the one thing allowed to be wider than a phone, and
                only inside its own container — unwrapped, this one pushed the whole page sideways. */}
            <Table.Root size="sm" data-testid="order-items-table">
              <Table.Header>
                <Table.Row>
                  <Table.ColumnHeader>{t("orders.product")}</Table.ColumnHeader>
                  <Table.ColumnHeader>{t("orders.team")}</Table.ColumnHeader>
                  {/* ⚠ HARGA BELI, not the selling price — see `MoneyBreakdown`. */}
                  <Table.ColumnHeader textAlign="end">{t("orderDetail.items.unitCost")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("orders.qty")}</Table.ColumnHeader>
                  <Table.ColumnHeader textAlign="end">{t("orders.lineTotal")}</Table.ColumnHeader>
                </Table.Row>
              </Table.Header>
  
              <Table.Body>
                {order.items.map((item) => (
                  <Table.Row key={item.id.toString()} data-testid={`order-item-${item.id}`}>
                    <Table.Cell>
                      {/* The product "gambar nama sku" — its picture, name and SKU. */}
                      <ProductListItem product={lineProduct(item)} />
                    </Table.Cell>
                    <Table.Cell>{teamName || "—"}</Table.Cell>
                    <Table.Cell textAlign="end" whiteSpace="nowrap">
                      {item.unitCost > 0 ? formatRupiah(lineUnitBeli(item)) : "—"}
                    </Table.Cell>
                    <Table.Cell textAlign="end">{item.quantity}</Table.Cell>
                    <Table.Cell textAlign="end" whiteSpace="nowrap">
                      {item.unitCost > 0
                        ? formatRupiah(lineTotalBeli(item))
                        : "—"}
                    </Table.Cell>
                  </Table.Row>
                ))}
              </Table.Body>
            </Table.Root>
          </Box>
        )}

        {/* ⚠ A LINE WITH NO RECORDED COST MAKES THE WHOLE DERIVATION UNSAFE, so it is said here
            rather than left for the reader to notice that a total looks small. */}
        {anyCostMissing && (
          <Text fontSize="xs" color="warning.fg" data-testid="order-cost-missing">
            {t("orderDetail.items.costMissing")}
          </Text>
        )}

        <MoneyBreakdown
          productCost={anyCostMissing ? 0 : productCost}
          fees={fees}
          sale={orderSale(order)}
          buyerPaid={orderBuyerPaid(order)}
        />
      </Stack>
    </Section>
  );

  // ── 3. TIMELINE — when the status changed, and who changed it ─────────────────────────────
  // ⚠ STATUS ROWS ONLY — a row with no status is a note, and it is in Catatan (a-note-is-a-timeline-row). A status
  // row's own reason (why it went back to pending) stays on its step.
  const steps = statusLogs(order.timelineLogs);
  const timelineSection = (
    <Section
      title={t("orderDetail.timeline.title")}
      id={sectionDomId("timeline")}
      icon={sectionIcon("timeline")}
      testId="section-timeline"
    >
      {steps.length === 0 ? (
        <SectionEmpty>{t("orderDetail.timeline.empty")}</SectionEmpty>
      ) : (
        // THE SAME RAIL AS THE COURIER TRAIL, newest first — a sequence of moments is drawn one way
        // on this page. The row names are the built timeline's own (`timelineTitleKey`), each row says which
        // side wrote it, and an actor of 0 is "not recorded", so it names nobody rather than inventing one.
        <Rail
          testId="timeline-rail"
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
              // made without the item scan reads *Dikemas · dipaksa, tanpa scan · oleh <who>*.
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
              // When · from · who · note — the person drawn by the shared ActorName, so a row Root or the System
              // Administrator wrote from outside the team carries the "by Root team" badge (an-override-shows-a-platform-badge).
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
      )}
    </Section>
  );

  // ── 4. PENGIRIMAN — and it is usually empty, on purpose ───────────────────────────────────
  const shippingSection = (
    <Section
      title={t("orderDetail.shipping.title")}
      id={sectionDomId("shipping")}
      icon={sectionIcon("shipping")}
      testId="section-shipping"
    >
      {/* THE ORDER'S OWN LEG ONLY — courier, resi, deadline, trail. There is no return shipment record, so
          no return leg is drawn (the-return-leg-waits-for-tracking): the return resi is asked again when
          tracking is designed. */}
      <ShipmentLeg
        title={t("orderDetail.shipping.outbound")}
        channelId={order.shipmentChannelId}
        receiptCode={receiptCode}
        extra={{
          label: t("orderDetail.shipping.deadline"),
          value: deadline !== undefined ? formatUnixDateTime(deadline) : undefined,
        }}
        tracking={tracking}
        trailMark={
          tracking.kind === "notConfigured" ? <NotImplemented list={ORDER_DETAIL_PENDING} id="shippingTracking" /> : undefined
        }
        testId="shipment-outbound"
      />
    </Section>
  );

  // ── 5. PENERIMA ───────────────────────────────────────────────────────────────────────────
  const recipientSection = (
    <Section title={t("orderDetail.recipient.title")} id={sectionDomId("recipient")}
      icon={sectionIcon("recipient")}
      testId="section-recipient">
      {/* `OrderAddress` has no name field, so the buyer and the recipient are the same person here —
          the same reading the list's Penerima column had before it came off the row. */}
      <Stack gap="card">
        <CustomerLineItem name={order.customerName} phone="" testId={order.id} />
        {/* The buyer's name on the MARKETPLACE, under the customer and only when there is one
            (the-buyers-username-is-optional). It is who to look for in the storefront's chat, and can
            differ from who the parcel is addressed to; an order without one is ordinary, so no `—` row. */}
        {order.buyerUsername !== "" && (
          <Fact label={t("orders.buyerUsername")}>
            <Text fontSize="sm" data-testid="order-detail-buyer-username">
              {order.buyerUsername}
            </Text>
          </Fact>
        )}
        {/* The number is something you ACT on — paste into WhatsApp, dial — so it is a copy
            button rather than text beside the name. */}
        <Fact label={t("orders.phone")}>
          {order.customerPhone ? <CopyText value={order.customerPhone} /> : undefined}
        </Fact>
        {/* ⚠ THE WHOLE ADDRESS, street and kode pos included, and never clamped — the one-line region
            summary a list uses drops the street, which is the part a parcel cannot go without. */}
        <Fact label={t("orders.address")}>{addressLines(order.address)}</Fact>
      </Stack>
    </Section>
  );

  // ── 6. SETTLEMENT — the real ledger, and the seat the withdrawal section had ───────────────────
  // ⚠ WD IS REPLACED BY SETTLEMENT (owner: *"wd mungkin diganti settlement"*). The invented withdrawal
  // table is gone; money arriving from the marketplace is a PAYOUT row in this ledger, which Settlement
  // Imports posts. Nobody types a withdrawal figure onto an order (no-withdrawal-is-typed-on-an-order),
  // so the title carries no mark.
  //
  // The values passed down are the ones settlement is forbidden to know — it never sees the marketplace
  // reference, and the goods_cost belongs to selling_service.
  const settlementSection = (
    <Section
      title={t("orderDetail.settlement.title")}
      id={sectionDomId("settlement")}
      icon={sectionIcon("settlement")}
      testId="section-settlement"
    >
      <SettlementTab
        bare
        orderId={order.id}
        shopId={order.shopId}
        // From the root team the ledger is read and posted as this team (actingTeamFor, inside the tab).
        orderTeamId={order.teamId}
        orderRef={order.orderExternalRefId || String(order.id)}
        // The SAME total sistem the money section shows, so the ledger's margins and the page's agree.
        totalBeli={orderSpend(productCost, fees ?? 0, !anyCostMissing && fees !== null) ?? undefined}
        // What the buyer paid, for the Harga jual card's *Dibayar pembeli* line — settlement opened the account on the
        // marketplace's subtotal and never stored it (only for an order carrying its breakdown, #498).
        buyerPaid={orderBuyerPaid(order)}
      />
    </Section>
  );

  // Placed by the layout: beside the title on a desktop, under the sticky block on a phone.
  const deadlineLine =
    deadline !== undefined ? (
      <Flex gap="1" align="center" data-testid="order-detail-deadline">
        <DeadlineCell unix={deadline} />
      </Flex>
    ) : null;

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="order-detail-page"
      style={{ ["--detail-header-h" as string]: `${headerHeight}px` }}
    >
      {/* THE HEADER IS THE ORDER ITSELF — its number, where it has got to, when it must be out, and
          what can be done to it — and it STAYS while the sections scroll under it. On a long page the
          actions were otherwise gone after the first card, which is the thing somebody came to do.

          ⚠ ITS BACKGROUND IS OPAQUE, or the sections scroll visibly through it. */}
      <Box
        ref={header}
        position="sticky"
        top="0"
        zIndex={10}
        bg="bg"
        py="3"
        borderBottomWidth="1px"
        borderColor="border"
        data-testid="order-detail-header"
      >
        <Stack gap="3">
          <Flex align="center" gap="card" wrap="wrap">
            <Button
              size="xs"
              variant="ghost"
              data-testid="order-detail-back"
              onClick={() => navigate("/orders")}
            >
              <Icon as={ArrowLeft} boxSize="4" />
              {mobile ? null : t("orders.backToOrders")}
            </Button>
            {/* The number is the thing people QUOTE — in a chat, to a colleague, in a complaint — so the
                title copies it (just the number, without "Pesanan"). */}
            <Heading size="md" data-testid="order-detail-title">
              <Flex gap="1.5" align="center">
                {t("orders.orderTitleLabel")}
                <CopyText value={`#${order.id.toString()}`} fontSize="lg" />
              </Flex>
            </Heading>
            {stage && <OrderStatusBadge status={stage.status} />}
            {/* ⚠ THE DEADLINE IS INVENTED, so its mark rides beside it — in the header, where it is most
                prominent, not only on the shipping card further down. On a phone it is the first line
                UNDER the header instead: see `deadlineLine`. */}
            {!mobile && deadlineLine}
            <Spacer />
            {/* Buttons, not a kebab — see `OrderActionBar`. The same per-status table as the list. On a
                phone, `⋯` alone. */}
            <Flex gap="1" align="center">
              <OrderActionBar
                teamId={actingTeam}
                orderId={order.id}
                stage={stage?.id}
                warehouseId={order.warehouseId}
                orderRef={order.orderExternalRefId}
                compact={mobile}
              />
            </Flex>
          </Flex>

          {/* On a phone the navigation lives IN the sticky block, as chips — there is no left. */}
          {mobile && (
            <SectionNav
              compact
              sections={navSections}
              ariaLabel={t("orderDetail.nav.label")}
              active={active}
              onSelect={scrollTo}
            />
          )}
        </Stack>
      </Box>

      {/* ⚠ ON A PHONE THE STICKY BLOCK IS ONE ROW AND THE CHIPS (owner: *"heading yang sticky top terlalu
          ramai"*). The deadline and the marks that sat beside the buttons come down here: still the
          first thing read, but they scroll away instead of riding over every section. */}
      {mobile && deadlineLine}

      <NotImplementedSummary list={pending} />

      {/* ① WHERE THE ORDER IS, as a picture — under the header, not in it (owner: *"jangan di sticky"*),
          so the sticky block stays one line. */}
      <Flex gap="2" align="flex-start">
        <Box flex="1" minW="0">
          <StageStepper stage={stage} />
        </Box>
      </Flex>

      {/* ② FOUR NUMBERS TO LAND ON — the answer before the working. */}
      <SummaryTiles
        sale={orderSale(order)}
        buyerPaid={orderBuyerPaid(order)}
        productCost={anyCostMissing ? 0 : productCost}
        fees={fees}
        itemCount={order.items.reduce((sum, item) => sum + item.quantity, 0)}
      />

      {/* TWO COLUMNS ON A DESKTOP: the navigation, then the sections.

          ⚠ `minmax(0, 1fr)`, NOT `1fr`. A grid track's minimum is `auto` — the width of its widest
          child — so a wide table would push the whole column past the screen instead of scrolling in
          its own box. ⚠ And `alignItems="start"`, or the nav's cell stretches to the full height of
          the sections and `position: sticky` has nothing to stick within. */}
      <Grid
        templateColumns={mobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"}
        gap="section"
        alignItems="start"
      >
        {!mobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
            <SectionNav sections={navSections} ariaLabel={t("orderDetail.nav.label")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        {/* ③ MAIN + SIDE ON A WIDE SCREEN. The work — the lines and their money, the journey, the parcel,
            the settlement — in the main column; the reference facts — the numbers people copy, the
            notes, the recipient — as compact cards beside it. Two card widths instead of seven identical
            ones. Narrower than that, one column in the nav's own order.

            ⚠ A JS BRANCH, not CSS columns with reordering: the same card must not exist twice, and a
            grid would line the two columns' rows up and leave holes under the short side cards. */}
        {wide ? (
          <Stack gap="section" minW="0">
            {/* ⚠ INFO SPANS BOTH COLUMNS (owner: *"info order terlalu kecil dan compact"*). In the 20rem side
                column the two references and four facts were squeezed into a strip; it is the order's
                identity — the numbers people copy — and it gets the full width above the split. */}
            {infoSection}
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              <Stack gap="section" minW="0">
                {itemsSection}
                {timelineSection}
                {shippingSection}
                {settlementSection}
              </Stack>
              <Stack gap="section" minW="0">
                {tagsSection}
                {notesSection}
                {recipientSection}
              </Stack>
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" maxW="5xl" minW="0" w="full">
            {infoSection}
            {tagsSection}
            {notesSection}
            {itemsSection}
            {timelineSection}
            {shippingSection}
            {recipientSection}
            {settlementSection}
          </Stack>
        )}
      </Grid>
    </Stack>
  );
}
