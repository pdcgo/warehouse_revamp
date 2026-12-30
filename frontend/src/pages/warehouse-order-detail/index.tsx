import { Fragment, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Card, Flex, Grid, Heading, Stack, Text } from "@chakra-ui/react";
import { PackageCheck, PackageSearch, Printer, Undo2 } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import type { PublicUser } from "../../gen/warehouse/user/v1/user_pb";
import { CompactActions, type CompactAction } from "../../components/chrome/CompactActions";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { CopyText } from "../../components/chrome/CopyText";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { Section } from "../../components/chrome/DetailSection";
import { FootActions } from "../../components/chrome/FootActions";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ReportFoundFromOrderDialog } from "../../features/inventory/ReportFoundFromOrderDialog";
import { orderDeadline } from "../../features/orders/deadline";
import { OrderNotes } from "../../features/orders/OrderNotes";
import { DeadlineCell } from "../../features/orders/OrderRowCells";
import { OrderTitleRow } from "../../features/orders/OrderTitleRow";
import { OrderTrail } from "../../features/orders/OrderTrail";
import { ReprintLabelPickLine } from "../../features/orders/ReprintLabel";
import { acceptsReturnHere, useOpenReturnAccept } from "../../features/orders/returnAccept";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { useTypists } from "../../features/orders/typists";
import { canForceReturn, useForceReturn } from "../../features/orders/useForceReturn";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { FindParcelDialog } from "../../features/picking/FindParcelDialog";
import { isPickable } from "../../features/picking/pickable";
import { usePickOrder } from "../../features/picking/queries";
import { type StepAct, actIcon, actLabel, actsOf } from "../../features/picking/steps";
import { WarehouseStatusBadge } from "../../features/picking/WarehouseStatusBadge";
import { useProductsByIds } from "../../features/products/queries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useRacks } from "../../features/racks/queries";
import { useShippingCatalogue } from "../../features/shipping/catalogue";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useActors } from "../../features/users/queries";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { canReportFound } from "../../lib/roles";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { personName } from "../../lib/users";
import { printReceiptsPath } from "../print-receipts/path";
import { OrderFacts } from "./components/OrderFacts";
import { OrderMoves } from "./components/OrderMoves";
import { PickLines } from "./components/PickLines";
import { ReturnSection } from "./components/ReturnSection";
import { WAREHOUSE_ORDER_PENDING } from "./pending";
import {
  WAREHOUSE_ORDER_MAIN_SECTIONS,
  WAREHOUSE_ORDER_SIDE_SECTIONS,
  type WarehouseOrderSectionKey,
  warehouseOrderSection,
  warehouseOrderSectionDomId,
  warehouseOrderSectionKeys,
} from "./sections";
import { useOrderParties } from "./useOrderParties";

// The steps the parcel is still in the building for — its pick, its label and its ship-by.
const IN_THE_BUILDING = new Set([OrderStatus.PENDING, OrderStatus.PROCESSED, OrderStatus.PICKED, OrderStatus.PACKED]);

// The steps a return is read in — on its way back, and accepted (the-warehouse-order-page-has-a-retur-section).
const A_RETURN = new Set([OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED]);

/** The test id of each act of Ubah Status that opens the pick, the scan or the forced move; a plain move's names its step. */
const ACT_IDS: Partial<Record<StepAct, string>> = {
  pick: "warehouse-order-open-pick",
  validate: "warehouse-order-validate",
  force: "warehouse-order-force",
};
const actTestId = (act: StepAct) => ACT_IDS[act] ?? `warehouse-order-move-${act}`;
const tabTestId = (key: WarehouseOrderSectionKey) => `warehouse-order-tab-${key}`;

/** Until the people around the order are read. */
const NO_PEOPLE: ReadonlyMap<string, PublicUser> = new Map();

/** The Produk card at its narrowest beside the side column (sideBySide.ts). */
const PRODUCTS_FLOOR_PX = 550;

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// THE WAREHOUSE'S ORDER PAGE — one order as the building reads it, at `/warehouse-orders/:orderId/detail`
// (the-warehouse-order-has-its-own-page) — what a row of the warehouse list opens: what goes in the parcel and from which
// racks, where it is going, what was written about it, and what has happened to it and who did it. In the shape of the
// warehouse's other parcel pages (return-detail, restock-warehouse-detail):
//
//   ┌ Produk     ┐  ←  Pesanan #1234 ⧉ [Pengambilan] [1 jam lagi]                    [🖨 Cetak Resi] [▤ Daftar Ambil] [⋯]
//   │ Kiriman    │     (🧾 SP-2409-8841 ⧉) (▥ AJ0876206209 ⧉)
//   │ Info       │  ┌ Produk ── produk · jumlah · rak, the lines ┐  ┌ Kiriman ── batas kirim · kurir · penerima ┐
//   │ Catatan    │  ┌ Catatan ───────────────────────────────────┐  ┌ Info ───── tim · dibuat oleh ─────────────┐
//   │ Tag        │  ┌ Riwayat ───────────────────────────────────┐  ┌ Tag ───────────────────────────────────────┐
//   └ Riwayat    ┘
//
// THE ACTS ARE THE LIST'S, for this order (features/picking/steps.ts): the status's normal next one leads, the other ways
// forward and the way back behind the ⋯. On a phone the sections are tabs, one shown at a time, Info part of Kiriman, and
// the acts at the foot of Produk (a-phone-pages-main-act-is-the-big-button-at-the-foot).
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
  // them (#325, the-speed-audits-old-findings-are-fixed-smallest-first) — and handed to the sections, which read none.
  const { shop, seller } = useOrderParties(ahead);
  const typistOf = useTypists(ahead ? [ahead] : []);
  // The person themself, for their picture — the same read useTypists makes, so it is asked once.
  const typists = useActors(ahead ? [ahead.createdByUserId] : []);
  const actors = useActors(ahead?.timelineLogs.map((log) => log.actorId) ?? []);
  const people = actors.data ?? NO_PEOPLE;
  const racks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const rackNames = useMemo(
    () => new Map((racks.data ?? []).map((rack) => [rack.id.toString(), rack.name])),
    [racks.data],
  );

  // THE PICTURES — the lines carry none, so the page looks every product up in ONE batched ProductByIds
  // (a-product-line-shows-its-picture); a picture opens big on a click (a-small-picture-opens-its-preview).
  const covers = useProductsByIds({ teamId: warehouseId, productIds: ahead?.items.map((item) => item.productId) ?? [] }).data;
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // THE ORDER'S TAGS (backlog #100): the crew sees and tags the same set the selling team does.
  const tagsApi = useOrderTags(order ?? undefined);
  // The return and the lost parcel, from the warehouse's side — as the pick page offers them.
  const forceReturn = useForceReturn({ teamId: warehouseId });
  const openReturnAccept = useOpenReturnAccept();
  const [reportingFound, setReportingFound] = useState(false);
  // The act of Ubah Status asked for — its dialog is open (OrderMoves).
  const [act, setAct] = useState<StepAct | null>(null);
  // Cari Paket, the list's own dialog: the way in to it on a phone, whose list has no ⋯.
  const [finding, setFinding] = useState(false);

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  const [tab, setTab] = useState<WarehouseOrderSectionKey>("items");
  // Each trail's date order — the newest first until its toggle turns it over.
  const [noteOrder, setNoteOrder] = useState<DateOrder>("newest");
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(order !== null, isMobile);
  // Retur is a section of a return only — so the nav and the scroll spy read THIS order's keys.
  const isReturn = order !== null && A_RETURN.has(order.status);
  const sectionKeys = useMemo(() => warehouseOrderSectionKeys(isReturn), [isReturn]);
  const { active, scrollTo } = useScrollSpy(
    order !== null && !isMobile,
    stick.bar,
    sectionKeys,
    warehouseOrderSectionDomId,
    wide ? WAREHOUSE_ORDER_MAIN_SECTIONS : undefined,
  );

  // THE TAB NAMES THE ORDER (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found. At /detail a sub-page, so its title's own word leads
  // (*Pesanan #101*). Never the buyer: a tab title lands in the history.
  usePageTitle({
    heading: t("orders.orderTitleLabel"),
    record: isWarehouse && !query.isError && order ? `#${order.id.toString()}` : undefined,
  });

  const back = () => navigate(backTo);

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{titleOf(String(orderId))}</Heading>
        <Text color="fg.muted" data-testid={current ? "warehouse-order-not-warehouse" : "warehouse-order-no-team"}>
          {t(current ? "picking.warehouseOnly" : "picking.selectTeam")}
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
  const deadline = orderDeadline(order);
  // Terima Retur only where the accept page would take it — the order's return warehouse, as Retur's row offers Terima
  // (only-the-return-warehouse-accepts-a-return): the warehouse that shipped a return bound elsewhere gets none.
  const acceptable = acceptsReturnHere(order, warehouseId, writer);
  const returnAccepted = order.status === OrderStatus.RETURN_COMPLETED;
  const lostHere = order.status === OrderStatus.LOST && order.warehouseId === current.teamId;

  // The print page with this one order, opened with the way back here (a-rows-print-label-opens-the-print-page).
  const openPrint = () => navigate(printReceiptsPath([order.id]), { state: fromHere(location) });

  // ── THE ACTS, ONE LIST FOR EVERY PLACE THEY ARE DRAWN — the label, then Ubah Status's, its normal next one leading and
  // its way back last, as the list's ⋯ has them. A monitor keeps what only reads (monitoring-keeps-what-only-reads): the
  // label, the pick, Cari Paket. Then the three for a parcel that came back or turned up. The bar's copy suffixes its test
  // ids `-sticky`, so a test finds the page's once.
  const actions = (suffix = ""): (CompactAction | false)[] => [
    inTheBuilding &&
      Boolean(order.receipt?.documentId) && {
        id: "print",
        label: t("warehouseOrders.row.printLabel"),
        icon: Printer,
        important: true,
        testId: `warehouse-order-print${suffix}`,
        onClick: openPrint,
      },
    ...(writer ? actsOf(order.status) : []).map(
      (step, i): CompactAction => ({
        id: step,
        // The phone's big button names the status alone, as its bulk boxes do.
        label: actLabel(step, t, isMobile && i === 0),
        icon: actIcon(step),
        primary: i === 0,
        important: i === 0,
        pinned: i === 0,
        danger: step === "toConfirm",
        testId: `${actTestId(step)}${suffix}`,
        onClick: () => setAct(step),
      }),
    ),
    !writer &&
      isPickable(order.status) && {
        id: "pick",
        label: actLabel("pick", t),
        icon: actIcon("pick"),
        testId: `${actTestId("pick")}${suffix}`,
        onClick: () => setAct("pick"),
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
    canForceReturn(order.status) &&
      writer && {
        id: "forceReturn",
        label: t("picking.action.forceReturn"),
        icon: Undo2,
        danger: true,
        loading: forceReturn.busy,
        testId: `warehouse-order-force-return${suffix}`,
        onClick: () => forceReturn.ask(order),
      },
    lostHere &&
      writer &&
      canReportFound(current.role) && {
        id: "reportFound",
        label: t("picking.action.reportFound"),
        icon: PackageSearch,
        testId: `warehouse-order-report-found${suffix}`,
        onClick: () => setReportingFound(true),
      },
  ];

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
  // marketplace wants it out by, while it is still in the building. The bar carries the same two under its number
  // (the-sticky-bar-says-the-step-and-the-deadline), with ids of their own: it is always on the page, only hidden.
  const badges = (stuck: boolean) => (
    <>
      <WarehouseStatusBadge status={order.status} testId={stuck ? "warehouse-order-sticky-step" : undefined} />
      {deadline !== undefined && (
        <Box data-testid={stuck ? "warehouse-order-sticky-deadline" : "warehouse-order-deadline"}>
          <DeadlineCell unix={deadline} />
        </Box>
      )}
    </>
  );

  // A phone's acts are at the foot of the screen, on the Produk tab.
  const headerActions = (stuck: boolean) => {
    if (isMobile) return undefined;

    return stuck ? (
      <Box data-testid="warehouse-order-sticky-actions">
        <CompactActions menuLabel={t("warehouseOrders.row.actions")} actions={actions("-sticky")} />
      </Box>
    ) : (
      <HeaderActions
        menuLabel={t("warehouseOrders.row.actions")}
        menuTestId="warehouse-order-actions"
        actions={actions()}
      />
    );
  };

  const titleRow = (stuck: boolean) => (
    <OrderTitleRow
      prefix="warehouse-order"
      stuck={stuck}
      title={title(!stuck)}
      badges={stuck ? undefined : badges(false)}
      subtitle={
        stuck ? (
          <Flex align="center" gap="2" data-testid="warehouse-order-sticky-status">
            {badges(true)}
          </Flex>
        ) : undefined
      }
      backLabel={t("picking.detail.back")}
      onBack={back}
      actions={headerActions(stuck)}
    />
  );

  // THE HEADING — the title row, its two references to copy, and the reprint line when the seller changed the label after
  // it was printed.
  const head = (
    <Stack gap="3" minW="0">
      <Box ref={stick.title}>{titleRow(false)}</Box>
      <ReferencePills
        orderId={order.orderExternalRefId}
        resi={order.receiptCode}
        orderTestId="warehouse-order-ref"
        resiTestId="warehouse-order-resi"
      />
      <ReprintLabelPickLine order={order} onPrint={openPrint} />
      {/* What the page cannot show yet — only where it applies: an accepted return's count. */}
      {returnAccepted && <NotImplementedSummary list={WAREHOUSE_ORDER_PENDING} />}
    </Stack>
  );

  const facts = (part: "parcel" | "info" | "all") => (
    <OrderFacts
      order={order}
      teamId={current.teamId}
      inTheBuilding={inTheBuilding}
      deadline={deadline}
      seller={seller}
      shop={shop}
      typistName={typistOf(order.createdByUserId)}
      typist={typists.data?.get(order.createdByUserId.toString())}
      part={part}
      narrow={wide}
      asList={isMobile}
      onPreview={setPreview}
    />
  );

  // EACH SECTION'S CONTENT, bare — the page's Section is its card (never a card inside a card).
  const content: Record<WarehouseOrderSectionKey, ReactNode> = {
    // No price: see the page's head.
    items: (
      <PickLines
        items={order.items}
        locations={locations}
        rackNames={rackNames}
        // A return's own section carries the cards.
        summary={!isReturn}
        covers={covers}
        onPreview={setPreview}
      />
    ),
    return: isReturn && <ReturnSection order={order} personOf={(id) => personName(people.get(id.toString()))} />,
    // On a phone Kiriman holds the info too — one tab for both.
    shipping: facts(isMobile ? "all" : "parcel"),
    info: facts("info"),
    // The warehouse writes as itself — "stok kosong di Rak A" is the building telling the seller something. `key` drops a
    // half-typed note when the order changes.
    notes: (
      <OrderNotes
        key={order.id.toString()}
        order={order}
        warehouseId={current.teamId}
        dateOrder={noteOrder}
        phone={isMobile}
        hint={t("orderDetail.notes.emptyHint")}
        placeholder={t("orderDetail.notes.placeholder")}
        people={people}
      />
    ),
    tags: <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} fill={isMobile} />,
    timeline: <OrderTrail order={order} dateOrder={trailOrder} people={people} />,
  };
  const sorts: Partial<Record<WarehouseOrderSectionKey, ReactNode>> = {
    notes: <DateSortToggle order={noteOrder} onChange={setNoteOrder} testId="warehouse-order-notes-sort" />,
    timeline: <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="warehouse-order-timeline-sort" />,
  };

  const navSections = sectionKeys
    .filter((key) => !(isMobile && key === "info"))
    .map((key) => ({ key, label: t(warehouseOrderSection(key).titleKey), icon: warehouseOrderSection(key).icon }));

  const strip = (
    <ProductStickyStrip
      prefix="warehouse-order"
      stripRef={stick.strip}
      barRef={stick.bar}
      shown={stick.past}
      isMobile={isMobile}
    >
      {titleRow(true)}
    </ProductStickyStrip>
  );

  const dialogs = (
    <>
      <ImagePreview target={preview} onClose={() => setPreview(null)} />
      <OrderMoves
        order={order}
        warehouseId={current.teamId}
        mayWrite={writer}
        act={act}
        onClose={() => setAct(null)}
      />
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
          order={order}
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
    </>
  );

  if (isMobile) {
    const foot = actions().filter((item): item is CompactAction => item !== false);

    return (
      <Flex
        {...FILLS_PHONE}
        direction="column"
        flex="1"
        minW="0"
        layerStyle="phoneText"
        animationStyle="enter"
        data-testid="warehouse-order-page"
      >
        {strip}
        <Stack gap="section" flex="1" minW="0">
          {head}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("orderDetail.nav.label")}
            active={tab}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
          <Box
            key={tab}
            id={warehouseOrderSectionDomId(tab)}
            role="tabpanel"
            aria-labelledby={tabTestId(tab)}
            // A column as tall as the screen leaves it, so a tab's own buttons can sit at its foot.
            display="flex"
            flexDirection="column"
            flex="1"
            minW="0"
            animationStyle="swap"
            data-testid={`warehouse-order-${tab}-panel`}
          >
            {sorts[tab] && (
              <Flex justify="flex-end" pb="card">
                {sorts[tab]}
              </Flex>
            )}
            {/* Riwayat alone is in a card here: the others lie on the page, or draw their own beside a foot button. */}
            {tab === "timeline" ? (
              <Card.Root>
                <Card.Body>{content.timeline}</Card.Body>
              </Card.Root>
            ) : (
              content[tab]
            )}
          </Box>
          {tab === "items" && (
            <FootActions
              menuLabel={t("warehouseOrders.row.actions")}
              menuTestId="warehouse-order-actions"
              testId="warehouse-order-foot"
              // Handed over, what is left is occasional — nothing here is the order's next step.
              outlined={!foot.some((item) => item.primary)}
              actions={foot}
            />
          )}
        </Stack>
        {dialogs}
      </Flex>
    );
  }

  /** A section card, keyed by its entry in `sections.ts` — its id, icon and title come from there. */
  const section = (key: WarehouseOrderSectionKey) => {
    const entry = warehouseOrderSection(key);

    return (
      <Section
        id={warehouseOrderSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        marks={
          key === "return" && returnAccepted ? (
            <NotImplemented list={WAREHOUSE_ORDER_PENDING} id="returnCount" />
          ) : undefined
        }
        action={sorts[key]}
        testId={`warehouse-order-${key}-panel`}
      >
        {content[key]}
      </Section>
    );
  };

  // THE PAGE ARRIVES IN ORDER (every-page-arrives-in-order) — each block its own `enter`, one step after the block above.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );
  const column = (keys: WarehouseOrderSectionKey[]) => (
    <Stack gap="section" minW="0">
      {keys.map((key, i) => (
        <Fragment key={key}>{arrives(i + 1, section(key), `warehouse-order-enter-${key}`)}</Fragment>
      ))}
    </Stack>
  );

  return (
    // NO GAP OVER THE HEADING (a-detail-heading-starts-at-the-gutter): the strip is 0 tall where it holds nothing.
    <Box data-testid="warehouse-order-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {strip}

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so a wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
          <SectionNav sections={navSections} ariaLabel={t("orderDetail.nav.label")} active={active} onSelect={scrollTo} />
        </Box>

        {/* THE PARCEL, ITS NOTES AND ITS STORY IN THE MAIN COLUMN; where it goes, whose it is and its tags beside it where
            there is room — in the nav's order in one column otherwise. A JS branch, so no card exists twice. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {arrives(0, head, "warehouse-order-enter-heading")}
          {wide ? (
            <Grid templateColumns={`minmax(0, 1fr) ${SIDE_COLUMN}`} gap="section" alignItems="start" minW="0">
              {column(sectionKeys.filter((key) => WAREHOUSE_ORDER_MAIN_SECTIONS.includes(key)))}
              {column(sectionKeys.filter((key) => WAREHOUSE_ORDER_SIDE_SECTIONS.includes(key)))}
            </Grid>
          ) : (
            column(sectionKeys)
          )}
        </Stack>
      </Grid>

      {dialogs}
    </Box>
  );
}
