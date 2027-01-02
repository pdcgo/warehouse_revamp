import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Button, Grid, Heading, HStack, Icon, Stack, StackSeparator, Text } from "@chakra-ui/react";
import { History, Pencil, Tag, Warehouse } from "lucide-react";

import { rpcError } from "../../api/clients";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { BatchOrigin, MovementKind } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import { MovementTable } from "../../features/inventory/MovementTable";
import { RackPill } from "../../features/inventory/RackPill";
import { BatchDetailPhone } from "../../features/inventory/BatchDetailPhone";
import {
  BatchFacts,
  BatchFigures,
  BatchHistory,
  BatchSubject,
  BatchTitleBadges,
  PhonePart,
} from "../../features/inventory/BatchDetailParts";
import { BatchSourcePill } from "../../features/inventory/BatchSource";
import { useBatchDetail, useBatchHistory, useBatchPlacements } from "../../features/inventory/queries";
import { useRackCodes, useRacks } from "../../features/racks/queries";
import { AdjustStockDialog } from "../../features/inventory/AdjustStockDialog";
import { CorrectPriceDialog } from "../../features/inventory/CorrectPriceDialog";
import { canCorrectPrice } from "../../features/inventory/priceChange";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { ProductStickyStrip } from "../../features/products/ProductTitleRow";
import { type CompactAction, CompactActions } from "../../components/chrome/CompactActions";
import { Section } from "../../components/chrome/DetailSection";
import { FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager, pagerStepsAside } from "../../components/chrome/GrowingPager";
import { SectionNav } from "../../components/chrome/SectionNav";
import { SIDE_COLUMN, useSideBySide } from "../../components/chrome/sideBySide";
import { ALL_DATES, resolveRange } from "../../components/datetime/DateRangePicker";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { useIsMobile } from "../../layouts/shell";
import { usePageTitle } from "../../layouts/PageTitleProvider";
import { cameFrom } from "../../lib/cameFrom";
import { enterStep } from "../../lib/motion";
import { dateRangeCodec, enumCodec, textCodec, useUrlState } from "../../lib/urlState";
import { LEDGER_KINDS } from "../../features/inventory/MovementKindSelect";
import { useScrollSpy } from "../../lib/useScrollSpy";
import { useStickyTitle } from "../../lib/useStickyTitle";
import { BatchTitleRow } from "../../features/inventory/BatchTitleRow";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { LastCountBadge } from "../../features/inventory/LastCountBadge";
import {
  BATCH_MAIN_SECTIONS,
  BATCH_SECTION_KEYS,
  type BatchSectionKey,
  batchSection,
  batchSectionDomId,
} from "./sections";
import { BATCH_DETAIL_PENDING } from "./pending";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
// Riwayat's card at its narrowest — its table's five columns.
const MAIN_FLOOR_PX = 582;

function parseId(raw: string | undefined): bigint {
  if (!raw) return 0n;
  try {
    return BigInt(raw);
  } catch {
    return 0n;
  }
}


// BatchDetailPage is one batch's living detail (#209) — drilled into from the Batches list or a
// delivery on the warehouse product's Batches tab. A batch = one product's units from one delivery,
// carrying a frozen cost (HPP), a lifecycle (Arrived = Damaged + Used + Ready), where its ready units
// sit now, and its own history.
//
// ONE PAGE OF SECTIONS, AS EVERY OTHER DETAIL PAGE (a-batch-page-is-one-page-of-sections):
//
//   ┌ Penempatan ┐   ←  Batch #5031  [Tersedia] [⧗ Kedaluwarsa 27 Nov]                      [✎ Sesuaikan]
//   │ Riwayat    │   (🚚 Restok #503 ›)
//   └ Info Batch ┘   ┌ [img] Beras Pandan Wangi 5kg · SKU-BERAS-5K   │  [TM] Toko Melati · Pemilik ┐
//                    [Siap 7] [Tiba 10] [Rusak 2] [Hilang 1] [Terpakai 0]
//                    ┌ Penempatan ── Tempat · Ditaruh · Opname ┐   ┌ Info Batch ── Diterima oleh · Tiba pada ┐
//                    ┌ Riwayat ── (Kegiatan) (Tanggal) ────────┐   │ Harga satuan · Kedaluwarsa               │
//
// Info stands beside the rest where both fit, last where they do not. On a phone the page is in tabs (BatchDetailPhone).
export function BatchDetailPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const { batchId: raw } = useParams();
  const batchId = parseId(raw);
  // EVERY WAY OUT GOES WHERE THE PAGE WAS OPENED (a-form-returns-where-it-was-opened) — the list with its filters; by a
  // link, the list.
  const backTo = cameFrom(useLocation()) ?? "/inventories/batches";

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  const query = useBatchDetail({ warehouseId, batchId });
  const data = query.data;
  const batch = data?.batch ?? null;
  const product = data?.product ?? null;
  // THE TAB NAMES THE BATCH (the-browser-tab-names-the-page-and-its-record) — its number, as its title reads it, once
  // loaded; the section alone while it loads, fails or is not found.
  usePageTitle({ record: batch && !query.isError ? `#${batch.id.toString()}` : undefined });

  const [adjusting, setAdjusting] = useState(false);
  // THE PICTURE OPENED BIG — the product's cover or the owner's avatar, whichever was clicked
  // (a-small-picture-opens-its-preview). One piece of state, one dialog.
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // KOREKSI HARGA (the-correct-price-prototype-is-accepted). This is the warehouse's page: the warehouse holding the batch
  // never corrects its price, it READS each correction in Riwayat (the-owning-team-revalues-with-a-reason), so the button
  // shows here only to Root and the Administrator — canCorrectPrice passes no warehouse role.
  const [correcting, setCorrecting] = useState(false);

  // Placements pages on its own (#218) — its own read, independent of the detail aggregate. The rack
  // search filters the loaded page client-side (a batch sits on a handful of shelves); changing it
  // resets to page 1.
  //
  // THE TWO LISTS' FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — the rack search here, the
  // history's range below.
  const [placementPage, setPlacementPage] = useState(1);
  const [placementPageSize, setPlacementPageSize] = useState(20);
  const [rackSearch, setRackSearch] = useUrlState("rack", "", textCodec);
  const placementsQuery = useBatchPlacements({
    warehouseId,
    batchId,
    page: placementPage,
    pageSize: placementPageSize,
  });
  const shelves = placementsQuery.data?.shelves ?? [];
  const placementsTotal = Number(placementsQuery.data?.pageInfo?.totalItems ?? 0n);

  // THE BATCH'S RACKS, WHOLE, FOR SESUAIKAN STOK — its rack picker offers only these (owner: *"racknya jangan tampil
  // semua, sesuai dengan rack batchnya"*, the-adjust-dialog-leads-with-what-it-adjusts). Penempatan above is paged, so the
  // dialog reads the list in one page of its own (a batch sits on a handful) — only while it is open, never on load.
  const batchRacksQuery = useBatchPlacements({ warehouseId, batchId, page: 1, pageSize: 200, enabled: adjusting });
  const batchRackIds = useMemo(
    () => [...new Set((batchRacksQuery.data?.shelves ?? []).map((s) => s.rackId))],
    [batchRacksQuery.data],
  );

  // The history pages on its own (#218), independent of the detail aggregate above, and filters
  // by a date range on the movement timestamp — server-side, so it narrows the whole ledger, not just
  // the loaded page. Changing either bound resets to page 1. It asks the moment the batch itself answers — its product is
  // all it needs — never after the names around the batch (#134).
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(20);
  const [historyRange, setHistoryRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const { fromUnix: historyFromUnix, toUnix: historyToUnix } = resolveRange(historyRange);
  // …and by ONE kind of movement, server-side as the range is (owner: *"pakai kindnya"*, riwayat-filters-by-one-kind).
  const [historyKind, setHistoryKind] = useUrlState(
    "kind",
    MovementKind.UNSPECIFIED,
    enumCodec([MovementKind.UNSPECIFIED, ...LEDGER_KINDS]),
  );
  const historyQuery = useBatchHistory({
    warehouseId,
    productId: query.productId,
    batchId,
    page: historyPage,
    pageSize: historyPageSize,
    fromUnix: historyFromUnix,
    toUnix: historyToUnix,
    kind: historyKind,
  });
  const historyMovements = historyQuery.data?.movements ?? [];

  // EVERY RACK BY ITS CODE — the warehouse's shelf list, as every screen naming a stored placement reads it
  // (useRackCodes). Riwayat names the rack each movement touched and Ditaruh the racks the accept put it on, and the
  // product may have LEFT those racks since: ProductPlaces (the aggregate's codes) lists only where it sits now.
  const warehouseRackCodes = useRackCodes({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  // …and their NAMES, for Penempatan's rows (owner: *"data rak tidak ada namanya?"*, a-placement-names-its-rack) — the
  // same RackList read, one cache entry, so no second request.
  const warehouseRacks = useRacks({ warehouseId: warehouseId ?? 0n, enabled: warehouseId !== undefined });
  const rackNames = useMemo(
    () => new Map((warehouseRacks.data ?? []).map((rack) => [rack.id.toString(), rack.name])),
    [warehouseRacks.data],
  );
  const historyTotal = Number(historyQuery.data?.pageInfo?.totalItems ?? 0n);

  // WHICH PAGER HAS NOTHING TO DO — page 1 holding the whole list at the smallest size — so it steps aside and its table
  // ends bare (the-batch-page-hides-a-pager-that-fits). The pager asks the same of itself; one rule, asked twice.
  const historyPagerAside = pagerStepsAside({
    page: historyPage,
    total: historyTotal,
    pageSize: historyPageSize,
    pageSizeOptions: PAGE_SIZE_OPTIONS,
  });

  // ── The layout's own state, before the early returns: hooks may not be conditional. ─────────────────────────────────
  // Info beside the rest only where both fit — measured, since the app's sidebar takes its width first.
  const [areaRef, wide] = useSideBySide<HTMLDivElement>(MAIN_FLOOR_PX);
  const stick = useStickyTitle(batch !== null, isMobile);
  const { active, scrollTo } = useScrollSpy(
    batch !== null && !isMobile,
    stick.bar,
    BATCH_SECTION_KEYS,
    batchSectionDomId,
    wide ? BATCH_MAIN_SECTIONS : undefined,
  );
  const navSections = useMemo(
    () => BATCH_SECTION_KEYS.map((key) => ({ key, label: t(batchSection(key).titleKey), icon: batchSection(key).icon })),
    [t],
  );

  // The place a shelf sits: its painted code, the named unplaced pile (#135) — a row that touched no rack — or a bare id
  // if the code could not be resolved.
  const placeLabel = (rackId: bigint): string => {
    if (rackId === 0n) return t("racks.select.unplaced");
    const key = rackId.toString();
    return warehouseRackCodes.data?.[key] ?? data?.rackCodes.get(key) ?? `#${key}`;
  };

  // A rack's name, under its code — empty for the unplaced pile and a rack that has none.
  const placeName = (rackId: bigint): string => (rackId === 0n ? "" : (rackNames.get(rackId.toString()) ?? ""));

  // Placements filtered by the rack search — matched on the code the operator reads off the shelf AND the rack's name,
  // never the internal id.
  const rackQuery = rackSearch.trim().toLowerCase();
  const filteredShelves = shelves.filter(
    (s) =>
      rackQuery === "" ||
      placeLabel(s.rackId).toLowerCase().includes(rackQuery) ||
      placeName(s.rackId).toLowerCase().includes(rackQuery),
  );

  const back = () => navigate(backTo);

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batchDetail.title")}</Heading>
        <Text color="fg.muted">{t("batches.selectTeam")}</Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batchDetail.title")}</Heading>
        <Text color="fg.muted" data-testid="batch-detail-not-warehouse">
          {t("batches.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  // The first load shows the page's shape (motion-is-small-quick-and-shared).
  if (query.isPending) {
    return <ListSkeleton heading rows={3} testId="batch-detail-loading" />;
  }

  if (query.isError || !batch) {
    return (
      <Stack gap="section">
        <BatchTitleRow stuck={false} title={t("batchDetail.title")} backLabel={t("batchDetail.back")} onBack={back} />
        <Text color={query.isError ? "error.fg" : "fg.muted"} data-testid={query.isError ? "batch-detail-error" : "batch-detail-missing"}>
          {query.isError ? rpcError(query.error) : t("batchDetail.notFound")}
        </Text>
      </Stack>
    );
  }

  const correctable = canCorrectPrice(current) && batch.costKnown && product !== null;
  const isReturn = batch.origin === BatchOrigin.RETURN;
  const productName = product?.name ?? batch.name;

  // THE PAGE'S ACTS — none while the admin team monitors the warehouse (the-admin-team-monitors-read-only). Sesuaikan opens
  // the shared stock dialog on THIS batch; Koreksi Harga is Root's and the Administrator's only, here. Buttons in a
  // desktop's title row, their icons in its sticky bar (test ids suffixed `-sticky`), and at the foot on a phone.
  const acts = (suffix = ""): CompactAction[] =>
    !canWrite(current)
      ? []
      : [
          {
            id: "adjust",
            label: t("batchDetail.adjust"),
            icon: Pencil,
            disabled: !product,
            testId: `batch-detail-adjust${suffix}`,
            onClick: () => setAdjusting(true),
          },
          ...(correctable
            ? [
                {
                  id: "correct-price",
                  label: t("correctPrice.action"),
                  icon: Tag,
                  testId: `batch-detail-correct-price${suffix}`,
                  onClick: () => setCorrecting(true),
                },
              ]
            : []),
        ];
  const buttons = acts().map((act) => (
    <Button key={act.id} variant="outline" flexShrink={0} disabled={act.disabled} data-testid={act.testId} onClick={act.onClick}>
      <Icon as={act.icon} boxSize="4" />
      {act.label}
    </Button>
  ));

  // ── THE TITLE ROW — ONE builder, drawn twice: the page's, and the bar that sticks once the heading has scrolled behind
  // it (the-title-row-is-the-sticky-bar). The bar names the product under the number. ─────────────────────────────────
  const titleRow = (stuck: boolean) => (
    <BatchTitleRow
      stuck={stuck}
      title={t("batchDetail.batchNo", { id: batch.id.toString() })}
      badges={stuck ? undefined : <BatchTitleBadges batch={batch} prefix="batch-detail" />}
      productName={stuck ? productName : undefined}
      backLabel={t("batchDetail.back")}
      onBack={back}
      actions={
        isMobile ? undefined : stuck ? (
          <Box data-testid="batch-detail-sticky-actions">
            <CompactActions menuLabel={t("batchDetail.actions")} actions={acts("-sticky")} />
          </Box>
        ) : (
          buttons
        )
      }
    />
  );

  // The title row, where the batch came from under it, and what the page cannot show yet.
  const head = (
    <>
      {titleRow(false)}
      <BatchSourcePill batch={batch} testId={isReturn ? "batch-detail-return" : "batch-detail-order"} />
      <NotImplementedSummary list={BATCH_DETAIL_PENDING} />
    </>
  );
  const subject = (
    <BatchSubject
      batch={batch}
      product={product}
      prefix="batch-detail"
      onPreview={setPreview}
      party={
        data?.owner
          ? {
              testId: "batch-detail-owner",
              id: data.owner.id,
              name: data.owner.name,
              code: data.owner.teamCode,
              type: data.owner.type,
              imageUrl: data.owner.imageUrl,
            }
          : undefined
      }
    />
  );
  // Each figure's worth is the server's, from the batch's OWN rows: units that already left keep the price they left at.
  const figures = (
    <BatchFigures
      batch={batch}
      prefix="batch-detail"
      worth={{ broken: data?.brokenValue ?? 0, lost: data?.lostValue ?? 0, used: data?.usedValue ?? 0 }}
    />
  );
  const facts = (
    <BatchFacts
      batch={batch}
      prefix="batch-detail"
      acceptedByName={data?.acceptedByName ?? ""}
      // The newest correction's price before it — undefined when the price was never corrected.
      correctedFrom={data?.priceCorrected ? data.priceCorrectedFrom : undefined}
    />
  );

  // PENEMPATAN — the shelves the accept put this batch on (a-batch-shows-the-racks-it-was-put-on). Its title is the one
  // word, and what it means is the line under it (owner: *"Ditaruh Saat Diterima, jadi Penempatan — kata ditaruh saat
  // diterima bisa diperpanjang jadi sub judul"*, placement-is-one-word-its-meaning-a-line): the racks it was PUT ON, which
  // is history — where the product sits now is the product's page.
  const placements = (
    <Stack gap="card">
      {/* Rack search — client-side over the loaded page (a batch sits on a handful of shelves); its × clears it. The
          section's full width (owner: *"filter rak full"*). */}
      <FilterSearch
        value={rackSearch}
        onChange={(value) => {
          setRackSearch(value);
          setPlacementPage(1);
        }}
        placeholder={t("batchDetail.searchRack")}
        testId="batch-detail-rack-search"
        full
      />

      {placementsQuery.isPending ? (
        <ListSkeleton rows={2} testId="batch-detail-placements-loading" />
      ) : filteredShelves.length === 0 ? (
        // AN EMPTY LIST SAYS WHY (an-empty-list-shows-a-hint) — never put on a rack, or no rack matches the search.
        <EmptyHint
          size="sm"
          icon={Warehouse}
          title={shelves.length === 0 ? t("batchDetail.noPlacements") : t("batchDetail.noRackMatch")}
          testId="batch-detail-placements-empty"
        />
      ) : (
        // A LIST, NOT A TABLE — a rack holds two facts, and the line under the section's title says what its units are:
        //
        //   (▦ A-01-1 Aisle A bawah)      Opname terakhir [12 Jun]      5 pcs
        //
        // On a phone the last count is a line of its own under the rack.
        <Stack gap="0" separator={<StackSeparator />} data-testid="batch-detail-placements-table">
          {filteredShelves.map((s) => {
            const lastCount = (
              <HStack gap="2" justify="space-between" fontSize="sm" color="fg.muted">
                {t("batchDetail.lastOpname")}
                <LastCountBadge unix={s.lastOpnameUnix} testId={`batch-detail-shelf-opname-${s.rackId}`} />
              </HStack>
            );

            return (
              <Stack key={s.rackId.toString()} gap="1" py="2.5" minW="0" data-testid={`batch-detail-shelf-${s.rackId}`}>
                <HStack gap="4" justify="space-between">
                  {/* A RACK IS A PILL (the-batch-pages-racks-are-pills) — the code painted on the shelf and its name beside
                      it, on a phone too (a-placement-names-its-rack). */}
                  <Box flex="1" minW="0" data-testid={`batch-detail-shelf-place-${s.rackId}`}>
                    <RackPill
                      label={placeLabel(s.rackId)}
                      name={placeName(s.rackId)}
                      keepName
                      term={rackSearch}
                      testId={`batch-detail-shelf-rack-${s.rackId}`}
                    />
                  </Box>
                  {!isMobile && lastCount}
                  <Text minW="16" textAlign="end" fontWeight="bold" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
                    {t("products.stat.pcs", { n: s.qty.toString() })}
                  </Text>
                </HStack>
                {isMobile && lastCount}
              </Stack>
            );
          })}
        </Stack>
      )}

      {/* Out of the way while it has nothing to do — page 1 holding every rack at the smallest size, 10 (owner:
          *"sembunyikan kalau pagenya page 1 dan itemnya tidak lebih dari samadengan yang terkecil di perpage"*,
          the-batch-page-hides-a-pager-that-fits). */}
      <GrowingPager
        page={placementPage}
        onPageChange={setPlacementPage}
        hasNext={placementPage * placementPageSize < placementsTotal}
        resetKey={[rackQuery, placementPageSize].join("|")}
        pageSize={placementPageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        total={placementsTotal}
        testId="batch-detail-placements-pager"
        onPageSizeChange={(size) => {
          setPlacementPageSize(size);
          setPlacementPage(1);
        }}
      />
    </Stack>
  );

  // RIWAYAT — this batch's ledger, its window and its kind narrowed on the server. A batch-less recount (batch_id 0) does
  // not appear here.
  // The mark is beside *Kegiatan* in the table; on a phone, which has no headings, over the filters.
  const recordMark = <NotImplemented list={BATCH_DETAIL_PENDING} id="record" />;
  const history = (
    <BatchHistory
      prefix="batch-detail"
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
      {historyQuery.isPending && batch.productId > 0n ? (
        <ListSkeleton rows={3} testId="batch-detail-history-loading" />
      ) : (
        // The shared ledger, REWORKED (an-empty-list-shows-a-hint, a-table-row-lights-up, a-phone-reads-each-line-
        // as-a-block). "Ready after" stays this page's wording: the balance here is the BATCH's ready units, which is
        // not the same number as a shelf's count or a place's balance (#135).
        <MovementTable
          movements={historyMovements}
          testId="batch-detail-history"
          columns={["place"]}
          rackLabel={placeLabel}
          // The rack's name under its code, as Penempatan's (owner: *"tempatnya pakai nama"*); the kind a badge in its
          // colour (owner: *"kegiatan pakai badge"*, a-movement-kind-is-a-badge). The rack a pill, its name in it, as
          // Penempatan's (owner: *"iya sekalian"*, the-batch-pages-racks-are-pills).
          rackName={placeName}
          rackPill
          kindBadge
          kindMark={recordMark}
          // With no pager under it, no line under its last row (the-batch-page-hides-a-pager-that-fits).
          endsBare={historyPagerAside}
          // On a phone each block leads with the rack, the kind and the day under it (owner: *"atasnya kode dan nama rack,
          // di bawahnya tipe dan tanggal"*, riwayat-on-a-phone-leads-with-the-rack).
          placeFirst
          afterLabel={t("batchDetail.after")}
          emptyText={t("batchDetail.noHistory")}
          emptyIcon={History}
          emptyDescription={t("batchDetail.noHistoryHint")}
        />
      )}
      {/* Out of the way while it has nothing to do, as Penempatan's — an empty or short history on page 1 draws none
          (the-batch-page-hides-a-pager-that-fits; it was always on screen, the-pager-is-always-on-screen). */}
      <GrowingPager
        page={historyPage}
        onPageChange={setHistoryPage}
        hasNext={historyPage * historyPageSize < historyTotal}
        resetKey={[dateRangeCodec.encode(historyRange), historyKind, historyPageSize].join("|")}
        pageSize={historyPageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        total={historyTotal}
        testId="batch-detail-history-pager"
        onPageSizeChange={(size) => {
          setHistoryPageSize(size);
          setHistoryPage(1);
        }}
      />
    </BatchHistory>
  );

  const strip = (
    <ProductStickyStrip prefix="batch-detail" stripRef={stick.strip} barRef={stick.bar} shown={stick.past} isMobile={isMobile}>
      {titleRow(true)}
    </ProductStickyStrip>
  );
  const dialogs = (
    <>
      <ImagePreview target={preview} onClose={() => setPreview(null)} />

      {warehouseId !== undefined && product && (
        <AdjustStockDialog
          warehouseId={warehouseId}
          product={product}
          // The dialog's *Tersedia* is the PRODUCT's units here — the sum of where it sits now. It was given this batch's
          // Siap, a different number under the product's name; the batch's own is *Tersisa*, under it.
          currentOnHand={(data?.places ?? []).reduce((sum, p) => sum + p.onHand, 0n)}
          open={adjusting}
          onOpenChange={setAdjusting}
          // The page's own ProductPlaces answer — mounted closed, the dialog's read of its own was the same one again (#133).
          places={data?.places}
          // Rusak and Hilang take THIS batch — never asked again on its own page (owner: *"kenapa di sesuaikan stok harus
          // pilih batch lagi?"*, the-batch-page-adjusts-its-own-batch); the dialog says it at the top with its units
          // left, and offers only its racks — none until they have been read, never the whole warehouse meanwhile.
          fixedBatch={{
            id: batch.id,
            ready: batch.ready,
            source: isReturn
              ? t("batches.fromReturn")
              : batch.deliveryId > 0n
                ? t("batches.fromRestock", { id: batch.deliveryId.toString() })
                : "",
            rackIds: batchRackIds,
          }}
        />
      )}

      {/* Koreksi Harga — scoped to the OWNING team (the batch's), never this warehouse. */}
      {correctable && warehouseId !== undefined && product?.teamId !== undefined && (
        <CorrectPriceDialog
          open={correcting}
          onOpenChange={setCorrecting}
          batch={{
            id: batch.id,
            teamId: product.teamId,
            warehouseId,
            warehouseName: current.teamName,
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
        prefix="batch-detail"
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
              <PhonePart
                icon={batchSection("placements").icon}
                title={t(batchSection("placements").titleKey)}
                description={t("batchDetail.placementsLine")}
                testId="batch-placements-panel"
              >
                {placements}
              </PhonePart>
            </Stack>
          ),
          history: (
            <Stack gap="2" data-testid="batch-history-panel">
              {/* Its own width, not the row's; no gap where the marks are switched off. */}
              <Box _empty={{ display: "none" }}>{recordMark}</Box>
              {history}
            </Stack>
          ),
          info: <Box data-testid="batch-info-panel">{facts}</Box>,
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
  // A section card, its id, icon and title from `sections.ts`; what it holds is the line under its title.
  const section = (key: BatchSectionKey, children: ReactNode, description?: string) => (
    <Section
      id={batchSectionDomId(key)}
      icon={batchSection(key).icon}
      title={t(batchSection(key).titleKey)}
      description={description}
      testId={`batch-${key}-panel`}
    >
      {children}
    </Section>
  );
  // Watched whole by the sticky bar, which names the product: it shows once the product's card has gone too.
  const heading = arrives(
    0,
    <Stack ref={stick.title} gap="3" minW="0">
      {head}
      {subject}
    </Stack>,
    "batch-detail-enter-heading",
  );
  const main = (
    <>
      {arrives(2, section("placements", placements, t("batchDetail.placementsLine")), "batch-detail-enter-placements")}
      {arrives(3, section("history", history, t("batchDetail.historyLine")), "batch-detail-enter-history")}
    </>
  );
  // Beside Penempatan it arrives with it; under Riwayat, last (info-batch-comes-last).
  const info = arrives(wide ? 2 : 4, section("info", facts), "batch-detail-enter-info");

  return (
    <Box data-testid="batch-detail-page" style={{ ["--detail-header-h" as string]: `${stick.height}px` }}>
      {strip}

      {/* ⚠ `minmax(0, 1fr)` so a wide table scrolls in its own box. */}
      <Grid templateColumns="13rem minmax(0, 1fr)" gap="section" alignItems="start">
        <Box position="sticky" top="calc(var(--detail-header-h, 0px) + 1rem)" {...enterStep(0)}>
          <SectionNav sections={navSections} ariaLabel={t("batchDetail.navLabel")} active={active} onSelect={scrollTo} />
        </Box>

        <Stack ref={areaRef} gap="section" minW="0" w="full">
          {heading}
          {arrives(1, figures, "batch-detail-enter-figures")}
          {wide ? (
            <Grid templateColumns={`minmax(0, 1fr) ${SIDE_COLUMN}`} gap="section" alignItems="start" minW="0">
              <Stack gap="section" minW="0">
                {main}
              </Stack>
              {info}
            </Grid>
          ) : (
            <>
              {main}
              {info}
            </>
          )}
        </Stack>
      </Grid>

      {dialogs}
    </Box>
  );
}
