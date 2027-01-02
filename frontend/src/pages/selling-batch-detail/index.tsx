import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Button, Grid, Heading, HStack, Icon, Stack, Text } from "@chakra-ui/react";
import { History, Tag } from "lucide-react";

import { rpcError } from "../../api/clients";
import { MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeams } from "../../features/teams/queries";
import { useActors } from "../../features/users/queries";
import { useOwnerBatch, useOwnerBatchHistory, useProductDetail } from "../../features/products/queries";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { BatchTitleRow } from "../../features/inventory/BatchTitleRow";
import { BatchDetailPhone } from "../../features/inventory/BatchDetailPhone";
import {
  BatchFacts,
  BatchFigures,
  BatchHistory,
  BatchSubject,
  BatchTitleBadges,
} from "../../features/inventory/BatchDetailParts";
import { BatchSourcePill } from "../../features/inventory/BatchSource";
import { MovementTable, type MovementRow } from "../../features/inventory/MovementTable";
import { LEDGER_KINDS } from "../../features/inventory/MovementKindSelect";
import { CorrectPriceDialog } from "../../features/inventory/CorrectPriceDialog";
import { canCorrectPrice } from "../../features/inventory/priceChange";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { type CompactAction, CompactActions } from "../../components/chrome/CompactActions";
import { Section } from "../../components/chrome/DetailSection";
import { GrowingPager, pagerStepsAside } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ALL_DATES, resolveRange } from "../../components/datetime/DateRangePicker";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { useIsMobile } from "../../layouts/shell";
import { cameFrom } from "../../lib/cameFrom";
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
// Riwayat's card at its narrowest — the warehouse page's, though this ledger has no rack.
const MAIN_FLOOR_PX = 582;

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
//   ┌ Riwayat    ┐   ←  Batch #7003  [Tersedia] ⚠1                                      [🏷 Koreksi Harga]
//   └ Info Batch ┘   (🚚 Restok #7003 ›)
//                    ┌ [img] Minyak Goreng Sawit 2L · SL-03-ANG-001   │  [GP] Gudang Pusat · Gudang ┐
//                    [Siap 24] [Tiba 24] [Rusak 0 ⚠2] [Hilang 0 ⚠2] [Terpakai 0 ⚠2]
//                    ┌ Riwayat ⚠3 ── (Kegiatan) (Tanggal) ─────┐   ┌ Info Batch ── Diterima oleh · Tiba pada ┐
//                    └─────────────────────────────────────────┘   │ Harga satuan · Kedaluwarsa               │
//
// Both pages draw the same parts (features/inventory/BatchDetailParts), and on a phone the same tabs (BatchDetailPhone).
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
  // The browser tab names the batch (the-browser-tab-names-the-page-and-its-record).
  usePageTitle({ record: batch && !query.isError ? `#${batch.id.toString()}` : undefined });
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
        record: m.record,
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
  // Info beside Riwayat only where both fit — measured, since the app's sidebar takes its width first.
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(MAIN_FLOOR_PX);
  const stick = useStickyTitle(batch !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    batch !== null && !isMobile,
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

  const productName = product?.name ?? batch.name;

  // KOREKSI HARGA — the owner's act on its batch, as on the product's page and in the list's ⋯: the team's Owner and
  // Admin, Root and the Administrator, on a batch whose cost is known (the-owning-team-revalues-with-a-reason). A button in
  // a desktop's title row, its icon in the sticky bar, and at the foot on a phone.
  const correctable = canCorrectPrice(current) && batch.costKnown;
  const acts = (suffix = ""): CompactAction[] =>
    correctable
      ? [
          {
            id: "correct-price",
            label: t("correctPrice.action"),
            icon: Tag,
            testId: `selling-batch-detail-correct-price${suffix}`,
            onClick: () => setCorrecting(true),
          },
        ]
      : [];
  const buttons = acts().map((act) => (
    <Button key={act.id} variant="outline" flexShrink={0} data-testid={act.testId} onClick={act.onClick}>
      <Icon as={act.icon} boxSize="4" />
      {act.label}
    </Button>
  ));

  // THE TITLE ROW — one builder, drawn twice: the page's, and the bar that sticks once the heading has gone
  // (the-title-row-is-the-sticky-bar).
  const titleRow = (stuck: boolean) => (
    <BatchTitleRow
      stuck={stuck}
      title={t("batchDetail.batchNo", { id: batch.id.toString() })}
      badges={
        stuck ? undefined : (
          <>
            <BatchTitleBadges batch={batch} prefix="selling-batch-detail" />
            <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="batchRead" />
          </>
        )
      }
      productName={stuck ? productName : undefined}
      backLabel={t("batchDetail.back")}
      onBack={back}
      testIdPrefix="selling-batch-detail"
      actions={
        isMobile ? undefined : stuck ? (
          <Box data-testid="selling-batch-detail-sticky-actions">
            <CompactActions menuLabel={t("batchDetail.actions")} actions={acts("-sticky")} />
          </Box>
        ) : (
          buttons
        )
      }
    />
  );

  // The title row, where the batch came from under it, and what the page cannot read yet.
  const head = (
    <>
      {titleRow(false)}
      <BatchSourcePill batch={batch} testId="selling-batch-detail-source" />
      <NotImplementedSummary list={SELLING_BATCH_DETAIL_PENDING} />
    </>
  );
  // The WAREHOUSE holding it where the warehouse's page has the owner — the owner is this team.
  const subject = (
    <BatchSubject
      batch={batch}
      product={product}
      prefix="selling-batch-detail"
      onPreview={setPreview}
      party={{
        testId: "selling-batch-detail-warehouse",
        id: batch.warehouseId,
        name: warehouseName,
        code: warehouse?.teamCode,
        type: TeamType.WAREHOUSE,
        imageUrl: warehouse?.imageUrl ?? "",
      }}
    />
  );
  // Rusak, Hilang and Terpakai show their units only, marked — never units × today's price.
  const figures = (
    <BatchFigures
      batch={batch}
      prefix="selling-batch-detail"
      worthMark={<NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="figureValues" />}
    />
  );
  const facts = <BatchFacts batch={batch} prefix="selling-batch-detail" acceptedByName={acceptedByName} />;

  // RIWAYAT — the batch's ledger in its warehouse; the balance after each row is the team's units of the product IN THAT
  // WAREHOUSE, said in its header — the owner's ledger keeps no running count per batch.
  // Beside *Transaksi* in the table; on a phone, which has no headings, over the filters with the section's own mark.
  const recordMark = <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="record" />;
  const history = (
    <BatchHistory
      prefix="selling-batch-detail"
      range={historyRange}
      onRange={(range) => {
        setHistoryRange(range);
        setHistoryPage(1);
      }}
      kind={historyKind}
      onKind={(kind) => {
        setHistoryKind(kind);
        setHistoryPage(1);
      }}
    >
      {historyQuery.isPending ? (
        <ListSkeleton rows={3} testId="selling-batch-detail-history-loading" />
      ) : (
        <MovementTable
          movements={historyShown}
          testId="selling-batch-detail-history"
          wording="transaction"
          kindBadge
          kindMark={recordMark}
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
    </BatchHistory>
  );
  const historyMark = <NotImplemented list={SELLING_BATCH_DETAIL_PENDING} id="historyRead" />;

  const strip = (
    <ProductStickyStrip
      prefix="selling-batch-detail"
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
            arrived: batch.arrived,
            price: batch.unitCost,
            value: batch.readyValue,
          }}
        />
      )}
    </>
  );

  if (isMobile) {
    return (
      <BatchDetailPhone
        prefix="selling-batch-detail"
        strip={strip}
        head={
          <Stack ref={stick.title} gap="3" minW="0">
            {head}
          </Stack>
        }
        actions={acts()}
        content={{
          stock: (
            <Stack gap="section">
              {subject}
              {figures}
            </Stack>
          ),
          history: (
            <Stack gap="2" data-testid="selling-batch-history-panel">
              {/* Its own width, not the row's; no gap where the marks are switched off. */}
              <HStack gap="1.5" _empty={{ display: "none" }}>
                {historyMark}
                {recordMark}
              </HStack>
              {history}
            </Stack>
          ),
          info: <Box data-testid="selling-batch-info-panel">{facts}</Box>,
        }}
      >
        {dialogs}
      </BatchDetailPhone>
    );
  }

  // THE PAGE ARRIVES IN ORDER (the-batch-page-arrives-in-order) — each block one step after the one above it.
  const arrives = (step: number, node: ReactNode, testId: string) => (
    <Box minW="0" {...enterStep(step)} data-testid={testId} data-enter-step={step}>
      {node}
    </Box>
  );
  // A section card, its id, icon and title from `sections.ts`.
  const section = (key: SellingBatchSectionKey, children: ReactNode, description?: string, marks?: ReactNode) => (
    <Section
      id={sellingBatchSectionDomId(key)}
      icon={sellingBatchSection(key).icon}
      title={t(sellingBatchSection(key).titleKey)}
      description={description}
      marks={marks}
      testId={`selling-batch-${key}-panel`}
    >
      {children}
    </Section>
  );
  const ledger = arrives(
    2,
    section("history", history, t("batchDetail.historyLine"), historyMark),
    "selling-batch-detail-enter-history",
  );
  // Beside Riwayat it arrives with it; under it, last (info-batch-comes-last).
  const info = arrives(wide ? 2 : 3, section("info", facts), "selling-batch-detail-enter-info");

  return (
    <Box data-testid="selling-batch-detail-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {strip}

      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
          <SectionNav sections={navSections} ariaLabel={t("batchDetail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {/* Watched whole by the sticky bar, which names the product: it shows once the product's card has gone too. */}
          {arrives(
            0,
            <Stack ref={stick.title} gap="3" minW="0">
              {head}
              {subject}
            </Stack>,
            "selling-batch-detail-enter-heading",
          )}
          {arrives(1, figures, "selling-batch-detail-enter-figures")}
          {wide ? (
            <Grid templateColumns={`minmax(0, 1fr) ${SIDE_COLUMN}`} gap="section" alignItems="start" minW="0">
              {ledger}
              {info}
            </Grid>
          ) : (
            <>
              {ledger}
              {info}
            </>
          )}
        </Stack>
      </Grid>

      {dialogs}
    </Box>
  );
}
