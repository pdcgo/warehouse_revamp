import { useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Button, Flex, HStack, Heading, Icon, Stack, Table, Text } from "@chakra-ui/react";
import type { ReactNode } from "react";
import { Layers, Plus, SearchX, Tag, Warehouse } from "lucide-react";
import { rpcError } from "../../api/clients";
import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { BatchDateField, BatchExpiryFilter } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { useTeam } from "../../features/team/TeamContext";
import { useTeams } from "../../features/teams/queries";
import { useTeamBatches } from "../../features/products/queries";
import { BatchExplainer } from "../../features/inventory/BatchExplainer";
import {
  BatchArrivedCell,
  BatchNumber,
  BatchPhoneBlock,
  BatchPlaceCell,
  BatchProductCell,
  BatchReadyCell,
  useBatchMoney,
} from "../../features/inventory/BatchRowCells";
import { BatchSummary } from "../../features/inventory/BatchSummary";
import { BatchSourceCell } from "../../features/inventory/BatchSource";
import { ExpirySelect } from "../../features/inventory/ExpirySelect";
import { CorrectPriceDialog } from "../../features/inventory/CorrectPriceDialog";
import { canCorrectPrice } from "../../features/inventory/priceChange";
import { canCreateBatch } from "../../features/restock/createBatch";
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { CompactActions } from "../../components/chrome/CompactActions";
import { RowMenu, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { HoldHint } from "../../components/chrome/HoldHint";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ALL_DATES, DateRangePicker, isAllDates } from "../../components/datetime/DateRangePicker";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatRupiah } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { dateRangeCodec, enumCodec, idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { SELLING_BATCHES_PENDING } from "./pending";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const EXPIRY_CODEC = enumCodec<number>([
  BatchExpiryFilter.UNSPECIFIED,
  BatchExpiryFilter.EXPIRING_SOON,
  BatchExpiryFilter.NO_EXPIRY,
]);
const DATE_FIELD_CODEC = enumCodec<number>([BatchDateField.ARRIVED, BatchDateField.EXPIRING]);

// A control and its ⚠ mark side by side — the control takes the room, the mark its own width.
function Marked({ children, mark }: { children: ReactNode; mark: ReactNode }) {
  return (
    <HStack gap="1" align="center" w="full">
      <Box flex="1" minW="0">
        {children}
      </Box>
      {mark}
    </HStack>
  );
}

// SellingBatchesPage is a SELLING team's Batch list (owner: *"di selling product ada batch"*, then *"halaman yang mirip
// dengan batch di gudang"*, the-selling-team-has-a-batch-list) — every delivery of the team's goods, in every warehouse
// holding them, under Produk beside My Product, Discover and Bundles. The warehouse's own list (BatchesPage) drawn for the
// team that OWNS the goods: whose goods is always this team, so the Tim column and filter become the WAREHOUSE; the racks
// are the warehouse's, so there is no Rak column; the row's ⋯ is the owner's act on a batch, Koreksi Harga, never the
// warehouse's four adjust reasons; and a row opens the batch's page drawn for this team (SellingBatchDetailPage) — the
// warehouse's batch page is the warehouse's.
//
//   Batch ⓘ
//   Stok tim ini yang masuk bersamaan dengan harga yang sama — … di gudang mana pun.
//   [⚠ Belum tersedia (4) ⌄]                                                       ← what it cannot do yet
//   [Batch 82] [Nilai siap Rp 59.576.190] [Kedaluwarsa ≤ 30 hari ⚠4  0]
//   [⌕ Cari batch, restok, resi, produk ⚠1] [🏭 Semua gudang ⌄] [⧗ Semua kedaluwarsa ⌄ ⚠2] [📅 Tiba ⌄ ⚠3] [↺ Reset]
//          Asal           Gudang         Produk             Tiba              Siap      Biaya/pcs  Nilai siap   ⋯
//   #7003  Restok #7003   Gudang Pusat   Minyak Goreng …    5 Okt 13:05       24        Rp 46.500  Rp 1.116.000
//          (🚚 Restok)    [WH-01]        SL-03-ANG-001 ⧉    (⧗ 5 Okt 2027)    Tersedia
//
// On a phone the filters are a sheet and each batch is a block.
//
// BUAT BATCH AT THE RIGHT OF THE TITLE (the-selling-owner-creates-a-batch, point 5 part 1, A) — the restock list's *Restok
// Baru* look (brand, the theme's 36 px, the plus), its icon alone on a phone; for the selling Owner and up only
// (canCreateBatch). It opens the form, the restock form trimmed (RestockFormPage's `createBatch`). A batch it created reads
// *Buat Batch #N* over the teal badge in its Asal (point 5 part 3) — from the batch's own origin (BatchSource).
//
// `createBatchTo` is where the button goes — the route passes `/products/batches/new`; no button without it.
export function SellingBatchesPage({ createBatchTo }: { createBatchTo?: string } = {}) {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const money = useBatchMoney();

  const teamId = current?.teamId;
  const creates = createBatchTo !== undefined && canCreateBatch(current);
  const openCreate = () => {
    if (createBatchTo !== undefined) void navigate(createBatchTo, { state: fromHere(location) });
  };

  // THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url), as the warehouse list's. Only the warehouse narrows
  // the list; the search, the expiry and the dates are held and marked (./pending.ts).
  const [search, setSearch] = useUrlState("q", "", textCodec);
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const [expiry, setExpiry] = useUrlState("expiry", BatchExpiryFilter.UNSPECIFIED, EXPIRY_CODEC);
  const [dateField, setDateField] = useUrlState("date", BatchDateField.ARRIVED, DATE_FIELD_CODEC);
  const [dateRange, setDateRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const query = useTeamBatches({ teamId, warehouseId, page, pageSize });
  const batches = query.data?.batches ?? [];
  const total = query.data?.totalItems ?? 0;
  const loading = query.isPending;

  // Each row NAMES its warehouse — from the picker's own feed, as the product page's Batch section does.
  const warehouses = useTeams({ teamType: TeamType.WAREHOUSE, page: 1, pageSize: 100, reference: true });
  const warehouseOf = (id: bigint) => warehouses.data?.teams.find((w) => w.id === id);
  const warehouseName = (id: bigint) => warehouseOf(id)?.name ?? `#${id}`;

  // How many filters narrow the list — the phone's Filter count, and what turns Reset on.
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    (warehouseId !== 0n ? 1 : 0) +
    (expiry !== BatchExpiryFilter.UNSPECIFIED ? 1 : 0) +
    (isAllDates(dateRange) ? 0 : 1);

  // Any change to a filter restarts at page 1 — the page number belongs to the old question.
  const refilter = (apply: () => void) => {
    apply();
    setPage(1);
  };
  const clearFilters = () =>
    refilter(() => {
      setSearch("");
      setWarehouseId(0n);
      setExpiry(BatchExpiryFilter.UNSPECIFIED);
      setDateRange(ALL_DATES);
      setDateField(BatchDateField.ARRIVED);
    });

  // A ROW OPENS ITS BATCH'S PAGE (owner: *"sesuaikan juga detailnya"*) — this team's, SellingBatchDetailPage — carrying
  // this list, so its back returns here with the filters (a-form-returns-where-it-was-opened). The address names the
  // batch's product too: the page reads the batch through its product's batches.
  const open = (b: StockBatch) =>
    navigate(`/products/batches/${b.id}?product=${b.productId}`, { state: fromHere(location) });

  // KOREKSI HARGA, IN THE ROW'S ⋯ (the-owning-team-revalues-with-a-reason) — the owner's act on a batch, offered as on its
  // product's page: to the team's Owner and Admin, Root and the Administrator, on a batch whose cost is known. Not crucial,
  // so no step button at the row's right (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click).
  const correctable = canCorrectPrice(current);
  const [correcting, setCorrecting] = useState<StockBatch | null>(null);
  const menuTitle = (b: StockBatch) => t("batches.rowMenuTitle", { id: b.id.toString() });
  const menuItems = (b: StockBatch): RowMenuItem[] =>
    correctable && b.costKnown
      ? [
          {
            id: "correct-price",
            label: t("correctPrice.action"),
            icon: Tag,
            testId: `selling-batches-correct-${b.id}`,
            onSelect: () => setCorrecting(b),
          },
        ]
      : [];

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batches.title")}</Heading>
        <Text color="fg.muted">{t("sellingBatches.selectTeam")}</Text>
      </Stack>
    );
  }

  function list() {
    if (batches.length === 0 && !query.isError) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint) — nothing matches: clear the filters; none at all:
      // where batches come from.
      return filtering > 0 ? (
        <EmptyHint
          icon={SearchX}
          title={t("batches.empty")}
          description={t("emptyHint.noMatch")}
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
              {t("common.clearFilters")}
            </Button>
          }
          testId="selling-batches-empty"
        />
      ) : (
        <EmptyHint
          icon={Layers}
          title={t("batches.none")}
          description={t("sellingBatches.noneHint")}
          testId="selling-batches-empty"
        />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH BATCH AS A BLOCK (a-phone-reads-each-line-as-a-block), short as the warehouse list's
      // (a-phone-batch-block-is-short) — with the product named: every one of these is this team's. No SKU and no
      // price × count.
      return (
        <Stack gap="3" data-testid="selling-batches-table">
          {correctable && <HoldHint testId="selling-batches-hold-hint" />}
          {batches.map((b) => (
            <BatchPhoneBlock
              key={b.id.toString()}
              batch={b}
              list="selling-batches"
              place={{ icon: Warehouse, name: warehouseName(b.warehouseId), testId: `selling-batches-warehouse-${b.id}` }}
              showProduct
              menu={{ title: menuTitle(b), items: menuItems(b) }}
              onOpen={() => open(b)}
            />
          ))}
        </Stack>
      );
    }

    return (
      // Eight columns may not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="selling-batches-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader aria-label={t("batches.colBatch")} />
              <Table.ColumnHeader>{t("batches.colSource")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("sellingBatches.colWarehouse")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colProduct")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colArrived")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colReady")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colCost")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colReadyValue")}</Table.ColumnHeader>
              {correctable && <Table.ColumnHeader w="1" aria-label={t("batches.rowActions")} />}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {batches.map((b) => (
              // Its ⋯'s menu, mounted beside the row (RowMenu) — a click on an item never opens the batch.
              <RowMenu
                key={b.id.toString()}
                title={menuTitle(b)}
                items={menuItems(b)}
                testId={`selling-batches-row-menu-${b.id}`}
              >
                {/* It opens its batch, so it lights up under the pointer (a-row-that-opens-its-record-lights-up). */}
                <Table.Row {...ROW_OPENS} data-testid={`selling-batches-row-${b.id}`} onClick={() => open(b)}>
                  {/* No searched piece is marked: this list's search narrows nothing yet (./pending.ts). */}
                  <Table.Cell>
                    <BatchNumber batch={b} list="selling-batches" />
                  </Table.Cell>
                  <Table.Cell>
                    <BatchSourceCell batch={b} testId={`selling-batches-source-${b.id}`} />
                  </Table.Cell>
                  {/* WHERE — the building holding it; whose goods is always this team. */}
                  <Table.Cell minW="6.375rem" maxW="11rem">
                    <BatchPlaceCell
                      name={warehouseName(b.warehouseId)}
                      code={warehouseOf(b.warehouseId)?.teamCode}
                      testId={`selling-batches-warehouse-${b.id}`}
                    />
                  </Table.Cell>
                  <Table.Cell maxW="56">
                    <BatchProductCell batch={b} list="selling-batches" />
                  </Table.Cell>
                  <Table.Cell>
                    <BatchArrivedCell batch={b} list="selling-batches" />
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    <BatchReadyCell batch={b} list="selling-batches" />
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap">
                    {money(b, b.unitCost)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" fontWeight="bold">
                    {money(b, b.readyValue)}
                  </Table.Cell>
                  {correctable && (
                    <Table.Cell textAlign="end">
                      <RowMenuDots label={t("batches.rowActions")} testId={`selling-batches-actions-${b.id}`} />
                    </Table.Cell>
                  )}
                </Table.Row>
              </RowMenu>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid="selling-batches-page">
      {/* THE PAGE NAMES ITSELF, what a batch is one click away on the ? beside the title (the-batch-explainer-sits-by-the-
          title) — the warehouse list's head; *Buat Batch* at its right for the Owner and up (point 5 part 1). */}
      <Flex align="flex-start" gap="card">
        <Stack gap="0" flex="1" minW="0">
          <HStack gap="1">
            <Heading size="md">{t("batches.title")}</Heading>
            <BatchExplainer iconOnly />
          </HStack>
          <Text fontSize="sm" color="fg.muted" data-testid="selling-batches-subtitle">
            {/* On a phone one line — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
            {t(isMobile ? "sellingBatches.subtitleShort" : "sellingBatches.subtitle")}
          </Text>
        </Stack>
        {/* ITS ICON ALONE ON A PHONE (a-phone-header-action-is-an-icon) — the brand fill, the page's committing act. */}
        {creates &&
          (isMobile ? (
            <CompactActions
              menuLabel={t("restock.createBatch.action")}
              actions={[
                {
                  id: "create-batch",
                  label: t("restock.createBatch.action"),
                  icon: Plus,
                  primary: true,
                  testId: "open-create-batch",
                  onClick: openCreate,
                },
              ]}
            />
          ) : (
            // A page's buttons are the theme's size (a-page-button-is-the-default-size) — *Restok Baru*'s look.
            <Button colorPalette="brand" data-testid="open-create-batch" onClick={openCreate}>
              <Icon as={Plus} boxSize="4" />
              {t("restock.createBatch.action")}
            </Button>
          ))}
      </Flex>

      {/* WHAT THIS LIST CANNOT DO YET (features/pending) — the folded strip; each part's ⚠ sits on its control. */}
      <NotImplementedSummary list={SELLING_BATCHES_PENDING} />

      {/* THE FIGURES over the whole filtered set (a-list-summary-is-the-order-lists-card-strip) — how many batches, what
          their ready units are worth, and the warehouse list's third card, how many expire within 30 days: a 0 standing in,
          marked (owner: *"pasang, tapi 0 saja"*, pending: expiringCount). */}
      <BatchSummary
        list="selling-batches"
        count={loading ? "—" : total.toString()}
        readyValue={loading ? "—" : formatRupiah(query.data?.readyValueTotal ?? 0)}
        expiring={loading ? "—" : "0"}
        expiringMark={<NotImplemented list={SELLING_BATCHES_PENDING} id="expiringCount" />}
      />

      {/* THE SHARED FILTER STRIP, the warehouse list's — the search filling the strip, Reset at its end
          (a-list-search-fills-the-strip-and-reset-ends-it); on a phone the rest are a sheet. */}
      <FilterBar testId="selling-batches-filter" active={filtering > 0} count={filtering} onClear={clearFilters} reset>
        <FilterSearch
          value={search}
          onChange={(value) => refilter(() => setSearch(value))}
          placeholder={t("batches.searchPlaceholder")}
          testId="selling-batches-search"
          fill
        />
        {/* The search's mark beside it — on a phone the search is alone in the row, and the strip at the top names it. */}
        {!isMobile && <NotImplemented list={SELLING_BATCHES_PENDING} id="search" />}
        {/* WHICH WAREHOUSE — a search select: there is no ceiling on how many warehouses hold the team's goods. Every
            option is a warehouse, so the pick is its name alone (a-one-type-picker-shows-the-name-alone). */}
        <FilterField w="15rem" testId="selling-batches-warehouse-filter">
          <TeamSelect
            icon={Warehouse}
            teamType={TeamType.WAREHOUSE}
            value={warehouseId > 0n ? warehouseId : undefined}
            placeholder={t("sellingBatches.warehouseAll")}
            showType={false}
            onChange={(id) => refilter(() => setWarehouseId(id))}
          />
        </FilterField>
        <FilterField w="16rem" testId="selling-batches-expiry-field">
          <Marked mark={<NotImplemented list={SELLING_BATCHES_PENDING} id="expiry" />}>
            <ExpirySelect value={expiry} onChange={(v) => refilter(() => setExpiry(v))} />
          </Marked>
        </FilterField>
        <FilterField w="auto">
          <Marked mark={<NotImplemented list={SELLING_BATCHES_PENDING} id="dateRange" />}>
            <DateRangePicker
              value={dateRange}
              testId="selling-batches-date-range"
              fields={[
                { value: BatchDateField.ARRIVED, label: t("batches.dateArrived") },
                { value: BatchDateField.EXPIRING, label: t("batches.dateExpiring") },
              ]}
              field={dateField}
              onFieldChange={(v) => refilter(() => setDateField(v))}
              onChange={(r) => refilter(() => setDateRange(r))}
              sheetOnPhone
            />
          </Marked>
        </FilterField>
      </FilterBar>

      {query.isError && (
        <Text color="error.fg" data-testid="selling-batches-error">
          {rpcError(query.error)}
        </Text>
      )}

      {loading ? (
        <ListSkeleton testId="selling-batches-loading" />
      ) : (
        <Box animationStyle="swap">
          <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
        </Box>
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED, and the pager is always on screen (every-list-pages-with-the-growing-pager,
          the-pager-is-always-on-screen). */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < total}
        resetKey={[search.trim(), warehouseId, expiry, dateField, dateRangeCodec.encode(dateRange), pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="selling-batches-pager"
      />

      {/* KOREKSI HARGA, opened from a row's ⋯ — mounted here beside the list, never inside the row. */}
      {correcting && teamId !== undefined && (
        <CorrectPriceDialog
          open
          onOpenChange={(open) => !open && setCorrecting(null)}
          batch={{
            id: correcting.id,
            teamId,
            warehouseId: correcting.warehouseId,
            warehouseName: warehouseName(correcting.warehouseId),
            productName: correcting.name,
            units: correcting.ready,
            price: correcting.unitCost,
            value: correcting.readyValue,
          }}
        />
      )}
    </Stack>
  );
}
