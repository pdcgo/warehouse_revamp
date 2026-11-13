import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Grid, Heading, Icon, SimpleGrid, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockStatus, type Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useStockRestock } from "../../features/stock/queries";
import { ExtraFee } from "../../features/stock/ExtraFee";
import { ReceiptPhoto } from "../../features/restock/ReceiptPhoto";
import { RestockActions } from "../../features/stock/RestockActions";
import { RestockLines } from "../../features/stock/RestockLines";
import { RestockStatusBadge } from "../../features/stock/RestockStatusBadge";
import { RestockTimeline } from "../../features/stock/RestockTimeline";
import { RestockTitleRow } from "../../features/stock/RestockTitleRow";
import { type RestockSectionKey, restockSection, restockSectionDomId } from "../../features/restock/sections";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { Fact, Section } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTime } from "../../lib/datetime";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { WAREHOUSE_DETAIL_PENDING } from "./pending";

// The box first, then where it came from. No Pembayaran: the warehouse reads the box, not the purchase.
const WAREHOUSE_ORDER: RestockSectionKey[] = ["products", "delivery", "note", "timeline"];

const parseId = (raw: string | undefined) => (raw && /^\d+$/.test(raw) ? BigInt(raw) : 0n);
const unix = (ts?: { seconds: bigint }) => ts?.seconds ?? 0n;

// StockRestockWarehouseDetailPage — ONE stock_thoni restock AS THE RECEIVING WAREHOUSE SEES IT (restock_flow.md), in the
// look of the warehouse's restock page (tampilan-ikut-layar-yang-ada):
//
//   ┌ Produk  ┐   ←  JNE0012345678 ⧉  [On the way]                                     [⊡ Mark Arrived]
//   │ Kiriman │   ┌ Produk ── the lines and, once received, where each went ┐   ┌ Kiriman ── From · Courier · Extra fee ┐
//   │ Catatan │   ┌ Catatan ── the team's note, read                       ┐
//   └ Riwayat ┘   ┌ Riwayat                                                ┐
//
// The warehouse's two acts are the title row's: Mark Arrived while on its way (Tandai Tiba, an optional extra courier
// fee), Place on Racks once arrived (Penempatan Rak, its own page). The goods' price and the team's total are not here.
export function StockRestockWarehouseDetailPage() {
  const { t } = useTranslation();
  const { txId: raw } = useParams();
  const navigate = useNavigate();
  const { current } = useTeam();
  const isMobile = useIsMobile();

  const txId = parseId(raw);
  const teamId = current?.teamId;
  const query = useStockRestock(teamId, txId);
  const restock = query.data?.restock ?? null;
  const error = txId === 0n ? t("stock.restockDetail.notFound") : query.isError ? rpcError(query.error) : "";

  const teams = useTeamsByIds({ ids: restock ? [restock.teamId] : [] }).data ?? {};
  const courier = useShipmentChannelsByIds(restock ? [restock.shippingId] : []).data;

  const keys = WAREHOUSE_ORDER;
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(restock !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    restock !== null,
    stick.bar,
    keys,
    restockSectionDomId,
    wide ? keys.filter((key) => key !== "delivery") : undefined,
  );
  const navSections = keys.map((key) => {
    const entry = restockSection(key);
    return { key, label: t(entry.titleKey), icon: entry.icon };
  });

  const back = () => navigate("/stock/restock");

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("stock.restockDetail.title")}</Heading>
        <Text color="fg.muted">{t("stock.restockList.selectTeam")}</Text>
      </Stack>
    );
  }

  if (query.isPending && txId !== 0n) {
    return <ListSkeleton heading rows={3} testId="restock-detail-loading" />;
  }

  if (error || !restock || teamId === undefined) {
    return (
      <Stack gap="section">
        <Button size="xs" variant="ghost" alignSelf="flex-start" data-testid="restock-detail-back" onClick={back}>
          <Icon as={ArrowLeft} boxSize="4" />
          {t("stock.restockDetail.back")}
        </Button>
        <Text color="error.fg" data-testid="restock-detail-error">
          {error || t("stock.restockDetail.notFound")}
        </Text>
      </Stack>
    );
  }

  const r: Restock = restock;
  const approved = r.status === RestockStatus.APPROVED;
  const fromName = teams[r.teamId.toString()]?.name ?? t("stock.restockList.teamRef", { id: r.teamId.toString() });
  const proofMark = <NotImplemented list={WAREHOUSE_DETAIL_PENDING} id="proof" />;

  const titleRow = (stuck: boolean) => (
    <RestockTitleRow
      stuck={stuck}
      restock={r}
      withOrderId={false}
      onBack={back}
      titleRef={stick.title}
      badges={
        <Box flexShrink={0} data-testid={stuck ? undefined : "restock-detail-status"}>
          <RestockStatusBadge status={r.status} />
        </Box>
      }
      actions={
        stuck ? (
          <RestockActions side="warehouse" restock={r} teamId={teamId} variant="compact" proofMark={proofMark} idSuffix="-sticky" />
        ) : (
          <RestockActions
            side="warehouse"
            restock={r}
            teamId={teamId}
            variant={isMobile ? "compact" : "buttons"}
            proofMark={proofMark}
          />
        )
      }
    />
  );

  const section = (key: RestockSectionKey, children: ReactNode, testId: string, marks?: ReactNode) => {
    const entry = restockSection(key);
    return (
      <Section id={restockSectionDomId(key)} icon={entry.icon} title={t(entry.titleKey)} marks={marks} testId={testId}>
        {children}
      </Section>
    );
  };

  const products = section(
    "products",
    <RestockLines
      items={query.data?.items ?? []}
      placements={query.data?.placements ?? []}
      approved={approved}
      priced={false}
      teamId={teamId}
    />,
    "restock-detail-products",
  );

  // KIRIMAN — what finds the box at the door: who sent it, the courier, the extra fee THIS warehouse noted when it
  // arrived (billed to the team), and the dates of its steps. The receipt is the title.
  const delivery = section(
    "delivery",
    <SimpleGrid columns={wide ? 1 : { base: 1, sm: 2 }} gap="card">
      <Fact label={t("stock.restockDetail.facts.from")}>
        <Text as="span" data-testid="restock-detail-from">
          {fromName}
        </Text>
      </Fact>
      <Fact label={t("stock.restockDetail.facts.courier")}>
        <ShipmentChannelBadge channelId={r.shippingId} channel={courier?.get(r.shippingId.toString())} />
      </Fact>
      <Fact label={t("stock.restockDetail.facts.receiptPhoto")}>
        {/* The selling team's private document, shared with the warehouse at create — so BOTH sides open it through
            document_service's GetDownloadUrl (opensAs "owner"), a link minted on click. */}
        <ReceiptPhoto documentId={r.receiptImageUrl ?? ""} teamId={teamId} requestId={r.id} opensAs="owner" />
      </Fact>
      <Fact label={t("stock.restockDetail.facts.extraFee")}>
        {r.additionalShippingFee > 0n ? <ExtraFee restock={r} /> : undefined}
      </Fact>
      <Fact label={t("stock.restockDetail.facts.created")}>{formatUnixDateTime(unix(r.createdAt))}</Fact>
      <Fact label={t("stock.restockDetail.facts.arrived")}>
        {unix(r.arrivedAt) > 0n ? formatUnixDateTime(unix(r.arrivedAt)) : undefined}
      </Fact>
      <Fact label={t(r.status === RestockStatus.CANCELLED ? "stock.restockDetail.facts.cancelled" : "stock.restockDetail.facts.approved")}>
        {r.status === RestockStatus.CANCELLED
          ? formatUnixDateTime(unix(r.cancelledAt))
          : unix(r.approvedAt) > 0n
            ? formatUnixDateTime(unix(r.approvedAt))
            : undefined}
      </Fact>
    </SimpleGrid>,
    "restock-detail-info",
  );

  const note = section(
    "note",
    r.notes ? (
      <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid="restock-detail-notes">
        {r.notes}
      </Text>
    ) : (
      <Text fontSize="sm" color="fg.muted" data-testid="restock-detail-notes">
        {t("stock.restockDetail.noNotes")}
      </Text>
    ),
    "restock-detail-note-section",
  );

  const timeline = section("timeline", <RestockTimeline logs={query.data?.logs ?? []} status={r.status} />, "restock-detail-timeline-section");

  return (
    <Stack gap="section" animationStyle="enter" data-testid="restock-detail-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      <NotImplementedSummary list={WAREHOUSE_DETAIL_PENDING} />

      <ProductStickyStrip
        prefix="restock-detail"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={isMobile}
        chips={<SectionNav compact sections={navSections} ariaLabel={t("stock.restockDetail.navLabel")} active={active} onSelect={scrollTo} />}
      >
        {titleRow(true)}
      </ProductStickyStrip>

      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)">
            <SectionNav sections={navSections} ariaLabel={t("stock.restockDetail.navLabel")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        {wide ? (
          <Stack gap="section" minW="0" w="full">
            {titleRow(false)}
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              <Stack gap="section" minW="0">
                {products}
                {note}
                {timeline}
              </Stack>
              <Stack gap="section" minW="0">
                {delivery}
              </Stack>
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" minW="0" w="full">
            {titleRow(false)}
            {products}
            {delivery}
            {note}
            {timeline}
          </Stack>
        )}
      </Grid>
    </Stack>
  );
}
