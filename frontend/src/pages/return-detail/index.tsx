import { Fragment, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Card, Flex, Grid, Heading, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, History, Info, NotebookText, Package, PackageCheck, Tags, Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { Section } from "../../components/chrome/DetailSection";
import { FootActions } from "../../components/chrome/FootActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { acceptsReturnHere, useOpenReturnAccept } from "../../features/orders/returnAccept";
import { type ReturnElsewhere, ReturnGoesTo, ReturnStateBadge } from "../../features/orders/ReturnBadges";
import { acceptedLog } from "../../features/orders/returnDates";
import { OrderNotes } from "../../features/orders/OrderNotes";
import { OrderTrail } from "../../features/orders/OrderTrail";
import { tagsOfOrder } from "../../features/orders/tags/orderTags";
import { OrderTagsBox } from "../../features/orders/tags/OrderTagsBox";
import { useOrderTags } from "../../features/orders/tags/tagQueries";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { usePickOrder } from "../../features/picking/queries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { useShippingCatalogue } from "../../features/shipping/catalogue";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { ReturnFacts } from "./components/ReturnFacts";
import { ReturnLines } from "./components/ReturnLines";
import { ReturnTitleRow } from "./components/ReturnTitleRow";
import { RETURN_DETAIL_PENDING } from "./pending";

type SectionKey = "products" | "delivery" | "info" | "tags" | "note" | "timeline";

// The page's sections, in order — the goods first, then the parcel, the order it was, its tags, its notes, and how it got
// here: the order the warehouse's other parcel pages keep.
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "restock.detail.products", icon: Package },
  { key: "delivery", titleKey: "restock.detail.delivery", icon: Truck },
  { key: "info", titleKey: "warehouseOrderDetail.section.info", icon: Info },
  { key: "tags", titleKey: "orders.tags.title", icon: Tags },
  { key: "note", titleKey: "orderDetail.notes.title", icon: NotebookText },
  { key: "timeline", titleKey: "restock.detail.tab.timeline", icon: History },
];
const KEYS = SECTIONS.map((section) => section.key);
// Beside the goods where there is room.
const SIDE_KEYS: SectionKey[] = ["delivery", "info", "tags"];
const MAIN_KEYS = KEYS.filter((key) => !SIDE_KEYS.includes(key));
const domId = (key: SectionKey) => `return-section-${key}`;
const tabTestId = (key: SectionKey) => `return-detail-tab-${key}`;

const PRODUCTS_FLOOR_PX = 582;
const A_RETURN = new Set([OrderStatus.RETURN, OrderStatus.RETURN_COMPLETED]);

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// ReturnDetailPage — ONE RETURN AS ITS WAREHOUSE READS IT, at `/inventories/returns/:orderId` (a-return-has-its-own-address),
// in the shape of the warehouse's restock, transfer and parcel pages:
//
//   ┌ Produk     ┐  ←  Retur #101  [Menunggu]                                              [✓ Terima Retur]
//   │ Kiriman    │     (🧾 LZ-4471955 ⧉) (▥ JNE0123… ⧉)
//   │ Info       │  ┌ Produk ── the five cards, the lines ───────┐  ┌ Kiriman ── menunggu · penjual · pembeli ┐
//   │ Tag        │  ┌ Catatan ───────────────────────────────────┐  ┌ Info ───── toko · dibuat oleh · tanggal ┐
//   │ Catatan    │  ┌ Riwayat ───────────────────────────────────┐  ┌ Tag ────────────────────────────────────┐
//   └ Riwayat    ┘
//
// On a phone the sections are tabs, one shown at a time, Info part of Kiriman, and Terima Retur the big button at the foot
// of Produk (a-phone-pages-main-act-is-the-big-button-at-the-foot). TERIMA RETUR ONLY WHERE THE PARCEL IS TAKEN IN
// (only-the-return-warehouse-accepts-a-return): the warehouse that shipped a return bound elsewhere reads where it goes in
// the badge by its status. A return IS its order, so an order that is no return, asked here, is sent to its order page.
//
// ⚠ The test ids are the warehouse order page's — `warehouse-order-…` — which the e2e specs read at this address.
export function ReturnDetailPage() {
  const { t } = useTranslation();
  const { orderId: raw } = useParams();
  const orderId = parseId(raw);
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const isMobile = useIsMobile();

  const warehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = warehouse ? current?.teamId : undefined;
  const { query } = usePickOrder({ warehouseId, orderId });
  const order = query.data?.order ?? null;
  const isReturn = order !== null && A_RETURN.has(order.status);
  useShippingCatalogue();
  const tagsApi = useOrderTags(order ?? undefined);
  const openAccept = useOpenReturnAccept();
  const names = useTeamsByIds({
    ids: order ? [order.teamId, order.returnWarehouseId, acceptedLog(order)?.acceptingWarehouseId ?? 0n] : [],
  }).data;
  const teamName = (id: bigint) => names?.[id.toString()]?.name ?? (id > 0n ? `#${id}` : "");
  usePageTitle({ record: warehouse && !query.isError && isReturn ? `#${order.id.toString()}` : undefined });

  const [tab, setTab] = useState<SectionKey>("products");
  // Each timeline's date order — the newest first until its toggle turns it over.
  const [noteOrder, setNoteOrder] = useState<DateOrder>("newest");
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(isReturn, isMobile);
  const { active, scrollTo } = useScrollSpy(isReturn && !isMobile, stick.bar, KEYS, domId, wide ? MAIN_KEYS : undefined);

  const back = () => navigate(cameFrom(location) ?? "/inventories/returns");

  if (!current || !warehouse || warehouseId === undefined) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("returnDetail.title", { id: orderId.toString() })}</Heading>
        <Text color="fg.muted" data-testid={current ? "warehouse-order-not-warehouse" : "warehouse-order-no-team"}>
          {t(current ? "picking.warehouseOnly" : "picking.selectTeam")}
        </Text>
      </Stack>
    );
  }

  if (query.isPending && orderId !== 0n) {
    return <ListSkeleton heading rows={3} testId="warehouse-order-loading" />;
  }

  if (orderId === 0n || query.isError || !order) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="warehouse-order-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("returnDetail.back")}
        </Button>
        <Text color="error.fg" data-testid="warehouse-order-error">
          {orderId === 0n ? t("orders.invalidOrderId") : query.isError ? rpcError(query.error) : t("picking.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  if (!isReturn) {
    return <Navigate to={`/warehouse-orders/${order.id}/detail`} replace state={location.state} />;
  }

  const accepted = order.status === OrderStatus.RETURN_COMPLETED;
  const acceptable = acceptsReturnHere(order, warehouseId, canWrite(current));
  // Where the parcel goes, while it is on its way to another warehouse — or to none, when its seller has set none.
  const goesTo: ReturnElsewhere | undefined =
    accepted || order.returnWarehouseId === warehouseId
      ? undefined
      : {
          warehouse: order.returnWarehouseId === 0n ? undefined : teamName(order.returnWarehouseId),
          seller: teamName(order.teamId),
        };

  const titleRow = (stuck: boolean) => (
    <ReturnTitleRow
      stuck={stuck}
      title={t("returnDetail.title", { id: order.id.toString() })}
      backLabel={t("returnDetail.back")}
      onBack={back}
      titleRef={stick.title}
      badges={
        <>
          <ReturnStateBadge order={order} testId={stuck ? "warehouse-order-sticky-step" : "warehouse-order-return-state"} />
          {!stuck && <ReturnGoesTo order={order} goesTo={goesTo} testId="warehouse-order-return-goes-to" />}
        </>
      }
      // A phone's is at the foot of the screen, on the Produk tab.
      actions={
        acceptable &&
        !isMobile && (
          <Button
            colorPalette="brand"
            size={stuck ? "xs" : undefined}
            flexShrink={0}
            data-testid={stuck ? "warehouse-order-accept-return-sticky" : "warehouse-order-accept-return"}
            onClick={() => openAccept(order.id)}
          >
            <Icon as={PackageCheck} boxSize="4" />
            {t("picking.action.acceptReturn")}
          </Button>
        )
      }
    />
  );

  const facts = (part: "parcel" | "info" | "all") => (
    <ReturnFacts order={order} warehouseId={warehouseId} teamName={teamName} part={part} narrow={wide} asList={isMobile} />
  );

  // Each part is bare — the page's Section is its card (never a card inside a card).
  const content: Record<SectionKey, ReactNode> = {
    products: <ReturnLines order={order} warehouseId={warehouseId} />,
    // On a phone Kiriman holds the info too — one tab for both.
    delivery: facts(isMobile ? "all" : "parcel"),
    info: facts("info"),
    tags: <OrderTagsBox orderId={order.id} tags={tagsOfOrder(order)} api={tagsApi} fill={isMobile} />,
    note: (
      <OrderNotes
        key={order.id.toString()}
        order={order}
        warehouseId={warehouseId}
        dateOrder={noteOrder}
        phone={isMobile}
        hint={t("returnDetail.notesHint")}
        placeholder={t("returnDetail.notePlaceholder")}
      />
    ),
    timeline: <OrderTrail order={order} dateOrder={trailOrder} />,
  };
  const sorts: Partial<Record<SectionKey, ReactNode>> = {
    note: <DateSortToggle order={noteOrder} onChange={setNoteOrder} testId="return-detail-note-sort" />,
    timeline: <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="return-detail-timeline-sort" />,
  };

  const navSections = SECTIONS.filter(({ key }) => !(isMobile && key === "info")).map(({ key, titleKey, icon }) => ({
    key,
    label: t(titleKey),
    icon,
  }));

  const strip = (
    <ProductStickyStrip prefix="return-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );

  const head = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills
        orderId={order.orderExternalRefId}
        resi={order.receiptCode}
        orderTestId="warehouse-order-ref"
        resiTestId="warehouse-order-resi"
      />
      {/* What the page cannot show yet — only where it applies: an accepted return's count. */}
      {accepted && <NotImplementedSummary list={RETURN_DETAIL_PENDING} />}
    </Stack>
  );

  if (isMobile) {
    return (
      <Flex {...FILLS_PHONE} direction="column" flex="1" minW="0" layerStyle="phoneText" animationStyle="enter" data-testid="warehouse-order-page">
        {strip}
        <Stack gap="section" flex="1" minW="0">
          {head}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("returnDetail.navLabel")}
            active={tab}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
          <Box
            key={tab}
            id={domId(tab)}
            role="tabpanel"
            aria-labelledby={tabTestId(tab)}
            // A column as tall as the screen leaves it, so a tab's own buttons can sit at its foot.
            display="flex"
            flexDirection="column"
            flex="1"
            minW="0"
            animationStyle="swap"
            data-testid={`return-detail-${tab}`}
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
          {tab === "products" && acceptable && (
            <FootActions
              menuLabel={t("returnDetail.navLabel")}
              testId="return-detail-foot"
              actions={[
                {
                  id: "accept",
                  label: t("picking.action.acceptReturn"),
                  icon: PackageCheck,
                  primary: true,
                  testId: "warehouse-order-accept-return",
                  onClick: () => openAccept(order.id),
                },
              ]}
            />
          )}
        </Stack>
      </Flex>
    );
  }

  const section = (key: SectionKey) => {
    const { titleKey, icon } = SECTIONS.find((entry) => entry.key === key)!;

    return (
      <Section
        id={domId(key)}
        icon={icon}
        title={t(titleKey)}
        marks={key === "products" && accepted ? <NotImplemented list={RETURN_DETAIL_PENDING} id="count" /> : undefined}
        action={sorts[key]}
        testId={`return-detail-${key}`}
      >
        {content[key]}
      </Section>
    );
  };

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="warehouse-order-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav sections={navSections} ariaLabel={t("returnDetail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {head}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {section("products")}
              {!wide && SIDE_KEYS.map((key) => <Fragment key={key}>{section(key)}</Fragment>)}
              {section("note")}
              {section("timeline")}
            </Stack>
            {wide && (
              <Stack gap="section" minW="0">
                {SIDE_KEYS.map((key) => (
                  <Fragment key={key}>{section(key)}</Fragment>
                ))}
              </Stack>
            )}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
