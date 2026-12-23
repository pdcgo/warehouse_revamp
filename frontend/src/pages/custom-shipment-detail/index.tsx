import { Fragment, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, History, NotebookText, Package, Tags, Truck, Wallet } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { CUSTOM_SHIPMENTS_PATH } from "../../features/customShipment/customShipments";
import { useCustomShipment } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge } from "../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentTimeline } from "../../features/customShipment/CustomShipmentTimeline";
// The warehouse's goods-missing note (backlog #88 P6) — the open note's notice over the parcel while Diminta.
import { GoodsMissingNotice } from "../../features/customShipment/GoodsMissing";
import { ParcelFacts } from "../../features/customShipment/ParcelFacts";
import { ParcelLines } from "../../features/customShipment/ParcelLines";
import { ParcelShippingFacts } from "../../features/customShipment/ParcelShippingFacts";
import { ParcelTitleRow } from "../../features/customShipment/ParcelTitleRow";
import { SellingCustomShipmentActions } from "../../features/customShipment/SellingCustomShipmentActions";
// The parcel's tags (backlog #193, custom-shipments-have-their-own-tag-list).
import { CustomShipmentTagsBox } from "../../features/customShipment/tags/CustomShipmentTagsBox";
import { useCustomShipmentTags } from "../../features/customShipment/tags/tagQueries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { ReferencePills } from "../../components/chrome/CopyPill";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { NoteAlert } from "../../components/feedback/NoteAlert";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom } from "../../lib/cameFrom";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { parseShipmentId } from "../custom-shipment-pick";

type SectionKey = "products" | "shipping" | "delivery" | "tags" | "note" | "timeline";

// The page's sections, in order — the goods first, then the info about them: what the courier costs, where the parcel
// goes, its tags; the team's own note, then how it got there. The selling restock's and transfer's order
// (the-restock-page-leads-with-the-box, the-selling-restock-puts-the-payment-over-the-delivery).
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "customShipment.detail.lines", icon: Package },
  { key: "shipping", titleKey: "customShipment.detail.ongkir", icon: Wallet },
  { key: "delivery", titleKey: "customShipment.detail.parcel", icon: Truck },
  { key: "tags", titleKey: "customShipment.tags.title", icon: Tags },
  { key: "note", titleKey: "customShipment.detail.note", icon: NotebookText },
  { key: "timeline", titleKey: "customShipment.timeline.title", icon: History },
];
// Beside the goods where there is room; scrolling lights only the main column's sections — the side cards are short and
// sit high; they light when clicked.
const SIDE_KEYS: SectionKey[] = ["shipping", "delivery", "tags"];
// A phone has no Catatan tab (the note is on Barang) and no Ongkir tab (it leads Paket).
const PHONE_FOLDED: SectionKey[] = ["note", "shipping"];
const domId = (key: SectionKey) => `custom-shipment-section-${key}`;
const tabTestId = (key: SectionKey) => `custom-shipment-detail-tab-${key}`;

// The goods card at its narrowest — the warehouse page's figure, a table with as many columns. Where the page area holds
// less than this and the info column, Ongkir, Paket and Tag go under the goods.
const PRODUCTS_FLOOR_PX = 582;

// CustomShipmentDetailPage — one outbound parcel as its OWNER reads it, in the selling transfer page's shape:
//
//   ┌ Barang     ┐  ←  Paket #802  [Diambil] [Sampel]                          [▣ Ubah Ongkir] [⊘ Batalkan]
//   │ Ongkir     │     Resi JNE7788990011 ⧉
//   │ Paket      │  ┌ Barang ── the cards, the lines with their value ─┐  ┌ Ongkir ── the figure · Dibayar dari ┐
//   │ Tag        │  ┌ Catatan ── the team's own note ──────────────────┐  ┌ Paket ─── dari · penerima · kurir … ┐
//   │ Catatan    │  ┌ Riwayat ─────────────────────────────────────────┐  ┌ Tag ─────────────────────────────────┐
//   └ Riwayat    ┘
//
// Each section is the page's own card (DetailSection) and its content is bare — the same parts as the warehouse's page of
// this parcel (ParcelLines, ParcelFacts), read from the selling side: the goods' value, the shipping it pays or owes back.
// On a phone the sections are tabs, one shown at a time: Ongkir has none, it is Paket's FIRST fact
// (the-phones-ongkir-cod-leads-the-delivery-tab); the note is read on Barang over the lines, and the team's acts at the
// foot of Barang. The acts are Ubah Ongkir while the team pays and nobody handed it over, and Batalkan while Diminta
// (sellingActions); the warehouse's never appear here.
export function CustomShipmentDetailPage() {
  const { t } = useTranslation();
  const { shipmentId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const isMobile = useIsMobile();

  const id = parseShipmentId(shipmentId);
  const selling = current?.teamType === TeamType.SELLING;
  // CustomShipmentDetail as the owning team — another team's parcel reads NotFound, said as not found.
  const query = useCustomShipment({ teamId: selling ? current?.teamId : undefined, id });
  const shipment = query.data ?? null;
  // The tags API — a side of the parcel tags it (every role but a monitor, every status); undefined until it is read.
  const tagsApi = useCustomShipmentTags(shipment ?? undefined);
  // THE TAB NAMES THE PARCEL (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found. Never the recipient: a tab title lands in the history.
  usePageTitle({ record: selling && shipment && !query.isError ? `#${shipment.id.toString()}` : undefined });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────
  const [tab, setTab] = useState<SectionKey>("products");
  // The trail's date order — the newest first until its toggle turns it over (a-timeline-reads-newest-first).
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(shipment !== null, isMobile);
  const keys = SECTIONS.map((section) => section.key).filter((key) => !isMobile || !PHONE_FOLDED.includes(key));
  const { active, scrollTo } = useScrollSpy(
    // A phone has one section on the page at a time: nothing to spy on.
    shipment !== null && !isMobile,
    stick.bar,
    keys,
    domId,
    wide ? keys.filter((key) => !SIDE_KEYS.includes(key)) : undefined,
  );

  const backTo = cameFrom(location) ?? CUSTOM_SHIPMENTS_PATH;
  const back = () => navigate(backTo);

  if (!current || !selling) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t("customShipment.sellingOnly")}
      </Text>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (id > 0n && query.isPending) {
    return <ListSkeleton heading rows={3} testId="custom-shipment-loading" />;
  }

  if (query.isError || !shipment) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="custom-shipment-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("customShipment.detail.back")}
        </Button>
        <Text color="error.fg" data-testid={query.isError ? "custom-shipment-error" : "custom-shipment-not-found"}>
          {query.isError ? rpcError(query.error) : t("customShipment.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  // ── THE TITLE ROW — back, the number, its status and kind, the team's acts held right. ONE builder, drawn twice: as the
  // page's title, and as the sticky bar once that title has scrolled behind it. ────────────────────────────────────────
  const titleRow = (stuck: boolean) => (
    <ParcelTitleRow
      stuck={stuck}
      shipment={shipment}
      onBack={back}
      titleRef={stick.title}
      // Two badges sit beside the title, a phone's too (a-phone-titles-badges-sit-beside-it).
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "custom-shipment-detail-status"}>
            <CustomShipmentStatusBadge status={shipment.status} />
          </Box>
          <CustomShipmentKindBadge kind={shipment.kind} />
        </>
      }
      actions={
        // Labelled buttons on a desktop, their icons in the bar — its test ids suffixed `-sticky`, so a test finds each of
        // the page's once. A phone's are at the foot of the screen, on the Barang tab.
        isMobile ? null : stuck ? (
          <SellingCustomShipmentActions shipment={shipment} variant="compact" idSuffix="-sticky" />
        ) : (
          <SellingCustomShipmentActions shipment={shipment} variant="buttons" />
        )
      }
    />
  );

  // The resi as a pill under the title, over what follows (a-detail-shows-its-references-as-pills).
  const title = (
    <Stack gap="3" minW="0">
      {titleRow(false)}
      <ReferencePills resi={shipment.resi} resiTestId="custom-shipment-resi" />
    </Stack>
  );
  const notice = <GoodsMissingNotice shipment={shipment} side="selling" />;

  const trailSort = <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="custom-shipment-timeline-sort" />;
  const content: Record<SectionKey, ReactNode> = {
    products: (
      <ParcelLines
        shipment={shipment}
        // The racks are the warehouse's to walk; the team reads the goods and what they were worth.
        picks={[]}
        showPicks={false}
        showValue
        teamId={current.teamId}
        // ON A PHONE THE NOTE IS READ HERE, under the summary and over the lines — one note nobody adds to needs no tab of
        // its own (a-single-note-is-a-grey-alert-over-the-lines).
        underStats={
          isMobile && shipment.note ? (
            <NoteAlert title={t("customShipment.detail.note")} testId="custom-shipment-detail-note">
              {shipment.note}
            </NoteAlert>
          ) : undefined
        }
      />
    ),
    shipping: <ParcelShippingFacts shipment={shipment} />,
    delivery: <ParcelFacts shipment={shipment} side="selling" part={isMobile ? "all" : "parcel"} narrow={wide} asList={isMobile} />,
    tags: <CustomShipmentTagsBox parcelId={shipment.id} tags={shipment.tags} api={tagsApi} fill={isMobile} />,
    // The team's own note, a section of its own — read whole; none says so.
    note: shipment.note ? (
      <Text whiteSpace="pre-wrap" wordBreak="break-word" data-testid="custom-shipment-detail-note">
        {shipment.note}
      </Text>
    ) : (
      <SectionEmpty>{t("customShipment.detail.noOwnNote")}</SectionEmpty>
    ),
    timeline: <CustomShipmentTimeline shipment={shipment} side="selling" bare order={trailOrder} />,
  };
  const navSections = SECTIONS.filter(({ key }) => keys.includes(key)).map(({ key, titleKey, icon }) => ({
    key,
    label: t(titleKey),
    icon,
  }));

  const strip = (
    <ProductStickyStrip prefix="custom-shipment-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );

  // ON A PHONE THE SECTIONS ARE TABS — the title, the pill, then the one picked. They lie on the page
  // (a-phone-detail-pages-sections-are-not-cards); Riwayat is in a card, and Tag draws its own.
  if (isMobile) {
    return (
      // ⚠ The strip stands OUTSIDE the spaced stack: it has no height, but a gap would still be counted under it.
      <Flex {...FILLS_PHONE} direction="column" flex="1" minW="0" layerStyle="phoneText" animationStyle="enter" data-testid="custom-shipment-detail-page">
        {strip}
        <Stack gap="section" flex="1" minW="0">
          {title}
          {notice}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("customShipment.detail.navLabel")}
            active={tab}
            onSelect={setTab}
            testIdOf={tabTestId}
          />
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
            data-testid={`custom-shipment-detail-${tab}`}
          >
            {tab === "timeline" ? (
              <>
                {/* THE DATE ORDER over the tab's card, under the tabs (a-timeline-reads-newest-first). */}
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
          {tab === "products" && <SellingCustomShipmentActions shipment={shipment} variant="foot" />}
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
        action={key === "timeline" ? trailSort : undefined}
        testId={`custom-shipment-detail-${key}`}
      >
        {content[key]}
      </Section>
    );
  };
  const side = SIDE_KEYS.map((key) => <Fragment key={key}>{section(key)}</Fragment>);

  return (
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="custom-shipment-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      {/* THE NAVIGATION, THEN THE SECTIONS. ⚠ `minmax(0, 1fr)` so the table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav sections={navSections} ariaLabel={t("customShipment.detail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        {/* THE INFO ON THE RIGHT, SMALL — Ongkir, Paket, Tag, a column beside the goods where the page area has room for
            both; under the goods otherwise, in the nav's order. A JS branch, so no card exists twice. This Stack is what is
            measured: its width is the room for both columns. */}
        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {title}
          {notice}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {section("products")}
              {!wide && side}
              {section("note")}
              {section("timeline")}
            </Stack>
            {wide && (
              <Stack gap="section" minW="0">
                {side}
              </Stack>
            )}
          </Grid>
        </Stack>
      </Grid>
    </Stack>
  );
}
