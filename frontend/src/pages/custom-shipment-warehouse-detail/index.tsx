import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Box, Button, Card, Flex, Grid, Icon, Stack, Text } from "@chakra-ui/react";
import type { LucideIcon } from "lucide-react";
import { ArrowLeft, ClipboardList, History, Package, StickyNote, Truck } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { CUSTOM_SHIPMENTS_PATH } from "../../features/customShipment/customShipments";
import { customShipmentPickPath } from "../../features/customShipment/customShipmentPick";
import { useCustomShipmentPick } from "../../features/customShipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge } from "../../features/customShipment/CustomShipmentBadges";
import { LinesCard, ParcelCard } from "../../features/customShipment/CustomShipmentCards";
import { CustomShipmentTimeline } from "../../features/customShipment/CustomShipmentTimeline";
import { HandoverDialog } from "../../features/customShipment/HandoverDialog";
import { GoodsMissingAction, GoodsMissingNotice } from "../../features/customShipment/GoodsMissing";
import { CustomShipmentTagsBox } from "../../features/customShipment/tags/CustomShipmentTagsBox";
import { useCustomShipmentTags } from "../../features/customShipment/tags/tagQueries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { FILLS_PHONE, useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom, fromHere } from "../../lib/cameFrom";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { parseShipmentId } from "../custom-shipment-pick";
import { ParcelTitleRow } from "./components/ParcelTitleRow";

type SectionKey = "products" | "delivery" | "timeline";

// The page's sections, in order — the goods first, then where they go, then how the parcel got here.
const SECTIONS: { key: SectionKey; titleKey: string; icon: LucideIcon }[] = [
  { key: "products", titleKey: "customShipment.detail.lines", icon: Package },
  { key: "delivery", titleKey: "customShipment.detail.parcel", icon: Truck },
  { key: "timeline", titleKey: "customShipment.timeline.title", icon: History },
];
const KEYS = SECTIONS.map((section) => section.key);
const MAIN_KEYS = KEYS.filter((key) => key !== "delivery");
const domId = (key: SectionKey) => `custom-shipment-section-${key}`;
const tabTestId = (key: SectionKey) => `custom-shipment-detail-tab-${key}`;

const PRODUCTS_FLOOR_PX = 582;

// CustomShipmentWarehouseDetailPage — one outbound parcel as its WAREHOUSE reads it, in the transfer's warehouse page's
// shape:
//
//   ┌ Barang     ┐  ←  Paket #801  [Diminta] [Sampel]                    [Ambil] [Barang Tidak Ketemu]
//   │ Paket      │     Resi JNE7788990011 ⧉
//   └ Riwayat    ┘  ┌ Barang ── the lines, their racks ───────────┐  ┌ Paket ── penerima · kurir · ongkir ┐
//                   ┌ Riwayat ───────────────────────────────────┐
//
// On a phone the sections are tabs, one shown at a time. The header carries the warehouse's next act: Diminta → Ambil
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
      badgesUnder={isMobile}
      badges={
        <>
          <Box flexShrink={0} data-testid={stuck ? undefined : "custom-shipment-detail-status"}>
            <CustomShipmentStatusBadge status={shipment.status} />
          </Box>
          <CustomShipmentKindBadge kind={shipment.kind} />
        </>
      }
      actions={acts(stuck)}
    />
  );

  const note = shipment.note && (
    <Card.Root borderColor="warning.emphasized" borderWidth="1px" data-testid="custom-shipment-pick-note">
      <Card.Body>
        <Flex align="center" gap="2" mb="2">
          <Icon as={StickyNote} boxSize="4" color="warning.fg" />
          <Text fontSize="sm" fontWeight="medium" color="fg.muted">
            {t("customShipment.detail.noteFromTeam")}
          </Text>
        </Flex>
        <Text fontSize="sm" whiteSpace="pre-wrap">
          {shipment.note}
        </Text>
      </Card.Body>
    </Card.Root>
  );

  // Each part draws its own card (never a card inside a card) — the page only places them.
  const content: Record<SectionKey, ReactNode> = {
    products: (
      <Stack gap="section" minW="0">
        {note}
        <LinesCard shipment={shipment} showValue={false} picks={picks} />
      </Stack>
    ),
    delivery: (
      <ParcelCard
        shipment={shipment}
        side="warehouse"
        tags={<CustomShipmentTagsBox parcelId={shipment.id} tags={shipment.tags} api={tagsApi} />}
      />
    ),
    timeline: <CustomShipmentTimeline shipment={shipment} side="warehouse" />,
  };
  const navSections = SECTIONS.map(({ key, titleKey, icon }) => ({ key, label: t(titleKey), icon }));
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
          {titleRow(false)}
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
          <Box key={tab} id={domId(tab)} role="tabpanel" aria-labelledby={tabTestId(tab)} minW="0" animationStyle="swap">
            {content[tab]}
          </Box>
        </Stack>
        {dialog}
      </Flex>
    );
  }

  const section = (key: SectionKey) => (
    <Box id={domId(key)} minW="0" data-testid={`custom-shipment-detail-${key}`}>
      {content[key]}
    </Box>
  );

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
          {titleRow(false)}
          {notice}
          <Grid templateColumns={wide ? `minmax(0, 1fr) ${SIDE_COLUMN}` : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
            <Stack gap="section" minW="0">
              {section("products")}
              {!wide && section("delivery")}
              {section("timeline")}
            </Stack>
            {wide && section("delivery")}
          </Grid>
        </Stack>
      </Grid>
      {dialog}
    </Stack>
  );
}
