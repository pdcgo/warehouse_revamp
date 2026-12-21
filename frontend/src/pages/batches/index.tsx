import { useState } from "react";
import type { ElementType } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, HStack, Heading, Span, Stack, Table, Text } from "@chakra-ui/react";
import { Layers, ListChecks, PackageMinus, PackagePlus, PackageX, SearchX } from "lucide-react";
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
import { BatchSource } from "../../features/inventory/BatchSource";
import { SummaryCard, SummaryStrip } from "../../features/orders/SummaryCard";
import { CopyText } from "../../components/chrome/CopyText";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { TeamItem } from "../../components/entity/TeamItem";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ALL_DATES, DateRangePicker, isAllDates, resolveRange } from "../../components/datetime/DateRangePicker";
import { useIsMobile } from "../../layouts/shell";
import { fromHere } from "../../lib/cameFrom";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../lib/datetime";
import { formatRupiah } from "../../lib/money";
import { PRESSABLE } from "../../lib/motion";
import { dateRangeCodec, enumCodec, idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { RackPill } from "../../features/inventory/RackPill";
import { ExpiryLine, ExpiryMark } from "../../features/inventory/BatchExpiry";
import { ExpirySelect } from "../../features/inventory/ExpirySelect";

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
//   Batch
//   Stok yang masuk bersamaan dengan harga yang sama — satu per produk di tiap restok yang diterima.
//   [ⓘ Apa itu batch? ⌄]                                                          ← a-batch-says-what-it-is
//   [Batch 6] [Nilai siap Rp 1.993.900] [Kedaluwarsa ≤ 30 hari 2]                 ← the card strip
//   [⌕ Cari batch, resi, atau produk          ] [Semua tim ⌄] [Semua kedaluwarsa ⌄] [Tiba · semua tanggal] [↺ Reset]
//   Batch            Produk              Tim             Tiba          Siap  Biaya/pcs  Nilai siap  Kedaluwarsa
//   #5031            Beras Pandan …      [TM] Melati     1 Nov 13:05     7  Rp 66.167  Rp 463.169  27 Nov
//   Restok #503 · …  SKU-BERAS-5K
//
// On a phone the filters are a sheet and each batch is a block.
export function BatchesPage() {
  const { current } = useTeam();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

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

  // WHICH BATCH, AND WHERE IT CAME FROM — its own number (the one in a label's QR), and under it the restock it was
  // minted from as a link to it, or that it was a return (a-batch-opens-where-it-came-from). No resi: it is the
  // restock's. One context: the batch's identity is its source. The source is a BADGE (the-batch-source-is-a-badge) —
  // a restock blue, a return purple, each with its icon — and still the way there.
  function batchCell(b: StockBatch) {
    return (
      <Stack gap="1" minW="0" align="start">
        <Text fontWeight="bold" data-testid={`batches-number-${b.id}`}>
          #{b.id.toString()}
        </Text>
        <Text as="span" fontSize="xs" color="fg.muted">
          <BatchSource batch={b} asBadge testId={`batches-source-${b.id}`} />
        </Text>
      </Stack>
    );
  }

  // WHOSE GOODS (a-team-of-a-known-type-shows-no-badge) — a batch's owner is always a selling team, so its type badge
  // said nothing: the small avatar and the name alone.
  const team = (b: StockBatch) => {
    const owner = teamByProduct?.get(b.productId.toString());
    return owner ? (
      <Box data-testid={`batches-team-${b.id}`} minW="0">
        <TeamItem
          size="xs"
          team={{ teamId: owner.id, teamName: owner.name, teamType: owner.type, imageUrl: owner.imageUrl }}
        />
      </Box>
    ) : (
      <Text color="fg.muted">—</Text>
    );
  };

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
      <Flex gap="1.5" align="center" wrap="nowrap" title={codes.join(", ")} data-testid={`batches-racks-${b.id}`}>
        {codes.slice(0, 2).map((code) => rackPill(b, code))}
        {more > 0 && (
          <Span color="fg.muted" fontSize="sm" whiteSpace="nowrap">
            +{more}
          </Span>
        )}
      </Flex>
    );
  }

  const money = (b: StockBatch, v: number) => (b.costKnown ? formatRupiah(v) : t("batches.costUnknown"));

  // WHETHER ANYTHING IS LEFT (habis-is-red-and-tersedia-green) — every batch says it: Habis in red at 0 (a depleted
  // batch keeps its row: its history is still there), Tersedia in green while units are left.
  const stockBadge = (b: StockBatch) =>
    b.ready === 0n ? (
      <Badge colorPalette="error" data-testid={`batches-depleted-${b.id}`}>
        {t("batches.depleted")}
      </Badge>
    ) : (
      <Badge colorPalette="success" data-testid={`batches-available-${b.id}`}>
        {t("batches.available")}
      </Badge>
    );

  // READY — what is left of the batch, its badge under it.
  const ready = (b: StockBatch) => (
    <Stack gap="1" align="end">
      <Text fontWeight="bold" data-testid={`batches-ready-${b.id}`}>
        {b.ready.toString()}
      </Text>
      {stockBadge(b)}
    </Stack>
  );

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
      //
      //   #5031 (Tersedia)                         5 Des 12:55  ⋯
      //   [TM] Toko Melati
      //   Siap 7 · Rp 463.169
      //   (🚚 Restok #503)                  (⧗ 31 Des · 20 hari lagi)
      return (
        <Stack gap="3" data-testid="batches-table">
          {batches.map((b) => (
            <Stack
              key={b.id.toString()}
              data-testid={`batches-row-${b.id}`}
              borderWidth="1px"
              borderRadius="md"
              p="4"
              gap="2"
              // It opens the batch, so it lights up and gives a little under a thumb (a-table-row-lights-up).
              {...PRESSABLE}
              onClick={() => open(b)}
            >
              <Flex align="center" gap="2">
                <Text fontWeight="bold" data-testid={`batches-number-${b.id}`}>
                  #{b.id.toString()}
                </Text>
                {stockBadge(b)}
                <Text fontSize="xs" color="fg.muted" ms="auto" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(b.createdAtUnix)}>
                  {formatUnixDateTimeShort(b.createdAtUnix)}
                </Text>
                {/* Its ⋯ — the four reasons as a sheet from the bottom. */}
                <RowMenuButton
                  title={menuTitle(b)}
                  items={menuItems(b)}
                  label={t("batches.rowActions")}
                  testId={`batches-actions-${b.id}`}
                  menuTestId={`batches-row-menu-${b.id}`}
                />
              </Flex>
              {team(b)}
              {/* What is left and what it is worth — no price × count. */}
              <Text fontSize="sm">
                {t("batches.colReady")}{" "}
                <Span fontWeight="bold" data-testid={`batches-ready-${b.id}`}>
                  {b.ready.toString()}
                </Span>
                <Span color="fg.muted">{" · "}</Span>
                <Span fontWeight="bold" data-testid={`batches-ready-value-${b.id}`}>
                  {money(b, b.readyValue)}
                </Span>
              </Text>
              <Flex align="center" gap="2" fontSize="xs" color="fg.muted">
                {/* Where it came from — the same badge as a desktop row's (the-batch-source-is-a-badge). */}
                <Text as="span" flex="1" minW="0">
                  <BatchSource batch={b} asBadge testId={`batches-source-${b.id}`} />
                </Text>
                {/* Its expiry in words — a thumb has no hover for the desktop's icon tooltip: quiet, or a badge once it
                    needs looking at (the-batch-expiry-is-an-icon-under-tiba). */}
                <Flex flexShrink={0}>
                  <ExpiryLine unix={b.expiresOnUnix} testId={`batches-expiry-${b.id}`} />
                </Flex>
              </Flex>
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      // Eight columns may not fit every window — the table scrolls inside its own box, never the page.
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        <Table.Root size="sm" data-testid="batches-table">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("batches.colBatch")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colProduct")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("batches.colTeam")}</Table.ColumnHeader>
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
                {/* A ROW LIGHTS UP UNDER THE POINTER (a-batch-row-lights-up) — every cell in bg.muted, so a batch's
                    figures read across its columns; the cells turn in the hover beat (theme.ts). */}
                <Table.Row
                  cursor="pointer"
                  _hover={{ "& > td": { bg: "bg.muted" } }}
                  data-testid={`batches-row-${b.id}`}
                  onClick={() => open(b)}
                >
                  <Table.Cell>{batchCell(b)}</Table.Cell>
                  {/* The product — its name, its SKU under it (one context, two lines); the SKU copies, without opening
                      the batch (sku-is-copyable). */}
                  <Table.Cell maxW="56">
                    <Text lineClamp={1} title={b.name}>
                      {b.name}
                    </Text>
                    <Text as="span" fontSize="xs" color="fg.muted">
                      <CopyText value={b.productCode} fontSize="xs" testId={`batches-sku-${b.id}`} />
                    </Text>
                  </Table.Cell>
                  {/* The catalogue OWNER (#142) — a warehouse holds several teams' goods; shown the way a team is
                      shown everywhere (TeamItem). Distinct from the supplier who delivered them. */}
                  <Table.Cell>{team(b)}</Table.Cell>
                  {/* Arrived = when the batch was minted, which is when the delivery was accepted — short, with its time
                      (a-table-date-is-short-and-every-time-is-wib). Its expiry is an icon under it, the words in its
                      tooltip (the-batch-expiry-is-an-icon-under-tiba): quiet, or in a badge once it needs looking at. */}
                  <Table.Cell>
                    <Stack gap="1" align="start">
                      <Text fontSize="xs" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(b.createdAtUnix)} data-testid={`batches-when-${b.id}`}>
                        {formatUnixDateTimeShort(b.createdAtUnix)}
                      </Text>
                      <ExpiryMark unix={b.expiresOnUnix} testId={`batches-expiry-${b.id}`} />
                    </Stack>
                  </Table.Cell>
                  <Table.Cell textAlign="end">{ready(b)}</Table.Cell>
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
      <Stack gap="1">
        <HStack gap="1">
          <Heading size="md">{t("batches.title")}</Heading>
          <BatchExplainer iconOnly />
        </HStack>
        <Text fontSize="sm" color="fg.muted" data-testid="batches-subtitle">
          {t("batches.subtitle")}
        </Text>
      </Stack>

      {/* THE FIGURES, the order list's card strip (a-list-summary-is-the-order-lists-card-strip) — over the whole
          filtered set, not the page: how many batches, what their ready units are worth, how many expire within 30
          days. */}
      <SummaryStrip testId="batches-summary">
        <SummaryCard
          emphasis
          label={t("batches.statBatches")}
          value={<Span data-testid="batches-stat-count">{loading ? "—" : total.toString()}</Span>}
          note={t("batches.statBatchesNote")}
          testId="batches-stat-batches"
        />
        <SummaryCard
          label={t("batches.statReadyValue")}
          value={<Span data-testid="batches-stat-value">{loading ? "—" : formatRupiah(res?.readyValueTotal ?? 0)}</Span>}
          note={t("batches.statReadyValueNote")}
          testId="batches-stat-ready-value"
        />
        <SummaryCard
          label={t("batches.statExpiring")}
          value={
            <Span color={expiring > 0n ? "warning.fg" : undefined} data-testid="batches-stat-expiring">
              {loading ? "—" : expiring.toString()}
            </Span>
          }
          note={t("batches.statExpiringNote")}
          testId="batches-stat-expiring-card"
        />
      </SummaryStrip>

      {/* THE SHARED FILTER STRIP (a-phone-filters-from-a-sheet, every-filter-clears-from-its-own-x) — the search stays in
          the row on a phone; the expiry and the dates are in the sheet. On a desktop the search takes all the room the
          strip leaves, and Reset — there from the start, off while nothing narrows — ends it at the right (owner: *"filter
          search full, reset button di kanan sendiri"*, a-list-search-fills-the-strip-and-reset-ends-it):

            [⌕ Cari batch, resi, atau produk               ] [Semua tim ⌄] [Semua kedaluwarsa ⌄] [📅 Tiba ⌄] [↺ Reset] */}
      <FilterBar testId="batches-filter" active={filtering > 0} count={filtering} onClear={clearFilters} reset>
        <SettledSearch
          word={search}
          onSearch={(word) => refilter(() => setSearch(word))}
          placeholder={t("batches.searchPlaceholder")}
          testId="batches-search"
          fill
        />
        {/* WHOSE GOODS (owner: *"oke, kasih tim"*) — a warehouse holds several selling teams' stock. A search select: there
            is no ceiling on how many teams. Every option is a selling team, so the pick is its name alone
            (a-one-type-picker-shows-the-name-alone). Held in the URL; the server narrows the list to that team's batches
            (the-batch-list-filters-by-team). */}
        <FilterField w="15rem" testId="batches-team-filter">
          <TeamSelect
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
