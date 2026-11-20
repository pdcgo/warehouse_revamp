import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useParams } from "react-router-dom";
import { Box, Button, Flex, Grid, Heading, Icon, Separator, SimpleGrid, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { ArrowLeft } from "lucide-react";

import { rpcError } from "../../api/clients";
import { RestockStatus, type Restock } from "../../gen/warehouse/stock/v1/restock_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeamsByIds } from "../../features/teams/queries";
import { useShipmentChannelsByIds } from "../../features/shipment/queries";
import { useFinancialAccountsByIds } from "../../features/financialAccount/queries";
import { useStockRestock } from "../../features/stock/queries";
import { ExtraFee } from "../../features/stock/ExtraFee";
import { ReceiptPhoto } from "../../features/restock/ReceiptPhoto";
import { RestockActions } from "../../features/stock/RestockActions";
import { RestockLines } from "../../features/stock/RestockLines";
import { RestockStatusBadge } from "../../features/stock/RestockStatusBadge";
import { RestockTimeline } from "../../features/stock/RestockTimeline";
import { RestockTitleRow } from "../../features/stock/RestockTitleRow";
import { type RestockSectionKey, restockSection, restockSectionDomId } from "../../features/restock/sections";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { Fact, Section } from "../../components/chrome/DetailSection";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { formatUnixDateTime } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";

// The box, then the info about it — Kiriman over the money (the restock page's own order).
const SELLING_ORDER: RestockSectionKey[] = ["products", "delivery", "payment", "note", "timeline"];

const parseId = (raw: string | undefined) => (raw && /^\d+$/.test(raw) ? BigInt(raw) : 0n);
const unix = (ts?: { seconds: bigint }) => ts?.seconds ?? 0n;

// StockRestockSellingDetailPage — ONE stock_thoni restock AS THE SELLING TEAM SEES IT (restock_flow.md), in the look of
// the restock page (tampilan-ikut-layar-yang-ada): one page of sections, the nav on the left, the title row sticking
// once it scrolls away; on a phone the section chips stick and each line is a block.
//
//   ┌ Produk     ┐   ←  INV/2026/11/0042 ⧉  [On the way]                          [⊘ Cancel Restock]
//   │ Kiriman    │      Receipt JNE0012345678 ⧉
//   │ Pembayaran │   ┌ Produk ── the lines; once received, where they went and the frozen unit cost ┐  ┌ Kiriman    ┐
//   │ Catatan    │   ┌ Catatan ── the team's note, read only                                       ┐  ┌ Pembayaran ┐
//   └ Riwayat    ┘   ┌ Riwayat ── the status log                                                   ┐
//
// The ONE act here is the team's: Cancel, while the restock is still on its way (Catat Pembatalan).
export function StockRestockSellingDetailPage() {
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

  const warehouses = useTeamsByIds({ ids: restock ? [restock.warehouseId] : [] }).data ?? {};
  const courier = useShipmentChannelsByIds(restock ? [restock.shippingId] : []).data;
  // Only the team that paid can read its accounts — this one.
  const accounts = useFinancialAccountsByIds(teamId, restock ? [restock.paymentId] : []).data;

  const keys = SELLING_ORDER;
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(restock !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    restock !== null,
    stick.bar,
    keys,
    restockSectionDomId,
    wide ? keys.filter((key) => key !== "delivery" && key !== "payment") : undefined,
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
  const items = query.data?.items ?? [];
  const approved = r.status === RestockStatus.APPROVED;
  const warehouseName = warehouses[r.warehouseId.toString()]?.name ?? t("stock.restockList.teamRef", { id: r.warehouseId.toString() });
  const accountName = accounts?.get(r.paymentId.toString())?.name ?? t("stock.restockDetail.accountRef", { id: r.paymentId.toString() });

  const titleRow = (stuck: boolean) => (
    <RestockTitleRow
      stuck={stuck}
      restock={r}
      onBack={back}
      titleRef={stick.title}
      badges={
        <Box flexShrink={0} data-testid={stuck ? undefined : "restock-detail-status"}>
          <RestockStatusBadge status={r.status} />
        </Box>
      }
      actions={
        stuck ? (
          <RestockActions side="selling" restock={r} teamId={teamId} variant="compact" idSuffix="-sticky" />
        ) : (
          <RestockActions side="selling" restock={r} teamId={teamId} variant={isMobile ? "compact" : "buttons"} />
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
    <RestockLines items={items} placements={query.data?.placements ?? []} approved={approved} priced teamId={teamId} />,
    "restock-detail-products",
  );

  // KIRIMAN — where it is going and how: the warehouse, the courier, the extra fee the warehouse noted at the door
  // (billed to this team, outside the total), and the dates of its steps.
  const delivery = section(
    "delivery",
    <SimpleGrid columns={wide ? 1 : { base: 1, sm: 2 }} gap="card">
      <Fact label={t("stock.restockDetail.facts.destination")}>
        <Text as="span" data-testid="restock-detail-warehouse">
          {warehouseName}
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
        {r.additionalShippingFee > 0n ? <ExtraFee restock={r} teamId={teamId} /> : undefined}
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

  // PEMBAYARAN — a small receipt: which account paid, then goods + shipping = the total.
  const payment = section(
    "payment",
    <Stack gap="2" fontSize="sm">
      <Fact label={t("stock.restockDetail.facts.paidFrom")}>
        <Text as="span" data-testid="restock-detail-paid-from">
          {accountName}
        </Text>
      </Fact>
      <Separator />
      <MoneyLine label={t("stock.restockDetail.facts.goods")} value={r.itemsTotal} testId="restock-detail-goods" />
      <MoneyLine label={t("stock.restockDetail.facts.shipping")} value={r.shippingFee} testId="restock-detail-shipping" />
      <Separator />
      <Flex justify="space-between" gap="3" fontWeight="bold">
        <Text>{t("stock.restockDetail.facts.total")}</Text>
        <Text whiteSpace="nowrap" data-testid="restock-detail-total">
          {formatRupiah(r.itemsTotal + r.shippingFee)}
        </Text>
      </Flex>
    </Stack>,
    "restock-detail-payment",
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
                {payment}
              </Stack>
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" minW="0" w="full">
            {titleRow(false)}
            {products}
            {delivery}
            {payment}
            {note}
            {timeline}
          </Stack>
        )}
      </Grid>
    </Stack>
  );
}

function MoneyLine({ label, value, testId }: { label: string; value: bigint; testId: string }) {
  return (
    <Flex justify="space-between" gap="3">
      <Text color="fg.muted">{label}</Text>
      <Text whiteSpace="nowrap" data-testid={testId}>
        {formatRupiah(value)}
      </Text>
    </Flex>
  );
}
