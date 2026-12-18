import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Badge, Box, Button, Flex, Grid, HStack, Heading, Icon, IconButton, Image, Span, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { Code, ConnectError } from "@connectrpc/connect";
import { ArrowLeft, ArrowRightLeft, ClipboardCheck, FileText, History, Package, Pencil } from "lucide-react";

import { rpcError } from "../../api/clients";
import { Fact, Section } from "../../components/chrome/DetailSection";
import { HeaderActions } from "../../components/chrome/HeaderActions";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ImagePreview } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { AdjustStockDialog } from "../../features/stock/AdjustStockDialog";
import { MoveRackDialog } from "../../features/stock/MoveRackDialog";
import { RackFormDialog } from "../../features/stock/RackFormDialog";
import { useStockRack } from "../../features/stock/queries";
import { isWarehouseAdmin } from "../../features/stock/warehouseAdmin";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { formatUnixDate } from "../../lib/datetime";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { HistorySection } from "./components/HistorySection";
import { ShelfSection } from "./components/ShelfSection";

type SectionKey = "shelf" | "info" | "history";
const SECTIONS: SectionKey[] = ["shelf", "info", "history"];
// Info stands beside the rest on a wide screen, so scrolling never lights it there.
const MAIN_SECTIONS = SECTIONS.filter((key) => key !== "info");
const ICON = { shelf: Package, info: FileText, history: History };
// The desktop nav row's height in px — what a jump has to clear besides the title bar.
const NAV_ROW = 48;
const domId = (key: SectionKey) => `stock-rack-section-${key}`;

// StockRackDetailPage — one rack of stock_thoni (docs/business/stock_thoni/rack_flow.md), in the look of the existing rack
// page (tampilan-ikut-layar-yang-ada). It answers the person standing at the shelf: what should be here, and why so many.
//
//   ←  A-01                              [Sesuaikan] [⇄ Pindahkan] [✎ Ubah]
//   [120 baik] [3 rusak] [123 total] [5 produk]      each saying what it counts; good leads, broken is red once there is any
//   (Isi Rak)(Info)(Riwayat)
//   ┌ Isi Rak ── Produk · Tim · Baik · Rusak · Masuk terlama ┐  ┌ Info ── gambar · dibuat ┐
//   │   ⌄ 12 Okt · JX123 · 50 baik                           │
//   ┌ Riwayat ── (Semua)(Penempatan)(Pindah Rak)(Penyesuaian) ┐
//
// The section nav is a ROW on a desktop too, not a column at the left (owner: *"navigasi yang ini di bikin inline saja"*).
// It sticks under the title bar, so a jump is always in reach; on a phone it is the strip every detail page has.
//
// Units only, no price and no supplier: the goods are the selling teams', and the warehouse reads the box. Every member
// opens it; adjusting and renaming stay the admin's, as on the racks list.
export function StockRackDetailPage() {
  const { rackId } = useParams();

  // Another rack is another page: its search, its opened rows and its pages start over.
  return <RackPage key={rackId} rackId={rackId && /^\d+$/.test(rackId) ? BigInt(rackId) : 0n} />;
}

function RackPage({ rackId }: { rackId: bigint }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { current } = useTeam();
  const isMobile = useIsMobile();
  const backTo = cameFrom(useLocation()) ?? "/stock/racks";

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const query = useStockRack(isWarehouse ? current?.teamId : undefined, rackId);
  const rack = query.data?.rack;
  const [dialog, setDialog] = useState<"adjust" | "move" | "edit" | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);

  usePageTitle({ record: rack?.name });

  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(rack !== undefined, isMobile);
  const navRow = useRef<HTMLDivElement>(null);
  const { active, scrollTo } = useScrollSpy(rack !== undefined, isMobile ? stick.bar : navRow, SECTIONS, domId, wide ? MAIN_SECTIONS : undefined);

  if (!current || !isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("stock.racks.title")}</Heading>
        <Text color="fg.muted" data-testid="rack-warehouse-only">
          {t("stock.racks.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  if (query.isPending && rackId !== 0n) {
    return <ListSkeleton heading rows={3} testId="rack-detail-loading" />;
  }

  const backButton = (testId: string) => (
    <IconButton
      size="sm"
      variant="ghost"
      flexShrink={0}
      aria-label={t("stock.rackDetail.back")}
      title={t("stock.rackDetail.back")}
      data-testid={testId}
      onClick={() => navigate(backTo)}
    >
      <Icon as={ArrowLeft} boxSize="4" />
    </IconButton>
  );

  if (!rack) {
    const unknown = !query.isError || ConnectError.from(query.error).code === Code.NotFound;

    return (
      <HStack gap="2">
        {backButton("rack-detail-back")}
        <Text color="error.fg" data-testid="rack-detail-error">
          {unknown ? t("stock.rackDetail.notFound") : rpcError(query.error)}
        </Text>
      </HStack>
    );
  }

  const isEmpty = rack.skuSum === 0n;
  const isAdmin = isWarehouseAdmin(current.role);

  // The racks list's three acts, under its rules (aksi-rak-tiga-tombol-sebaris): always three, greyed when not allowed.
  const actions = (suffix = "") => (
    <HeaderActions
      menuLabel={t("stock.racks.table.actions")}
      menuTestId={`rack-detail-actions${suffix}`}
      actions={
        canWrite(current)
          ? [
              {
                id: "adjust",
                label: t("inventory.adjust"),
                icon: ClipboardCheck,
                disabled: !isAdmin,
                testId: `rack-detail-adjust${suffix}`,
                onClick: () => setDialog("adjust"),
              },
              {
                id: "move",
                label: t("inventory.move"),
                icon: ArrowRightLeft,
                disabled: isEmpty,
                testId: `rack-detail-move${suffix}`,
                onClick: () => setDialog("move"),
              },
              {
                id: "edit",
                label: t("racks.editAction"),
                icon: Pencil,
                disabled: !isAdmin,
                testId: `rack-detail-edit${suffix}`,
                onClick: () => setDialog("edit"),
              },
            ]
          : []
      }
    />
  );

  // Drawn twice: the page's title, and the bar that sticks once it has scrolled away.
  const titleRow = (stuck: boolean) => (
    <Flex ref={stuck ? undefined : stick.title} align="center" gap={{ base: "2", md: stuck ? "2" : "card" }} minW="0">
      {backButton(stuck ? "rack-detail-sticky-back" : "rack-detail-back")}
      <HStack gap="2" flex="1" minW="0">
        <Heading size={stuck ? "md" : "lg"} truncate data-testid={stuck ? undefined : "rack-detail-name"}>
          {rack.name}
        </Heading>
        {isEmpty && (
          <Badge colorPalette="gray" flexShrink={0}>
            {t("stock.racks.emptyBadge")}
          </Badge>
        )}
      </HStack>
      {actions(stuck ? "-sticky" : "")}
    </Flex>
  );

  const nav = (
    <SectionNav
      compact
      sections={SECTIONS.map((key) => ({ key, label: t(`stock.rackDetail.section.${key}`), icon: ICON[key] }))}
      ariaLabel={t("stock.rackDetail.navLabel")}
      active={active}
      onSelect={scrollTo}
    />
  );
  const sectionProps = (key: SectionKey) => ({
    id: domId(key),
    icon: ICON[key],
    title: t(`stock.rackDetail.section.${key}`),
    testId: `rack-detail-${key}`,
  });

  const figure = (key: "good" | "broken" | "total" | "skuCount", value: bigint) => (
    <SummaryCard
      label={t(`stock.rackDetail.figures.${key}`)}
      value={
        <Span color={key === "broken" && value > 0n ? "error.fg" : undefined} data-testid={`rack-figure-${key}`}>
          {value.toLocaleString("id-ID")}
        </Span>
      }
      note={t(`stock.rackDetail.figures.${key}Note`)}
      noteLines={2}
      // the-figure-sought-leads-and-each-says-what-it-counts
      emphasis={key === "good"}
      testId={`rack-figure-card-${key}`}
    />
  );

  const info = (
    <Section {...sectionProps("info")}>
      <Stack gap="card">
        <Fact label={t("stock.racks.form.image")}>
          {rack.imageUrl && (
            <Button
              variant="plain"
              p="0"
              h="auto"
              minW="auto"
              borderWidth="0"
              cursor="zoom-in"
              aria-label={t("productListItem.viewImage", { name: rack.name })}
              data-testid="rack-detail-photo"
              onClick={() => setPhotoOpen(true)}
            >
              <Image src={rack.imageUrl} alt={rack.name} maxH="48" borderRadius="md" objectFit="cover" />
            </Button>
          )}
        </Fact>
        <Fact label={t("stock.racks.table.createdAt")}>
          {rack.createdAt ? formatUnixDate(rack.createdAt.seconds) : undefined}
        </Fact>
      </Stack>
    </Section>
  );

  const from = { rack: { id: rack.id, name: rack.name } };
  const onOpenChange = (open: boolean) => {
    if (!open) setDialog(null);
  };

  return (
    <Stack
      gap="section"
      animationStyle="enter"
      data-testid="rack-detail-page"
      style={{ ["--detail-header-h" as string]: `${stick.height + (isMobile ? 0 : NAV_ROW)}px` }}
    >
      <ProductStickyStrip
        prefix="rack-detail"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={isMobile}
        chips={nav}
      >
        {titleRow(true)}
      </ProductStickyStrip>

      {titleRow(false)}
      <SummaryStrip testId="rack-figures">
        {figure("good", query.data?.good ?? 0n)}
        {figure("broken", query.data?.broken ?? 0n)}
        {figure("total", rack.skuSum)}
        {figure("skuCount", rack.skuCount)}
      </SummaryStrip>

      {!isMobile && (
        <Box ref={navRow} position="sticky" top={`${stick.height}px`} zIndex={9} bg="bg" h={`${NAV_ROW}px`} pt="2.5" data-testid="rack-detail-nav">
          {nav}
        </Box>
      )}

      <Grid templateColumns={wide ? "minmax(0, 1fr) 16rem" : "minmax(0, 1fr)"} gap="section" alignItems="start" minW="0">
        <Stack gap="section" minW="0">
          <Section {...sectionProps("shelf")}>
            <ShelfSection warehouseId={current.teamId} rackId={rack.id} />
          </Section>
          {!wide && info}
          <Section {...sectionProps("history")}>
            <HistorySection warehouseId={current.teamId} rackId={rack.id} />
          </Section>
        </Stack>
        {wide && info}
      </Grid>

      <ImagePreview
        target={photoOpen && rack.imageUrl ? { src: rack.imageUrl, title: rack.name } : null}
        onClose={() => setPhotoOpen(false)}
      />
      {dialog === "adjust" && <AdjustStockDialog warehouseId={current.teamId} from={from} open onOpenChange={onOpenChange} />}
      {dialog === "move" && <MoveRackDialog warehouseId={current.teamId} from={from} open onOpenChange={onOpenChange} />}
      {dialog === "edit" && <RackFormDialog warehouseId={current.teamId} rack={rack} open onOpenChange={onOpenChange} />}
    </Stack>
  );
}
