import { Fragment, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, History, Package, Tags, Truck, Wallet } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { CUSTOM_SHIPMENTS_PATH } from "../../features/customShipment/customShipments";
import { ParcelTitleRow } from "../../features/customShipment/ParcelTitleRow";
// The parcel's tags (backlog #193) — a supplier's reshipping is a custom shipment too, tagged by both sides alike
// (custom-shipments-have-their-own-tag-list: *in every status, outbound and inbound alike*).
import { CustomShipmentTagsBox } from "../../features/customShipment/tags/CustomShipmentTagsBox";
import { useCustomShipmentTags } from "../../features/customShipment/tags/tagQueries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { InboundActions } from "../../features/restockResolution/InboundActions";
import { InboundKindBadge } from "../../features/restockResolution/InboundRows";
import { useInboundParcel } from "../../features/restockResolution/queries";
import { shortOf } from "../../features/restockResolution/resolutions";
import { InboundStatusBadge } from "../../features/restockResolution/ResolutionSection";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { Section } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom } from "../../lib/cameFrom";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { ReshippingFacts, ReshippingFreight } from "./components/ReshippingFacts";
import { ReshippingLines } from "./components/ReshippingLines";
import { ReshippingTimeline } from "./components/ReshippingTimeline";

type Side = "selling" | "warehouse";
type SectionKey = "products" | "shipping" | "delivery" | "tags" | "timeline";

// EACH SIDE'S SECTIONS, in its own detail's order and words: the warehouse's restock page (its Ongkir COD is a fact in
// Kiriman), the selling team's custom shipment page (Ongkir a section of its own).
const SECTIONS: Record<Side, { key: SectionKey; titleKey: string; icon: LucideIcon }[]> = {
  warehouse: [
    { key: "products", titleKey: "restock.detail.products", icon: Package },
    { key: "delivery", titleKey: "restock.detail.delivery", icon: Truck },
    { key: "tags", titleKey: "restock.tags.title", icon: Tags },
    { key: "timeline", titleKey: "restock.detail.tab.timeline", icon: History },
  ],
  selling: [
    { key: "products", titleKey: "customShipment.detail.lines", icon: Package },
    { key: "shipping", titleKey: "customShipment.detail.ongkir", icon: Wallet },
    { key: "delivery", titleKey: "customShipment.detail.parcel", icon: Truck },
    { key: "tags", titleKey: "customShipment.tags.title", icon: Tags },
    { key: "timeline", titleKey: "customShipment.timeline.title", icon: History },
  ],
};
// Beside the goods where there is room; scrolling lights only the main column's.
const SIDE_KEYS: SectionKey[] = ["shipping", "delivery", "tags"];
const domId = (key: SectionKey) => `reshipping-section-${key}`;
const tabTestId = (key: SectionKey) => `inbound-detail-tab-${key}`;

// The goods card at its narrowest — the restock page's figure, a table with as many columns.
const PRODUCTS_FLOOR_PX = 582;

function parseId(raw: string | undefined): bigint {
  try {
    return raw ? BigInt(raw) : 0n;
  } catch {
    return 0n;
  }
}

// ONE SUPPLIER'S RESHIPPING (a-suppliers-reshipping-comes-in-as-a-custom-shipment; route
// `/inventories/custom-shipments/in/:parcelId`), each side reading it in the shape of the records it lies among:
//
//   the warehouse      its RESTOCK's page — it is in the restock list, signed for and counted in as one:
//                      ←  Kiriman Ulang #902 [Tiba]                                        [✓ Terima] [🖨 Cetak]
//                         (▥ JNT4455667788 ⧉)
//                         ┌ Produk ── the five cards, the lines ─────┐  ┌ Kiriman ── dari · untuk · kurir · COD ┐
//                         ┌ Riwayat ─────────────────────────────────┐  ┌ Tag ──────────────────────────────────┐
//   the selling team   its CUSTOM SHIPMENT's page — it is in Kirim Paket:
//                      ←  Paket #901 [Dalam Perjalanan] [Dikirim Ulang]    [Ubah Resi] [Ubah Harga] [Tandai Hilang]
//                         ┌ Barang ── the cards, the lines priced ───┐  ┌ Ongkir ┐ ┌ Paket ┐ ┌ Tag ┐
//                         ┌ Riwayat ─────────────────────────────────┐
//
// On a phone the sections are tabs, the acts at the foot of the goods', and the seller's Ongkir leads Paket. No Catatan on
// either: a reshipping keeps no note. The warehouse is answered no price (a-warehouse-sees-no-seller-money). A parcel the
// team may not read, or an outbound one, reads as not found.
export function ReshippingDetailPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { parcelId } = useParams();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  const side: Side = current?.teamType === TeamType.WAREHOUSE ? "warehouse" : "selling";

  const query = useInboundParcel({ teamId: current?.teamId, id: parseId(parcelId) });
  const parcel = query.data ?? undefined;
  const tagsApi = useCustomShipmentTags(parcel);
  // THE TAB NAMES THE PARCEL (the-browser-tab-names-the-page-and-its-record) — its number, once loaded; the section alone
  // while it loads or is not found.
  usePageTitle({ record: parcel ? `#${parcel.id.toString()}` : undefined });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  const sections = SECTIONS[side];
  const [tab, setTab] = useState<SectionKey>("products");
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(parcel !== undefined, isMobile);
  // A phone has no Ongkir tab — it leads Paket.
  const keys = sections.map((section) => section.key).filter((key) => !isMobile || key !== "shipping");
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    parcel !== undefined && !isMobile,
    stick.bar,
    keys,
    domId,
    wide ? keys.filter((key) => !SIDE_KEYS.includes(key)) : undefined,
  );

  const backTo = cameFrom(location) ?? (side === "selling" ? CUSTOM_SHIPMENTS_PATH : "/inventories/restock");
  const back = () => navigate(backTo);

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (query.isPending && current) return <ListSkeleton heading rows={3} testId="inbound-loading" />;
  if (!parcel) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="inbound-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("customShipment.detail.back")}
        </Button>
        <Text color="error.fg" data-testid={query.isError ? "inbound-error" : "inbound-not-found"}>
          {query.isError ? rpcError(query.error) : t("customShipment.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // Units short in the box, in the title as the restock page says them. 0 until counted in.
  const missing = parcel.lines.reduce((sum, line) => sum + shortOf(line), 0n);

  // ── THE TITLE ROW — ONE builder, drawn twice: as the page's title, and as the sticky bar once that title has scrolled
  // behind it. ─────────────────────────────────────────────────────────────────────────────────────────────────────
  const titleRow = (stuck: boolean) => (
    <ParcelTitleRow
      stuck={stuck}
      shipment={parcel}
      // The warehouse's number stands among the restocks', so its name says which it is; the seller's kind is a badge.
      title={side === "warehouse" ? t("restockResolution.inbound.title", { id: parcel.id.toString() }) : undefined}
      prefix="inbound"
      onBack={back}
      titleRef={stick.title}
      badges={
        <>
          <InboundStatusBadge status={parcel.status} plain={stuck} />
          {side === "selling" && <InboundKindBadge />}
          {side === "warehouse" && missing > 0n && (
            <Badge colorPalette="warning" flexShrink={0} data-testid={stuck ? undefined : "inbound-missing"}>
              {t("restock.detail.missingBadge", { count: Number(missing) })}
            </Badge>
          )}
        </>
      }
      actions={
        // Labelled buttons on a desktop, their icons in the bar; a phone's are at the foot of the screen.
        isMobile ? null : stuck ? (
          <InboundActions parcel={parcel} side={side} variant="compact" idSuffix="-sticky" />
        ) : (
          <InboundActions parcel={parcel} side={side} variant="buttons" />
        )
      }
    />
  );
  // The resi as a pill under the title, over what follows (a-detail-shows-its-references-as-pills).
  const title = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills resi={parcel.resi} resiTestId="inbound-resi" />
    </Stack>
  );

  const trailSort = <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="inbound-timeline-sort" />;
  const content: Record<SectionKey, ReactNode> = {
    products: <ReshippingLines parcel={parcel} side={side} />,
    shipping: <ReshippingFreight parcel={parcel} />,
    delivery: <ReshippingFacts parcel={parcel} side={side} narrow={wide} asList={isMobile} />,
    tags: <CustomShipmentTagsBox parcelId={parcel.id} tags={parcel.tags} api={tagsApi} fill={isMobile} />,
    timeline: <ReshippingTimeline parcel={parcel} order={trailOrder} />,
  };
  const navLabel = t(side === "warehouse" ? "restock.detail.navLabel" : "customShipment.detail.navLabel");
  const navSections = sections.filter(({ key }) => keys.includes(key)).map(({ key, titleKey, icon }) => ({ key, label: t(titleKey), icon }));

  const strip = (
    <ProductStickyStrip prefix="inbound-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );

  // ON A PHONE THE SECTIONS ARE TABS — they lie on the page (a-phone-detail-pages-sections-are-not-cards); Riwayat is in a
  // card, and Tag draws its own.
  if (isMobile) {
    return (
      // ⚠ The strip stands OUTSIDE the spaced stack: it has no height, but a gap would still be counted under it.
      <Flex
        {...FILLS_PHONE}
        direction="column"
        flex="1"
        minW="0"
        layerStyle="phoneText"
        animationStyle="enter"
        data-testid="inbound-detail-page"
        data-side={side}
      >
        {strip}
        <Stack gap="section" flex="1" minW="0">
          {title}
          <SectionNav compact wrap select sections={navSections} ariaLabel={navLabel} active={tab} onSelect={setTab} testIdOf={tabTestId} />
          <Box
            key={tab}
            id={domId(tab)}
            role="tabpanel"
            aria-labelledby={tabTestId(tab)}
            // A column as tall as the screen leaves it, so a tab's own buttons can sit at its foot (the Tag tab's).
            display="flex"
            flexDirection="column"
            flex="1"
            minW="0"
            animationStyle="swap"
            data-testid={`inbound-section-${tab}`}
          >
            {tab === "timeline" ? (
              <>
                <Flex justify="flex-end" pb="card">
                  {trailSort}
                </Flex>
                <Card.Root>
                  <Card.Body>{content.timeline}</Card.Body>
                </Card.Root>
              </>
            ) : (
              content[tab]
            )}
          </Box>
          {tab === "products" && <InboundActions parcel={parcel} side={side} variant="foot" />}
        </Stack>
      </Flex>
    );
  }

  const section = ({ key, titleKey, icon }: (typeof sections)[number]) => (
    <Section
      id={domId(key)}
      icon={icon}
      title={t(titleKey)}
      action={key === "timeline" ? trailSort : undefined}
      testId={`inbound-section-${key}`}
    >
      {content[key]}
    </Section>
  );
  const drawn = (beside: boolean) =>
    sections.filter(({ key }) => SIDE_KEYS.includes(key) === beside).map((entry) => <Fragment key={entry.key}>{section(entry)}</Fragment>);
  const [goods, ...rest] = drawn(false);

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="inbound-detail-page"
      data-side={side}
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so the table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav sections={navSections} ariaLabel={navLabel} active={active} onSelect={scrollTo} />
        </Box>

        {/* THE INFO ON THE RIGHT, SMALL, where the page area has room for both columns; under the goods otherwise, in the
            nav's order. A JS branch, so no card exists twice. This Stack is what is measured. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {goods}
              {!wide && drawn(true)}
              {rest}
            </Stack>
            {wide && (
              <Stack gap="section" minW="0">
                {drawn(true)}
              </Stack>
            )}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
