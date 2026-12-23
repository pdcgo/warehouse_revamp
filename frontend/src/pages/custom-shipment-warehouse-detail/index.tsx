import { Fragment, type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, ClipboardList, History, Info, NotebookText, Package, PackageX, Tags, Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { CUSTOM_SHIPMENTS_PATH } from "../../features/customShipment/customShipments";
import { customShipmentPickPath } from "../../features/customShipment/customShipmentPick";
import { useCustomShipmentPick } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge } from "../../features/customShipment/CustomShipmentBadges";
import { CustomShipmentTimeline } from "../../features/customShipment/CustomShipmentTimeline";
import { HandoverDialog } from "../../features/customShipment/HandoverDialog";
import { GoodsMissingAction, GoodsMissingDialog, GoodsMissingNotice } from "../../features/customShipment/GoodsMissing";
import { CustomShipmentTagsBox } from "../../features/customShipment/tags/CustomShipmentTagsBox";
import { useCustomShipmentTags } from "../../features/customShipment/tags/tagQueries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { Section, SectionEmpty } from "../../components/chrome/DetailSection";
import { type DateOrder, DateSortToggle } from "../../components/chrome/DateSortToggle";
import { FootActions } from "../../components/chrome/FootActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { NoteAlert } from "../../components/feedback/NoteAlert";
import { FILLS_PHONE, useHoldsPhoneFoot, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { parseShipmentId } from "../custom-shipment-pick";
import { ParcelFacts } from "../../features/customShipment/ParcelFacts";
import { ParcelLines } from "../../features/customShipment/ParcelLines";
import { ParcelTitleRow } from "../../features/customShipment/ParcelTitleRow";
import { ReferencePills } from "../../components/chrome/CopyPill";

type SectionKey = "products" | "delivery" | "info" | "tags" | "note" | "timeline";

// The page's sections, in order — the goods first, then where they go, whose they are, their tags, the team's note, and
// how the parcel got here. Each is its own, as the warehouse's restock page has them.
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "customShipment.detail.lines", icon: Package },
  { key: "delivery", titleKey: "customShipment.detail.parcel", icon: Truck },
  { key: "info", titleKey: "customShipment.detail.info", icon: Info },
  { key: "tags", titleKey: "customShipment.tags.title", icon: Tags },
  { key: "note", titleKey: "customShipment.detail.note", icon: NotebookText },
  { key: "timeline", titleKey: "customShipment.timeline.title", icon: History },
];
const KEYS = SECTIONS.map((section) => section.key);
// Beside the goods where there is room: the parcel, its info and its tags.
const SIDE_KEYS: SectionKey[] = ["delivery", "info", "tags"];
const MAIN_KEYS = KEYS.filter((key) => !SIDE_KEYS.includes(key));
// On a phone these lie on the page; the others are in a card (a-phone-detail-pages-sections-are-not-cards).
// (the Tag tab draws its own, its buttons outside it at the foot).
const ON_THE_PAGE: SectionKey[] = ["products", "delivery", "info", "tags"];
const domId = (key: SectionKey) => `custom-shipment-section-${key}`;
const tabTestId = (key: SectionKey) => `custom-shipment-detail-tab-${key}`;

const PRODUCTS_FLOOR_PX = 582;

// CustomShipmentWarehouseDetailPage — one outbound parcel as its WAREHOUSE reads it, in the transfer's warehouse page's
// shape:
//
//   ┌ Barang     ┐  ←  Paket #801  [Diminta] [Sampel]                    [Ambil] [Barang Tidak Ketemu]
//   │ Paket      │     Resi JNE7788990011 ⧉
//   │ Info       │  ┌ Barang ── the lines, their racks ───────────┐  ┌ Paket ── penerima · kurir · ongkir ┐
//   │ Tag        │  ┌ Catatan ── the team's note ────────────────┐  ┌ Info ─── pemilik · jenis · dibuat ─┐
//   │ Catatan    │  ┌ Riwayat ───────────────────────────────────┐  ┌ Tag ───────────────────────────────┐
//   └ Riwayat    ┘
//
// Each section is the page's own card (DetailSection) and its content is bare — the goods as the transfer page's lines
// (ParcelLines), the parcel as its facts (ParcelFacts), the trail's steps. On a phone the sections are tabs, one shown
// at a time, and Info is part of Paket: Barang and Paket lie on the page (a-phone-detail-pages-sections-are-not-cards), Riwayat is in a card. The header carries the warehouse's next act: Diminta → Ambil
// (the pick list, pages/custom-shipment-pick) and Barang Tidak Ketemu; Diambil → Serahkan ke Kurir. No seller money
// (a-warehouse-sees-no-seller-money).
export function CustomShipmentWarehouseDetailPage() {
  const { t } = useTranslation();
  const { shipmentId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  const [handing, setHanding] = useState(false);

  const id = parseShipmentId(shipmentId);
  const warehouse = current?.teamType === TeamType.WAREHOUSE;
  const query = useCustomShipmentPick({ warehouseId: warehouse ? current?.teamId : undefined, id });
  const shipment = query.data?.shipment ?? null;
  const picks = query.data?.picks ?? [];
  const tagsApi = useCustomShipmentTags(shipment ?? undefined);
  usePageTitle({ record: warehouse && shipment && !query.isError ? `#${shipment.id.toString()}` : undefined });

  const [tab, setTab] = useState<SectionKey>("products");
  // The trail's date order — the newest first until its toggle turns it over (owner, 2026-12-21).
  const [trailOrder, setTrailOrder] = useState<DateOrder>("newest");
  const [missingOpen, setMissingOpen] = useState(false);
  // No tab bar on a phone, on any of its tabs (a-phone-detail-page-has-no-tab-bar).
  useHoldsPhoneFoot(isMobile);
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(PRODUCTS_FLOOR_PX);
  const stick = useStickyTitle(shipment !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(shipment !== null && !isMobile, stick.bar, KEYS, domId, wide ? MAIN_KEYS : undefined);

  const backTo = cameFrom(location) ?? CUSTOM_SHIPMENTS_PATH;
  const back = () => navigate(backTo);

  if (!current || !warehouse) {
    return (
      <Text color="fg.muted" data-testid="custom-shipment-wrong-team">
        {t("customShipment.warehouseOnly")}
      </Text>
    );
  }

  if (id > 0n && query.isPending) {
    return <ListSkeleton heading rows={3} testId="custom-shipment-loading" />;
  }

  if (query.isError || !shipment) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="custom-shipment-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("customShipment.detail.backToQueue")}
        </Button>
        <Text color="error.fg" data-testid={query.isError ? "custom-shipment-error" : "custom-shipment-not-found"}>
          {query.isError ? rpcError(query.error) : t("customShipment.detail.notFound")}
        </Text>
      </Stack>
    );
  }

  const writable = canWrite(current);
  const compact = (stuck: boolean) => stuck || isMobile;

  const acts = (stuck: boolean) => (
    <Flex align="center" gap="2" flexShrink={0}>
      {writable && shipment.status === "REQUESTED" && (
        <Button
          colorPalette="brand"
          size={compact(stuck) ? "xs" : undefined}
          data-testid={stuck ? undefined : "custom-shipment-pick-open"}
          onClick={() => navigate(customShipmentPickPath([shipment.id]), { state: fromHere(location) })}
        >
          <Icon as={ClipboardList} boxSize="4" />
          {t("customShipment.actions.pick")}
        </Button>
      )}
      {writable && shipment.status === "PICKED" && (
        <Button
          colorPalette="brand"
          size={compact(stuck) ? "xs" : undefined}
          data-testid={stuck ? undefined : "custom-shipment-handover-open"}
          onClick={() => setHanding(true)}
        >
          <Icon as={Truck} boxSize="4" />
          {t(compact(stuck) ? "customShipment.actions.handoverShort" : "customShipment.actions.handover")}
        </Button>
      )}
      {!stuck && <GoodsMissingAction shipment={shipment} picks={picks} variant={isMobile ? "icon" : "button"} />}
    </Flex>
  );

  const titleRow = (stuck: boolean) => (
    <ParcelTitleRow
      stuck={stuck}
      shipment={shipment}
      onBack={back}
      titleRef={stick.title}
      // Two badges sit beside the title, a phone's too (a-phone-titles-badges-sit-beside-it).
      badgesUnder={false}
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "custom-shipment-detail-status"}>
            <CustomShipmentStatusBadge status={shipment.status} />
          </Box>
          <CustomShipmentKindBadge kind={shipment.kind} />
        </>
      }
      // A phone's acts are at the foot of the screen, on the Barang tab.
      actions={isMobile ? null : acts(stuck)}
    />
  );

  // The racks are read while the parcel is still in the warehouse; once handed over the goods are gone from them.
  const showPicks = shipment.status === "REQUESTED" || shipment.status === "PICKED";
  const trail = <CustomShipmentTimeline shipment={shipment} side="warehouse" bare order={trailOrder} />;
  const trailSort = <DateSortToggle order={trailOrder} onChange={setTrailOrder} testId="custom-shipment-timeline-sort" />;
  // Each part is bare — the page's Section is its card (never a card inside a card).
  const content: Record<SectionKey, ReactNode> = {
    products: (
      <ParcelLines
        shipment={shipment}
        picks={picks}
        teamId={current.teamId}
        showPicks={showPicks}
        // ON A PHONE THE TEAM'S NOTE IS READ HERE, under the summary and over the lines — one note nobody adds to needs
        // no tab of its own (a-single-note-is-a-grey-alert-over-the-lines).
        underStats={
          isMobile && shipment.note ? (
            <NoteAlert title={t("customShipment.detail.noteFromTeam")} testId="custom-shipment-pick-note">
              {shipment.note}
            </NoteAlert>
          ) : undefined
        }
      />
    ),
    // On a phone Paket holds the info too — one tab for both.
    delivery: <ParcelFacts shipment={shipment} side="warehouse" part={isMobile ? "all" : "parcel"} narrow={wide} asList={isMobile} />,
    info: <ParcelFacts shipment={shipment} side="warehouse" part="info" narrow={wide} asList={isMobile} />,
    tags: <CustomShipmentTagsBox parcelId={shipment.id} tags={shipment.tags} api={tagsApi} fill={isMobile} />,
    // The selling team's note for whoever packs it — read whole; none says so.
    note: shipment.note ? (
      <Text whiteSpace="pre-wrap" wordBreak="break-word" data-testid="custom-shipment-pick-note">
        {shipment.note}
      </Text>
    ) : (
      <SectionEmpty>{t("customShipment.detail.noNote")}</SectionEmpty>
    ),
    timeline: trail,
  };
  // A phone has no Info tab — it is in Paket — and no Catatan tab: the note is on Barang.
  const navSections = SECTIONS.filter(({ key }) => !(isMobile && (key === "info" || key === "note"))).map(({ key, titleKey, icon }) => ({
    key,
    label: t(titleKey),
    icon,
  }));
  const notice = <GoodsMissingNotice shipment={shipment} side="warehouse" />;
  const dialog = handing && <HandoverDialog shipment={shipment} onClose={() => setHanding(false)} />;

  const strip = (
    <ProductStickyStrip prefix="custom-shipment-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );

  if (isMobile) {
    return (
      <Flex {...FILLS_PHONE} direction="column" flex="1" minW="0" layerStyle="phoneText" animationStyle="enter" data-testid="custom-shipment-warehouse-page">
        {strip}
        <Stack gap="section" flex="1" minW="0">
          <Stack gap="3" minW="0">
            {titleRow(false)}
            {/* The resi as a pill under the title (a-detail-shows-its-references-as-pills). */}
            <ReferencePills resi={shipment.resi} resiTestId="custom-shipment-resi" />
          </Stack>
          {notice}
          <SectionNav
            compact
            wrap
            select
            sections={navSections}
            ariaLabel={t("customShipment.detail.title", { id: shipment.id.toString() })}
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
            {/* THE DATE ORDER over the tab's card, under the tabs (owner, 2026-12-21). */}
            {tab === "timeline" && (
              <Flex justify="flex-end" pb="card">
                {trailSort}
              </Flex>
            )}
            {ON_THE_PAGE.includes(tab) ? (
              content[tab]
            ) : (
              <Card.Root>
                <Card.Body>{content[tab]}</Card.Body>
              </Card.Root>
            )}
          </Box>
          {/* THE ACTS, AT THE FOOT, ON BARANG ONLY (a-phone-pages-main-act-is-the-big-button-at-the-foot) — the next step
              the big button, Barang Tidak Ketemu its icon beside it. */}
          {tab === "products" && writable && (
            <FootActions
              menuLabel={t("customShipment.actions.menu")}
              testId="custom-shipment-detail-foot"
              actions={[
                shipment.status === "REQUESTED" && {
                  id: "pick",
                  label: t("customShipment.actions.pick"),
                  icon: ClipboardList,
                  primary: true,
                  testId: "custom-shipment-pick-open",
                  onClick: () => navigate(customShipmentPickPath([shipment.id]), { state: fromHere(location) }),
                },
                shipment.status === "PICKED" && {
                  id: "handover",
                  label: t("customShipment.actions.handover"),
                  icon: Truck,
                  primary: true,
                  testId: "custom-shipment-handover-open",
                  onClick: () => setHanding(true),
                },
                shipment.status === "REQUESTED" && {
                  id: "goods-missing",
                  label: t("customShipment.goodsMissing.action"),
                  icon: PackageX,
                  testId: "custom-shipment-goods-missing-open",
                  onClick: () => setMissingOpen(true),
                },
              ]}
            />
          )}
        </Stack>
        {dialog}
        {missingOpen && <GoodsMissingDialog shipment={shipment} picks={picks} onClose={() => setMissingOpen(false)} />}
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

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="custom-shipment-warehouse-page"
      style={{ ["--detail-header-h" as string]: `${stick.height}px` }}
    >
      {strip}

      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
          <SectionNav
            sections={navSections}
            ariaLabel={t("customShipment.detail.title", { id: shipment.id.toString() })}
            active={active}
            onSelect={scrollTo}
          />
        </Box>

        <Stack ref={areaRef} gap="section" minW="0" w="full">
          <Stack gap="3" minW="0">
            {titleRow(false)}
            {/* The resi as a pill under the title (a-detail-shows-its-references-as-pills). */}
            <ReferencePills resi={shipment.resi} resiTestId="custom-shipment-resi" />
          </Stack>
          {notice}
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
      {dialog}
    </Stack>
  );
}
