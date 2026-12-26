import { useState } from "react";
import type { ElementType } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Box, Button, Flex, HStack, Heading, Span, Stack, Table, Text } from "@chakra-ui/react";
import { Hourglass, Layers, ListChecks, PackageMinus, PackagePlus, PackageX, SearchX, Users, Wallet } from "lucide-react";
import { rpcError } from "../../api/clients";
import type { StockBatch } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { BatchDateField, BatchExpiryFilter } from "../../gen/warehouse/inventory/v1/inventory_pb";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../../features/team/TeamContext";
import type { AdjustReason } from "../../features/inventory/AdjustStockDialog";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { BatchAdjust } from "./components/BatchAdjust";
import { useWarehouseBatches } from "../../features/inventory/queries";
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
import { NotImplemented } from "../../features/pending/NotImplemented";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { IconHint } from "../../components/feedback/IconHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ALL_DATES, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatRupiah } from "../../lib/money";
import { ROW_OPENS } from "../../lib/motion";
import { dateRangeCodec, enumCodec, idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { RackPill } from "../../features/inventory/RackPill";
import { BatchSourceCell } from "../../features/inventory/BatchSource";
import { ExpirySelect } from "../../features/inventory/ExpirySelect";
import { BATCHES_PENDING } from "./pending";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const EXPIRY_CODEC = enumCodec<number>([
  BatchExpiryFilter.UNSPECIFIED,
  BatchExpiryFilter.EXPIRING_SOON,
  BatchExpiryFilter.NO_EXPIRY,
]);
const DATE_FIELD_CODEC = enumCodec<number>([BatchDateField.ARRIVED, BatchDateField.EXPIRING]);

// BatchesPage is the warehouse-wide list of every stock batch (#209) — a cost layer per delivery line,
// browsable by receipt/batch number and by expiry, so a manager can find what is running out.
//
// ON THE SCREEN RULES (owner: *"inisiasi dan kasih keterangan batch itu apa"*, the-batches-follow-the-screen-rules):
//
//   Batch (?)                                                                      ← a-batch-says-what-it-is
//   Stok yang masuk bersamaan dengan harga yang sama — satu per produk di tiap restok yang diterima.
//   [Batch 6] [Nilai siap Rp 1.993.900] [Kedaluwarsa ≤ 30 hari 2]                 ← the card strip
//   [⌕ Cari batch, restok, resi, produk    ] [👥 Semua tim ⌄] [⧗ Semua kedaluwarsa ⌄] [Tiba · semua tanggal] [↺ Reset]
//          Asal          Tim           Produk              Tiba          Siap      Biaya/pcs  Nilai siap  Rak
//   #5031  Restok #503   Toko Melati   Beras Pandan …      9 Jun 10:00   7         Rp 66.167  Rp 463.169  (▦ A-01-1)  ⋯
//          (🚚 Restok)   [SL-01]       SKU-BERAS-5K ⧉      (⧗ 5 Jul)     Tersedia
//
// On a phone the filters are a sheet and each batch is a block.
export function BatchesPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  const money = useBatchMoney();

  const isWarehouse = current?.teamType === TeamType.WAREHOUSE;
  const warehouseId = isWarehouse ? current?.teamId : undefined;

  // THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a batch, opens the same
  // narrowed list.
  const [search, setSearch] = useUrlState("q", "", textCodec);
  // Whose goods (the-batch-list-filters-by-team) — the server narrows the list, its pages and its figures to that team's.
  const [teamId, setTeamId] = useUrlState("team", 0n, idCodec);
  const [expiry, setExpiry] = useUrlState("expiry", BatchExpiryFilter.UNSPECIFIED, EXPIRY_CODEC);
  const [dateField, setDateField] = useUrlState("date", BatchDateField.ARRIVED, DATE_FIELD_CODEC);
  const [dateRange, setDateRange] = useUrlState("range", ALL_DATES, dateRangeCodec);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // Typed, then settled — a word is one request to the server, not one per key. The search box settles it itself
  // (SettledSearch, #500), so a key draws the box alone, never this page.
  const term = search.trim();
  const { fromUnix, toUnix } = resolveRange(dateRange);
  const query = useWarehouseBatches({
    warehouseId,
    search: term,
    supplierId: 0n,
    ownerTeamId: teamId,
    expiry,
    // A range with no bound chosen applies to nothing, so send UNSPECIFIED unless a bound is set.
    dateField: isAllDates(dateRange) ? BatchDateField.UNSPECIFIED : dateField,
    fromUnix,
    toUnix,
    page,
    pageSize,
  });
  const res = query.data?.res;
  const teamByProduct = query.data?.teamByProductId;
  const batches = res?.batches ?? [];
  const total = Number(res?.pageInfo?.totalItems ?? 0n);
  const loading = query.isPending;
  const expiring = res?.expiringSoonCount ?? 0n;

  // EACH ROW NAMES THE RACKS ITS PRODUCT SITS ON (the-expiry-report-is-the-batch-list, the-expiry-prototypes-are-
  // accepted): where the product is now in this warehouse (product_placements — a rack counts per product, never per
  // batch), so the crew finds what expires. The list's own read carries them (`StockBatch.rack_codes`, one statement per
  // page), in the pick walk's order, and none for a batch with nothing left.
  const racksOf = (b: StockBatch) => b.rackCodes;

  // How many filters narrow the list — the phone's Filter count, and what turns Reset on.
  const filtering =
    (search.trim() !== "" ? 1 : 0) +
    (teamId !== 0n ? 1 : 0) +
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
      setTeamId(0n);
      setExpiry(BatchExpiryFilter.UNSPECIFIED);
      setDateRange(ALL_DATES);
      setDateField(BatchDateField.ARRIVED);
    });

  // A batch's page, carrying this list — so its back returns here with the filters (a-form-returns-where-it-was-opened).
  const open = (b: StockBatch) => navigate(`/inventories/batches/${b.id}`, { state: fromHere(location) });

  // A ROW'S ACTIONS ARE THE FOUR REASONS, ALL IN ITS ⋯ (owner: *"kasih action, 4 alasan penyesuaian jadi actionnya, apa
  // memungkinkan? semua ellipsis"*, a-batchs-row-adjusts-by-its-four-reasons) — none crucial, so no step button at the
  // row's right; each opens the batch page's Sesuaikan Stok on THIS batch and on its reason. Not while the admin team
  // monitors the warehouse (the-admin-team-monitors-read-only), as the batch page's Sesuaikan.
  //
  //   ┌ Batch #5031 ─────┐
  //   │ ☑ Hitung Ulang   │   the product's shelf counted again
  //   │ ⊠ Rusak          │   this batch's units, damaged      — greyed on a batch with nothing left: Habis
  //   │ ⊟ Hilang         │   this batch's units, missing      — the same
  //   │ ⊞ Ditemukan      │   units found, waiting for approval
  //   └──────────────────┘
  const writes = canWrite(current);
  const [adjusting, setAdjusting] = useState<{ batchId: bigint; reason: AdjustReason } | null>(null);
  const menuTitle = (b: StockBatch) => t("batches.rowMenuTitle", { id: b.id.toString() });
  function menuItems(b: StockBatch): RowMenuItem[] {
    if (!writes) return [];

    const item = (reason: AdjustReason, label: string, icon: ElementType, takesUnits = false): RowMenuItem => ({
      id: reason,
      label: t(label),
      icon,
      testId: `batches-adjust-${reason}-${b.id}`,
      // Rusak and Hilang take this batch's units — a batch with none left has none to take.
      disabled: takesUnits && b.ready === 0n,
      hint: takesUnits && b.ready === 0n ? t("batches.depleted") : undefined,
      onSelect: () => setAdjusting({ batchId: b.id, reason }),
    });

    return [
      item("recount", "batches.adjustRecount", ListChecks),
      item("damaged", "batches.adjustDamaged", PackageX, true),
      item("lost", "batches.adjustLost", PackageMinus, true),
      item("found", "batches.adjustFound", PackagePlus),
    ];
  }

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batches.title")}</Heading>
        <Text color="fg.muted">{t("batches.selectTeam")}</Text>
      </Stack>
    );
  }

  if (!isWarehouse) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("batches.title")}</Heading>
        <Text color="fg.muted" data-testid="batches-not-warehouse">
          {t("batches.warehouseOnly")}
        </Text>
      </Stack>
    );
  }

  // WHOSE GOODS — a batch's owner is always a selling team, so no type badge (a-team-of-a-known-type-shows-no-badge).
  const ownerOf = (b: StockBatch) => teamByProduct?.get(b.productId.toString());

  // A RACK IS A PILL (owner: *"rak badge"*, the-batch-lists-racks-are-pills) — the pick page's, the racks menu's icon and
  // the code bold (a-rack-is-a-pill-with-the-rack-icon); no units: a rack counts per product, not per batch.
  const rackPill = (b: StockBatch, code: string) => (
    <RackPill key={code} label={code} testId={`batches-rack-${b.id}-${code}`} />
  );

  // THE RACKS CELL — its first two racks and how many more (all on its hover), on one line; a dash when the batch has
  // nothing left to find (Habis), or the product sits on no rack.
  function racksCell(b: StockBatch) {
    const codes = racksOf(b);
    if (codes.length === 0) {
      return (
        <Text color="fg.muted" data-testid={`batches-racks-${b.id}`}>
          —
        </Text>
      );
    }
    const more = codes.length - 2;
    return (
      <Flex gap="1.5" align="center" wrap="nowrap" data-testid={`batches-racks-${b.id}`}>
        {codes.slice(0, 2).map((code) => rackPill(b, code))}
        {more > 0 && (
          <IconHint hint={codes.join(", ")} testId={`batches-racks-${b.id}-hint`}>
            <Span color="fg.muted" fontSize="sm" whiteSpace="nowrap">
              +{more}
            </Span>
          </IconHint>
        )}
      </Flex>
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
          testId="batches-empty"
        />
      ) : (
        <EmptyHint icon={Layers} title={t("batches.none")} description={t("batches.noneHint")} testId="batches-empty" />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH BATCH AS A BLOCK (a-phone-reads-each-line-as-a-block), and only what a thumb needs
      // (a-phone-batch-block-is-short) — no product name, no SKU, no racks, no price × count: those are on the batch's
      // page.
      return (
        <Stack gap="3" data-testid="batches-table">
          {batches.map((b) => (
            <BatchPhoneBlock
              key={b.id.toString()}
              batch={b}
              list="batches"
              term={term}
              place={{ icon: Users, name: ownerOf(b)?.name, testId: `batches-team-${b.id}` }}
              // Its ⋯ — the four reasons as a sheet from the bottom.
              menu={
                <RowMenuButton
                  title={menuTitle(b)}
                  items={menuItems(b)}
                  label={t("batches.rowActions")}
                  testId={`batches-actions-${b.id}`}
                  menuTestId={`batches-row-menu-${b.id}`}
                />
              }
              onOpen={() => open(b)}
            />
          ))}
        </Stack>
      );
    }

    return (
      // Nine columns may not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="batches-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader aria-label={t("batches.colBatch")} />
              <Table.ColumnHeader>{t("batches.colSource")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colTeam")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colProduct")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colArrived")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colReady")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colCost")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("batches.colReadyValue")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colRacks")}</Table.ColumnHeader>
              {writes && <Table.ColumnHeader w="1" aria-label={t("batches.rowActions")} />}
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {batches.map((b) => (
              // Its ⋯'s menu, mounted beside the row (RowMenu) — a click on an item never opens the batch.
              <RowMenu key={b.id.toString()} title={menuTitle(b)} items={menuItems(b)} testId={`batches-row-menu-${b.id}`}>
                {/* It opens its batch, so it lights up under the pointer (a-row-that-opens-its-record-lights-up). */}
                <Table.Row {...ROW_OPENS} data-testid={`batches-row-${b.id}`} onClick={() => open(b)}>
                  <Table.Cell>
                    <BatchNumber batch={b} list="batches" term={term} />
                  </Table.Cell>
                  <Table.Cell>
                    <BatchSourceCell batch={b} testId={`batches-source-${b.id}`} term={term} />
                  </Table.Cell>
                  {/* The catalogue OWNER (#142) — a warehouse holds several teams' goods. Distinct from the supplier who
                      delivered them. */}
                  <Table.Cell minW="6.375rem" maxW="11rem">
                    <BatchPlaceCell name={ownerOf(b)?.name} code={ownerOf(b)?.teamCode} testId={`batches-team-${b.id}`} />
                  </Table.Cell>
                  <Table.Cell maxW="56">
                    <BatchProductCell batch={b} list="batches" term={term} />
                  </Table.Cell>
                  <Table.Cell>
                    <BatchArrivedCell batch={b} list="batches" />
                  </Table.Cell>
                  <Table.Cell textAlign="end">
                    <BatchReadyCell batch={b} list="batches" />
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap">
                    {money(b, b.unitCost)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap" fontWeight="bold">
                    {money(b, b.readyValue)}
                  </Table.Cell>
                  {/* RAK — what is left, what it is worth, and where to go for it. */}
                  <Table.Cell>{racksCell(b)}</Table.Cell>
                  {writes && (
                    <Table.Cell textAlign="end">
                      <RowMenuDots label={t("batches.rowActions")} testId={`batches-actions-${b.id}`} />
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
    // The page arrives — a fade and a short rise (motion-is-small-quick-and-shared).
    <Stack gap="section" animationStyle="enter" data-testid="batches-page">
      {/* THE PAGE NAMES ITSELF (the-desktop-shell-has-no-top-bar), with what a batch is in a line under it — and the
          whole answer one click away (a-batch-says-what-it-is), on a ? BESIDE THE TITLE, at the word it explains (owner:
          *"di list batch, kamu ada ide di mana menaruh apa itu batch, selain posisi sekarang"*, then *"A"*,
          the-batch-explainer-sits-by-the-title) — it had a line of its own under the subtitle. No team badge: the
          switcher names the team. */}
      <Stack gap="0">
        <HStack gap="1">
          <Heading size="md">{t("batches.title")}</Heading>
          <BatchExplainer iconOnly />
        </HStack>
        <Text fontSize="sm" color="fg.muted" data-testid="batches-subtitle">
          {/* On a phone one line — a shorter sentence, not the long one cut (a-phone-subtitle-is-one-short-line). */}
          {t(isMobile ? "batches.subtitleShort" : "batches.subtitle")}
        </Text>
      </Stack>

      <NotImplementedSummary list={BATCHES_PENDING} />

      {/* THE FIGURES, the order list's card strip (a-list-summary-is-the-order-lists-card-strip) — over the whole
          filtered set, not the page: how many batches, what their ready units are worth, how many expire within 30
          days. */}
      <SummaryStrip testId="batches-summary">
        <SummaryCard
          emphasis
          large
          small={isMobile}
          icon={Layers}
          // On a phone the lead card takes the first row whole, the other two share the one under it.
          wide={isMobile}
          label={t("batches.statBatches")}
          value={<Span data-testid="batches-stat-count">{loading ? "—" : total.toString()}</Span>}
          note={t("batches.statBatchesNote")}
          testId="batches-stat-batches"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Wallet}
          label={t("batches.statReadyValue")}
          value={<Span data-testid="batches-stat-value">{loading ? "—" : formatRupiah(res?.readyValueTotal ?? 0)}</Span>}
          note={t("batches.statReadyValueNote")}
          testId="batches-stat-ready-value"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Hourglass}
          tone={expiring > 0n ? "warning" : undefined}
          label={t("batches.statExpiring")}
          value={<Span data-testid="batches-stat-expiring">{loading ? "—" : expiring.toString()}</Span>}
          note={t("batches.statExpiringNote")}
          testId="batches-stat-expiring-card"
        />
      </SummaryStrip>

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet, every-filter-clears-from-its-own-x) — the search stays in
          the row on a phone; the expiry and the dates are in the sheet. On a desktop the search takes all the room the
          strip leaves, and Reset — there from the start, off while nothing narrows — ends it at the right (owner: *"filter
          search full, reset button di kanan sendiri"*, a-list-search-fills-the-strip-and-reset-ends-it):

            [⌕ Cari batch, restok, resi, produk ⚠1] [👥 Semua tim ⌄] [⧗ Semua kedaluwarsa ⌄] [📅 Tiba ⌄] [↺ Reset] */}
      <FilterBar testId="batches-filter" active={filtering > 0} count={filtering} onClear={clearFilters} reset>
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("batches.searchPlaceholder")}
          testId="batches-search"
          fill
        />
        {/* Its mark beside it — on a phone the search is alone in the row, and the strip at the top names it. */}
        {!isMobile && <NotImplemented list={BATCHES_PENDING} id="search" />}
        {/* WHOSE GOODS (owner: *"oke, kasih tim"*) — a warehouse holds several selling teams' stock. A search select: there
            is no ceiling on how many teams. Every option is a selling team, so the pick is its name alone
            (a-one-type-picker-shows-the-name-alone). Held in the URL; the server narrows the list to that team's batches
            (the-batch-list-filters-by-team). */}
        <FilterField w="15rem" testId="batches-team-filter">
          <TeamSelect
            icon={Users}
            optionCode
            teamType={TeamType.SELLING}
            value={teamId > 0n ? teamId : undefined}
            placeholder={t("batches.teamAll")}
            showType={false}
            onChange={(id) => refilter(() => setTeamId(id))}
          />
        </FilterField>
        <FilterField w="14rem" testId="batches-expiry-field">
          <ExpirySelect value={expiry} onChange={(v) => refilter(() => setExpiry(v))} />
        </FilterField>
        {/* Date range on the Arrived or Expiring date (#217/#225) — the date type and the window are one control, one
            panel (a-date-type-is-picked-inside-the-range-panel): find what came in, or expires, in a window. */}
        <FilterField w="auto">
          <DateRangePicker
            value={dateRange}
            testId="batches-date-range"
            fields={[
              { value: BatchDateField.ARRIVED, label: t("batches.dateArrived") },
              { value: BatchDateField.EXPIRING, label: t("batches.dateExpiring") },
            ]}
            field={dateField}
            onFieldChange={(v) => refilter(() => setDateField(v))}
            onChange={(r) => refilter(() => setDateRange(r))}
            sheetOnPhone
          />
        </FilterField>
      </FilterBar>

      {query.isError && (
        <Text color="error.fg" data-testid="batches-error">
          {rpcError(query.error)}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE, and the rows fade in over it (motion-is-small-quick-and-shared). */}
      {loading ? (
        <ListSkeleton testId="batches-loading" />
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
        resetKey={[term, teamId, expiry, dateField, dateRangeCodec.encode(dateRange), pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="batches-pager"
      />

      {/* SESUAIKAN STOK, opened from a row's ⋯ — mounted here beside the list, never inside the row; a fresh one per pick,
          so it opens on the reason picked. */}
      {adjusting && warehouseId !== undefined && (
        <BatchAdjust
          key={`${adjusting.batchId}-${adjusting.reason}`}
          warehouseId={warehouseId}
          batchId={adjusting.batchId}
          reason={adjusting.reason}
          onClose={() => setAdjusting(null)}
        />
      )}
    </Stack>
  );
}
