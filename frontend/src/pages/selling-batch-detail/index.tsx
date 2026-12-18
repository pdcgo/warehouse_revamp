import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import {
  Badge,
  Box,
  Button,
  Card,
  Flex,
  Grid,
  Heading,
  Icon,
  Span,
  Stack,
  StackSeparator,
  Text,
  useBreakpointValue,
} from "@chakra-ui/react";
import { History, Tag } from "lucide-react";

import { rpcError } from "../../api/clients";
import { BatchOrigin, MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeams } from "../../features/teams/queries";
import { useActors } from "../../features/users/queries";
import { useOwnerBatch, useOwnerBatchHistory, useProductDetail } from "../../features/products/queries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { BatchTitleRow } from "../../features/inventory/BatchTitleRow";
import { BatchSource } from "../../features/inventory/BatchSource";
import { ExpiryCell } from "../../features/inventory/ExpiryCell";
import { MovementTable, type MovementRow } from "../../features/inventory/MovementTable";
import { LEDGER_KINDS, MovementKindSelect } from "../../features/inventory/MovementKindSelect";
import { CorrectPriceDialog } from "../../features/inventory/CorrectPriceDialog";
import { canCorrectPrice } from "../../features/inventory/priceChange";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { CompactActions } from "../../components/chrome/CompactActions";
import { Section } from "../../components/chrome/DetailSection";
import { GrowingPager, pagerStepsAside } from "../../components/chrome/GrowingPager";
import { InfoFact } from "../../components/chrome/InfoFact";
import { SectionNav } from "../../components/chrome/SectionNav";
import { ALL_DATES, DateRangePicker, resolveRange } from "../../components/datetime/DateRangePicker";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { ProductListItem } from "../../components/products/ProductListItem";
import { TeamItem } from "../../components/entity/TeamItem";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
import { formatUnixDateShort, formatUnixDateTimeShort } from "../../lib/datetime";
import { isExpiringSoon } from "../../lib/expiry";
import { formatRupiah } from "../../lib/money";
import { enterStep } from "../../lib/motion";
import { dateRangeCodec, enumCodec, useUrlState } from "../../lib/urlState";
import { personName } from "../../lib/users";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { SELLING_BATCH_DETAIL_PENDING } from "./pending";
import {
  SELLING_BATCH_MAIN_SECTIONS,
  SELLING_BATCH_SECTION_KEYS,
  type SellingBatchSectionKey,
  sellingBatchSection,
  sellingBatchSectionDomId,
} from "./sections";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

function parseId(raw: string | null | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}

// SellingBatchDetailPage is a SELLING team's page of one of its batches (owner: *"sesuaikan juga detailnya"*,
// the-selling-team-has-a-batch-list) — what its Batch list's row opens. The warehouse's batch page (BatchDetailPage) drawn
// for the team that OWNS the goods: the same heading, product card, lifecycle strip, Riwayat and Info, with what is the
// warehouse's left out — no Penempatan (the racks it was put on), no Sesuaikan Stok; the owner's act, Koreksi Harga, in
// the heading; and in the product card the WAREHOUSE holding it where the warehouse's page has the owner.
//
//   ┌ Riwayat ┐   ←  Batch #7003  [Restok] ⚠1                                         [🏷 Koreksi Harga]
//   └ Info    ┘   ┌─────────────────────────────────────────────────────────────────────────────────────┐
//                 │ [img] Minyak Goreng Sawit 2L — Satuan · SL-03-ANG-001   │ [GP] Gudang Pusat  Gudang  │
//                 └─────────────────────────────────────────────────────────────────────────────────────┘
//                 [Siap 24] [Tiba 24] [Rusak 0 ⚠2] [Hilang 0 ⚠2] [Terpakai 0 ⚠2]
//                 ┌ Riwayat ⚠3 ── (Tanggal) (Kegiatan) ──────────────┐   ┌ Info Batch ── Dari · Diterima oleh ┐
//                 └──────────────────────────────────────────────────┘   │ Tiba pada · Harga satuan · Kedaluwarsa │
export function SellingBatchDetailPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { batchId: raw } = useParams();
  const [params] = useSearchParams();
  const batchId = parseId(raw);
  const productId = parseId(params.get("product"));
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its filters; by a
  // link, the list.
  const backTo = cameFrom(useLocation()) ?? "/products/batches";
  const back = () => navigate(backTo);

  const teamId = current?.teamId;
  const query = useOwnerBatch({ teamId, productId, batchId });
  const batch = query.data?.batch ?? null;
  const productQuery = useProductDetail({ teamId, productId });
  const product = productQuery.data?.product ?? null;

  // The warehouse holding it — from the warehouse picker's own feed, as the list names its rows.
  const warehouses = useTeams({ teamType: TeamType.WAREHOUSE, page: 1, pageSize: 100, reference: true });
  const warehouse = batch ? warehouses.data?.teams.find((w) => w.id === batch.warehouseId) : undefined;
  const warehouseName = batch ? (warehouse?.name ?? `#${batch.warehouseId}`) : "";

  // Who took the delivery in — resolved best-effort; a dash when it could not be.
  const actors = useActors(batch ? [batch.acceptedBy] : []);
  const acceptedByName = batch && batch.acceptedBy > 0n ? personName(actors.data?.get(batch.acceptedBy.toString())) : "";

  const [correcting, setCorrecting] = useState(false);
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // RIWAYAT — filtered as the warehouse page's by a window and ONE kind, both on the server; its pages here, over the
  // batch's own rows (the read keeps them).
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(20);
  const [historyRange, setHistoryRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const { fromUnix, toUnix } = resolveRange(historyRange);
  const [historyKind, setHistoryKind] = useUrlState(
    "kind",
    MovementKind.UNSPECIFIED,
    enumCodec([MovementKind.UNSPECIFIED, ...LEDGER_KINDS]),
  );
  const historyQuery = useOwnerBatchHistory({
    teamId,
    productId,
    warehouseId: batch?.warehouseId ?? 0n,
    batchId,
    kind: historyKind,
    fromUnix,
    toUnix,
  });
  // OwnerMovement → the shared ledger's row shape, as the product page's Riwayat Stok maps it. No rack: this ledger has
  // no shelves in it.
  const historyRows = useMemo<MovementRow[]>(
    () =>
      (historyQuery.data?.movements ?? []).map((m) => ({
        id: m.id,
        createdAt: new Date(Number(m.createdAtUnix) * 1000).toISOString(),
        kind: m.kind,
        delta: m.delta,
        balance: m.balance,
        actorUserId: m.actorUserId,
        isOverride: m.isOverride,
        batchId: m.batchId,
        productId: m.productId,
        warehouseId: m.warehouseId,
        priceChange: m.priceChange,
        countCorrection: m.countCorrection,
        recipient: m.recipient,
      })),
    [historyQuery.data],
  );
  const historyTotal = historyRows.length;
  const historyShown = historyRows.slice((historyPage - 1) * historyPageSize, historyPage * historyPageSize);
  const historyPagerAside = pagerStepsAside({
    page: historyPage,
    total: historyTotal,
    pageSize: historyPageSize,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  const wide = useBreakpointValue({ base: false, xl: true }, { ssr: false }) ?? false;
  const stick = useStickyTitle(batch !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    batch !== null,
    stick.bar,
    SELLING_BATCH_SECTION_KEYS,
    sellingBatchSectionDomId,
    wide ? SELLING_BATCH_MAIN_SECTIONS : undefined,
  );
  const navSections = useMemo(
    () =>
      SELLING_BATCH_SECTION_KEYS.map((key) => ({
        key,
        label: t(sellingBatchSection(key).titleKey),
        icon: sellingBatchSection(key).icon,
      })),
    [t],
  );

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batchDetail.title")}</Heading>
        <Text color="fg.muted">{t("sellingBatches.selectTeam")}</Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared). With no product in the address there is
  // nothing to read — the batch is not found.
  if (query.isPending && productId > 0n && batchId > 0n) {
    return <ListSkeleton heading rows={3} testId="selling-batch-detail-loading" />;
  }

  if (query.isError || !batch) {
    return (
      <Stack gap="section">
        <BatchTitleRow
          stuck={false}
          title={t("batchDetail.title")}
          backLabel={t("batchDetail.back")}
          onBack={back}
          testIdPrefix="selling-batch-detail"
        />
        <Text
          color={query.isError ? "error.fg" : "fg.muted"}
          data-testid={query.isError ? "selling-batch-detail-error" : "selling-batch-detail-missing"}
        >
          {query.isError ? rpcError(query.error) : t("batchDetail.notFound")}
        </Text>
      </Stack>
    );
  }

  const cost = (v: number) => (batch.costKnown ? formatRupiah(v) : t("batchDetail.costUnknown"));
  const isReturn = batch.origin === BatchOrigin.RETURN;
  const productName = product?.name ?? batch.name;
  const productImage = product?.defaultImageUrl || product?.defaultImageThumbnailUrl || "";

  // KOREKSI HARGA — the owner's act on its batch, as on the product's page and in the list's ⋯: the team's Owner and
  // Admin, Root and the Administrator, on a batch whose cost is known (the-owning-team-revalues-with-a-reason). With its
  // icon; on a phone, and in the sticky bar, the icon alone (a-phone-header-action-is-an-icon).
  const correctable = canCorrectPrice(current) && batch.costKnown;
  const actions = (compact: boolean, suffix = "") =>
    !correctable ? null : compact ? (
      <CompactActions
        menuLabel={t("batchDetail.actions")}
        actions={[
          {
            id: "correct-price",
            label: t("correctPrice.action"),
            icon: Tag,
            testId: `selling-batch-detail-correct-price${suffix}`,
            onClick: () => setCorrecting(true),
          },
        ]}
      />
    ) : (
      <Button
        variant="outline"
        flexShrink={0}
        data-testid="selling-batch-detail-correct-price"
        onClick={() => setCorrecting(true)}
      >
        <Icon as={Tag} boxSize="4" />
        {t("correctPrice.action")}
      </Button>
    );

  // Beside the number: where it came from (categorical, a hue), that it expires soon — and the ⚠ of how it was read.
  const badges = (
    <>
      <Badge colorPalette={isReturn ? "orange" : "gray"} data-testid="selling-batch-detail-origin">
        {t(isReturn ? "batchDetail.originReturn" : "batchDetail.originRestock")}
      </Badge>
      {batch.expiresOnUnix > 0n && isExpiringSoon(batch.expiresOnUnix) && (
        <Badge colorPalette="warning" data-testid="selling-batch-detail-expiring">
          {t("batchDetail.expiring", { date: formatUnixDateShort(batch.expiresOnUnix) })}
        </Badge>
      )}
      <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="batchRead" />
    </>
  );

  // THE TITLE ROW — one builder, drawn twice: the page's, and the bar that sticks once the heading has gone
  // (the-title-row-is-the-sticky-bar).
  const titleRow = (stuck: boolean) => (
    <BatchTitleRow
      stuck={stuck}
      title={t("batchDetail.batchNo", { id: batch.id.toString() })}
      badges={stuck ? undefined : badges}
      productName={stuck ? productName : undefined}
      backLabel={t("batchDetail.back")}
      onBack={back}
      testIdPrefix="selling-batch-detail"
      actions={
        stuck ? <Box data-testid="selling-batch-detail-sticky-actions">{actions(true, "-sticky")}</Box> : actions(isMobile)
      }
    />
  );

  // THE HEADING — the title row, then the product in ONE full-width card (the-batch-product-is-one-full-card), the WAREHOUSE
  // holding it at the product's size where the warehouse's page has the owner — the owner is this team
  // (the-owner-weighs-the-same-as-its-product).
  const heading = (
    <Stack gap="2" ref={stick.title}>
      {titleRow(false)}
      <NotImplementedSummary list={SELLING_BATCH_DETAIL_PENDING} />
      <Card.Root data-testid="selling-batch-detail-product-card">
        <Card.Body>
          <Flex direction={isMobile ? "column" : "row"} align={isMobile ? "stretch" : "center"} gap="card">
            <Box data-testid="selling-batch-detail-product-name" flex="1" minW="0">
              <ProductListItem
                productCodeCopyable
                size={isMobile ? "md" : "lg"}
                product={
                  product
                    ? { ...product, teamId: undefined }
                    : { id: batch.productId, name: batch.name, productCode: batch.productCode }
                }
                onImageClick={
                  productImage
                    ? () => setPreview({ src: productImage, title: productName, caption: product?.productCode ?? batch.productCode })
                    : undefined
                }
              />
            </Box>
            <Box
              data-testid="selling-batch-detail-warehouse"
              minW="0"
              flexShrink={0}
              {...(isMobile ? { borderTopWidth: "1px", pt: "card" } : { borderStartWidth: "1px", ps: "section", minW: "16rem" })}
            >
              <TeamItem
                size={isMobile ? "md" : "lg"}
                caption={t("sellingBatchDetail.warehouse")}
                team={{
                  teamId: batch.warehouseId,
                  teamName: warehouseName,
                  teamType: TeamType.WAREHOUSE,
                  imageUrl: warehouse?.imageUrl ?? "",
                }}
              />
            </Box>
          </Flex>
        </Card.Body>
      </Card.Root>
    </Stack>
  );

  // THE LIFECYCLE, the warehouse page's strip — Siap leads, each figure says what it counts
  // (ready-leads-and-each-figure-says-what-it-counts). Siap and Tiba carry what they are worth; Rusak, Hilang and Terpakai
  // their units only, marked (figureValues) — never units × today's price.
  const valueOf = (amount: ReactNode, key: string) => <Span data-testid={`selling-batch-detail-${key}-amount`}>{amount}</Span>;
  const valueMark = <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="figureValues" />;
  const figures = (
    <SummaryStrip testId="selling-batch-detail-lifecycle">
      <SummaryCard
        emphasis
        label={t("batchDetail.ready")}
        value={<Span data-testid="selling-batch-detail-ready">{batch.ready.toString()}</Span>}
        line={valueOf(cost(batch.readyValue), "ready")}
        note={t("batchDetail.readyNote")}
        noteLines={2}
        testId="selling-batch-detail-ready-card"
      />
      <SummaryCard
        label={t("batchDetail.arrived")}
        value={<Span data-testid="selling-batch-detail-arrived">{batch.arrived.toString()}</Span>}
        line={valueOf(cost(batch.lineCost), "arrived")}
        note={t("batchDetail.arrivedNote")}
        noteLines={2}
        testId="selling-batch-detail-arrived-card"
      />
      <SummaryCard
        label={t("batchDetail.broken")}
        mark={valueMark}
        value={
          <Span color={batch.broken > 0n ? "error.fg" : undefined} data-testid="selling-batch-detail-broken">
            {batch.broken.toString()}
          </Span>
        }
        note={t("batchDetail.brokenNote")}
        noteLines={2}
        testId="selling-batch-detail-broken-card"
      />
      <SummaryCard
        label={t("batchDetail.lost")}
        mark={valueMark}
        value={
          <Span color={batch.lost > 0n ? "error.fg" : undefined} data-testid="selling-batch-detail-lost">
            {batch.lost.toString()}
          </Span>
        }
        note={t("batchDetail.lostNote")}
        noteLines={2}
        testId="selling-batch-detail-lost-card"
      />
      <SummaryCard
        label={t("batchDetail.used")}
        mark={valueMark}
        value={<Span data-testid="selling-batch-detail-used">{batch.used.toString()}</Span>}
        note={t("batchDetail.usedNote")}
        noteLines={2}
        testId="selling-batch-detail-used-card"
      />
    </SummaryStrip>
  );

  /** A section card, keyed by its entry in `sections.ts`. */
  const section = (
    key: SellingBatchSectionKey,
    children: ReactNode,
    testId: string,
    description?: ReactNode,
    marks?: ReactNode,
  ) => {
    const entry = sellingBatchSection(key);
    return (
      <Section
        id={sellingBatchSectionDomId(key)}
        icon={entry.icon}
        title={t(entry.titleKey)}
        description={description}
        marks={marks}
        testId={testId}
      >
        {children}
      </Section>
    );
  };

  // INFO — the batch's own record, a quiet label over its value (the-batch-info-reads-label-over-value).
  const info = section(
    "info",
    <Stack gap="4" separator={<StackSeparator />}>
      <InfoFact label={t("batchDetail.source")}>
        <BatchSource batch={batch} testId="selling-batch-detail-source" />
      </InfoFact>
      <InfoFact label={t("batchDetail.acceptedBy")}>
        {acceptedByName ? (
          <Text as="span" data-testid="selling-batch-detail-received-by">
            {acceptedByName}
          </Text>
        ) : undefined}
      </InfoFact>
      <InfoFact label={t("batchDetail.arrivedAt")}>
        <Text as="span" data-testid="selling-batch-detail-arrived-date">
          {formatUnixDateTimeShort(batch.createdAtUnix)}
        </Text>
      </InfoFact>
      <InfoFact label={t("batchDetail.unitCost")}>
        <Text as="span" data-testid="selling-batch-detail-unit-cost">
          {cost(batch.unitCost)}
        </Text>
      </InfoFact>
      <InfoFact label={t("batchDetail.expiry")}>
        <ExpiryCell inline leftAsBadge fontSize="inherit" unix={batch.expiresOnUnix} testId="selling-batch-detail-expiry" />
      </InfoFact>
    </Stack>,
    "selling-batch-info-panel",
  );

  // RIWAYAT — the batch's ledger in its warehouse: the window and the kind side by side, the section's width
  // (riwayat-filters-by-one-kind); the balance after each row is the team's units of the product IN THAT WAREHOUSE, said
  // in its header — the owner's ledger keeps no running count per batch.
  const history = section(
    "history",
    <Stack gap="card">
      <Grid
        templateColumns={isMobile ? "minmax(0, 1fr)" : "minmax(0, 4fr) minmax(0, 3fr)"}
        gap={isMobile ? "2" : "card"}
        data-testid="selling-batch-detail-history-filters"
      >
        <DateRangePicker
          value={historyRange}
          onChange={(r) => {
            setHistoryRange(r);
            setHistoryPage(1);
          }}
          testId="selling-batch-detail-date"
          full
          clearable
          sheetOnPhone
        />
        <MovementKindSelect
          value={historyKind}
          onChange={(kind) => {
            setHistoryKind(kind);
            setHistoryPage(1);
          }}
          testId="selling-batch-detail-kind"
          sheetOnPhone
        />
      </Grid>
      {historyQuery.isPending ? (
        <ListSkeleton rows={3} testId="selling-batch-detail-history-loading" />
      ) : (
        <MovementTable
          movements={historyShown}
          testId="selling-batch-detail-history"
          wording="transaction"
          kindBadge
          endsBare={historyPagerAside}
          afterLabel={t("products.detail.history.afterInWarehouse")}
          emptyText={t("batchDetail.noHistory")}
          emptyIcon={History}
          emptyDescription={t("batchDetail.noHistoryHint")}
        />
      )}
      <GrowingPager
        page={historyPage}
        onPageChange={setHistoryPage}
        hasNext={historyPage * historyPageSize < historyTotal}
        resetKey={[dateRangeCodec.encode(historyRange), historyKind, historyPageSize].join("|")}
        pageSize={historyPageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        total={historyTotal}
        testId="selling-batch-detail-history-pager"
        onPageSizeChange={(size) => {
          setHistoryPageSize(size);
          setHistoryPage(1);
        }}
      />
    </Stack>,
    "selling-batch-history-panel",
    t("batchDetail.historyLine"),
    <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="historyRead" />,
  );

  // THE PAGE ARRIVES IN ORDER (the-batch-page-arrives-in-order) — each block one step after the one above it.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );

  return (
    <Box data-testid="selling-batch-detail-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {/* THE STICKY STRIP — the title bar once the heading has gone behind it; on a phone no section chips
          (the-phone-batch-page-has-no-section-chips). */}
      <ProductStickyStrip
        prefix="selling-batch-detail"
        stripRef={stick.strip}
        barRef={stick.bar}
        shown={stick.past}
        isMobile={isMobile}
      >
        {titleRow(true)}
      </ProductStickyStrip>

      <Grid templateColumns={isMobile ? "minmax(0, 1fr)" : "13rem minmax(0, 1fr)"} gap="section" alignItems="start">
        {!isMobile && (
          <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
            <SectionNav sections={navSections} ariaLabel={t("batchDetail.navLabel")} active={active} onSelect={scrollTo} />
          </Box>
        )}

        {/* RIWAYAT IN THE MAIN COLUMN, INFO BESIDE IT where there is room — Info under it otherwise (info-batch-comes-last).
            A JS branch, so no card exists twice. */}
        {wide ? (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "selling-batch-detail-enter-heading")}
            {arrives(1, figures, "selling-batch-detail-enter-figures")}
            <Grid templateColumns="minmax(0, 1fr) 20rem" gap="section" alignItems="start" minW="0">
              {arrives(2, history, "selling-batch-detail-enter-history")}
              {arrives(2, info, "selling-batch-detail-enter-info")}
            </Grid>
          </Stack>
        ) : (
          <Stack gap="section" minW="0" w="full">
            {arrives(0, heading, "selling-batch-detail-enter-heading")}
            {arrives(1, figures, "selling-batch-detail-enter-figures")}
            {arrives(2, history, "selling-batch-detail-enter-history")}
            {arrives(3, info, "selling-batch-detail-enter-info")}
          </Stack>
        )}
      </Grid>

      <ImagePreview target={preview} onClose={() => setPreview(null)} />

      {/* Koreksi Harga — scoped to this team, the batch's owner. */}
      {correctable && teamId !== undefined && (
        <CorrectPriceDialog
          open={correcting}
          onOpenChange={setCorrecting}
          batch={{
            id: batch.id,
            teamId,
            warehouseId: batch.warehouseId,
            warehouseName,
            productName,
            units: batch.ready,
            price: batch.unitCost,
            value: batch.readyValue,
          }}
        />
      )}
    </Box>
  );
}
