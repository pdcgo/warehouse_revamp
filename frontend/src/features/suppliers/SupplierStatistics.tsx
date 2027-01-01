import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Stack, Table, Tabs, Text } from "@chakra-ui/react";

import { ChartColumn, Package } from "lucide-react";
import { FilterBar, FilterField } from "../../components/chrome/FilterBar";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { DateRangePicker, LAST_MONTH } from "../../components/datetime/DateRangePicker";
import type { DateRange } from "../../components/datetime/DateRangePicker";
import { PERIOD_GRAINS, PeriodGrainPicker } from "../../components/datetime/PeriodGrainPicker";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { useIsMobile } from "../../layouts/shell";
import { MAX_PERIOD_DAYS, type PeriodGrain, spanDays } from "../../lib/period";
import { dateRangeCodec, idCodec, oneOfCodec, useUrlState } from "../../lib/urlState";
import { jakartaWindowOf } from "../../lib/jakartaDay";
import { formatPeriod } from "../../lib/datetime";
import { useCanWrite, useTeam } from "../team/TeamContext";
import {
  type SupplierFigurePoint,
  type SupplierProductRow,
  useSupplierFigureSeries,
  useSupplierFiguresByProduct,
  useSupplierHeadline,
} from "./analytics";
import { FigureBlock, FigureCells, FigureHeaders, FiguresSummary, RestockTeamFilter } from "./FigureParts";
import { SupplierTabExport } from "./SupplierTabExport";
import { useStatisticsExport } from "./exports";
import { ProductListItem } from "../../components/products/ProductListItem";
import { unitsReceived } from "./figures";

const PAGE_SIZE = 10;

const GRAIN_CODEC = oneOfCodec(PERIOD_GRAINS);

export const description =
  "A supplier's Statistics tab — on the manage detail and the discover detail alike. Two views of the same window: Over Time (the figures per day, month or year, newest first, quiet periods included) and By Product. Both read whose restocks (every team's, or one picked selling team's) over a period, under the window's six figures as a headline; only Over Time has a grain. Folded from the restock's accept, so a figure can lag an accept by the broker's delivery.";

export interface SupplierStatisticsProps {
  /** Any team's supplier — its figures count every team's restocks from it. */
  supplierId: bigint;
  /**
   * The page's Gudang terkait chip (a-supplier-page-is-scoped-by-its-warehouses): every figure — the headline, both views
   * and the Export — reads only that warehouse's restocks and sales (the-supplier-reports-carry-the-warehouse). 0n, or
   * none, is every warehouse — their sum, the figures the tab read before.
   */
  warehouseId?: bigint;
  /**
   * The reads' scope — absent = the current team. The admin team's supplier page passes the team that KEEPS the supplier:
   * the admin team's own id is refused on one supplier's reads (the-admin-team-manages-every-teams-suppliers, *the server*).
   */
  teamId?: bigint;
  /**
   * The tab's Export may be offered (default yes). The admin team's supplier page passes false when the CURRENT team is
   * the admin team: SupplierFigureExport stores a file, so the server refuses it to the admin team.
   */
  exportable?: boolean;
}

type StatisticsView = "time" | "product";

// SupplierStatistics is a supplier's STATISTICS tab (the-figures-are-a-statistics-tab-and-a-supplier-report): what was
// restocked from it, and how much of that was lost or broken on the way, over a period.
//
// TWO VIEWS, each its own page within the tab (owner: *"dari waktu dan per produk bedakan halamannya"*,
// `the-statistics-tab-is-two-views`) — they were two tables stacked, the second under a pager of the first:
//
//   Per Periode | Per Produk                                          ← which view — a tab row, over the filters (the-first-view-is-per-periode)
//   [Semua tim ⌄] [30 hari terakhir ⌄] [Harian|Bulanan|Tahunan]     ← the grain right of the window, Over Time only
//   Total · Direstok · Hilang · Rusak                                 ← the headline: the whole window, both views
//   the view's table, and its pager
//
// The team and the window are the tab's, so switching view keeps them: the same question, read by period or by item.
//
// ⚠ EVERY TEAM'S RESTOCKS by default (every-selling-team-sees-every-teams-figures) — a broken rate is worth most to
// the team that has NOT bought there yet — narrowed to one selling team by a picker (the-team-filter-picks-any-selling-team).
//
// ⚠ FOLDED, NOT LIVE: the figures are supplier_service's fold of *Restock Accepted* (the-report-is-processed-like-settlement),
// so an accept a moment ago can take a moment to appear.
//
// UNDER A WAREHOUSE CHIP the page hands in (the-supplier-reports-carry-the-warehouse) every read carries it: a restock
// counts at the warehouse it was received at, a sale at the warehouse it was taken from, at the same line prices.
export function SupplierStatistics({ supplierId, warehouseId = 0n, teamId: scopeTeamId, exportable = true }: SupplierStatisticsProps) {
  const isMobile = useIsMobile();
  const { current } = useTeam();
  const { t } = useTranslation();

  // Per Periode or Per Produk is a VIEW, not a filter — it stays on screen only.
  const [view, setView] = useState<StatisticsView>("time");
  // THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — `stat.`-prefixed, since the Toko and Produk tabs
  // share the detail page's route and keep their own.
  const [grain, setGrain] = useUrlState<PeriodGrain>("stat.grain", "day", GRAIN_CODEC);
  const [range, setRange] = useUrlState<DateRange>("stat.range", LAST_MONTH, dateRangeCodec);
  // Whose restocks — 0n is every team's.
  const [restockTeamId, setRestockTeamId] = useUrlState("stat.team", 0n, idCodec);
  const [seriesPage, setSeriesPage] = useState(1);
  const [productPage, setProductPage] = useState(1);

  // Another warehouse chip is a new question too — back to the first page of both views. The chip is the page's, so the
  // reset happens here, while rendering, the moment a new one arrives.
  const [pagesOf, setPagesOf] = useState(warehouseId);
  if (pagesOf !== warehouseId) {
    setPagesOf(warehouseId);
    setSeriesPage(1);
    setProductPage(1);
  }

  // A new window, grain or team filter is a new question — back to the first page of whatever it changes.
  const pickGrain = (next: PeriodGrain) => {
    setGrain(next);
    setSeriesPage(1);
  };

  const pickRange = (next: DateRange) => {
    setRange(next);
    setSeriesPage(1);
    setProductPage(1);
  };

  const pickTeam = (next: bigint) => {
    setRestockTeamId(next);
    setSeriesPage(1);
    setProductPage(1);
  };

  const { from, to } = jakartaWindowOf(range);
  // A YEAR AT MOST, at every grain (a-metric-reads-at-most-a-year; backlog #131): a range over 366 days — picked by hand
  // on the calendar, or a hand-edited `stat.range` — is never sent, since supplier_service refuses it
  // (`san_metric.CheckRange`); the line under the picker says so, as on the Supplier Report. Kept as picked, never
  // trimmed. Every read is `listQueryWhile(valid)` (analytics.ts), so the last window's figures do not stay under it.
  const span = spanDays(from, to);
  const tooLong = span > MAX_PERIOD_DAYS;
  const valid = from !== "" && to !== "" && from <= to && !tooLong;

  const teamId = scopeTeamId ?? current?.teamId;

  // The headline is read on BOTH views — the whole window, whichever way it is cut — and keyed without either page.
  const headline = useSupplierHeadline({ teamId, supplierId, from, to, valid, restockTeamId, warehouseId });
  // Each view's table only once that view is open — nobody waits on a table they are not looking at.
  const series = useSupplierFigureSeries({
    teamId,
    supplierId,
    from,
    to,
    valid: valid && view === "time",
    restockTeamId,
    warehouseId,
    grain,
    page: seriesPage,
    pageSize: PAGE_SIZE,
  });
  const products = useSupplierFiguresByProduct({
    teamId,
    supplierId,
    from,
    to,
    valid: valid && view === "product",
    restockTeamId,
    warehouseId,
    page: productPage,
    pageSize: PAGE_SIZE,
  });

  // THE VIEW AS A FILE (each-supplier-tab-exports-its-own-table): the view on screen — Per Periode at its grain, or Per
  // Produk — over the same window and team, every page. It stores a file, so a monitored team's reader has no Export.
  const writable = useCanWrite();
  const exporter = useStatisticsExport(teamId);
  const exportButton = writable && exportable ? (
    <SupplierTabExport
      testId="statistics-export"
      disabled={!valid}
      progress={exporter.progress}
      onExport={() => void exporter.start({ supplierId, from, to, restockTeamId, warehouseId, view, grain })}
    />
  ) : null;

  // Nothing at all in the window — said once, instead of a headline of zeroes over a table of zeroes.
  const quiet = headline.data !== undefined && unitsReceived(headline.data) === 0;

  // AN EMPTY WINDOW SAYS WHAT NEXT (an-empty-list-shows-a-hint) — another range, or another team.
  const empty = (
    <EmptyHint
      icon={ChartColumn}
      size="sm"
      title={restockTeamId !== 0n ? t("supplierStats.emptyTeam") : t("supplierStats.empty")}
      description={t("emptyHint.otherPeriod")}
      testId="statistics-empty"
    />
  );

  return (
    <Tabs.Root
      value={view}
      onValueChange={(e) => setView(e.value as StatisticsView)}
      // Only the open view is mounted — its table, its pager, and one empty line, never two.
      lazyMount
      unmountOnExit
      data-testid="supplier-statistics"
    >
      <Stack gap="section">
        {/* WHICH VIEW — first, over the filters (owner: *"tipe dari waktu ke waktu dan per produk di atas filter"*): the
            view decides which filters there are, so it is picked before them. The line tabs in the main tone
            (a-selected-tab-is-in-the-main-tone). */}
        <Tabs.List data-testid="statistics-views">
          <Tabs.Trigger value="time" data-testid="statistics-view-time">
            {t("supplierStats.byPeriod")}
          </Tabs.Trigger>
          <Tabs.Trigger value="product" data-testid="statistics-view-product">
            {t("supplierStats.byProduct")}
          </Tabs.Trigger>
          {/* The underline slides to the picked view, and the view fades in where the other was
              (`motion-is-small-quick-and-shared`). */}
          <Tabs.Indicator />
        </Tabs.List>

        <FilterBar
          testId="statistics-filter"
          // Exports the view on screen — Per Periode or Per Produk — as narrowed.
          actions={isMobile ? undefined : exportButton}
          active={restockTeamId !== 0n}
          count={restockTeamId !== 0n ? 1 : 0}
          onClear={() => pickTeam(0n)}
        >
          <FilterField w="15rem" testId="statistics-team">
            <RestockTeamFilter value={restockTeamId} onChange={pickTeam} />
          </FilterField>
          <FilterField w="auto">
            <DateRangePicker value={range} onChange={pickRange} testId="statistics-range" />
          </FilterField>
          {/* The grain RIGHT OF THE WINDOW it cuts (owner: *"harian bulanan di kanan tanggal"*). A grain is a property of
              a SERIES — by product, the window is one figure per item, so it is Over Time's only. */}
          {view === "time" && (
            <FilterField w="auto">
              <PeriodGrainPicker value={grain} onChange={pickGrain} testId="statistics-grain" />
            </FilterField>
          )}
          {/* On a phone the Export is in the Filter sheet, full width — its row has no room (each-supplier-tab-exports-its-own-table). */}
          {isMobile && exportButton}
        </FilterBar>

        {!valid && (
          <Text fontSize="sm" color="error.fg" data-testid="statistics-range-invalid">
            {tooLong
              ? t("supplierFigures.rangeTooLong", { days: span, max: MAX_PERIOD_DAYS })
              : t("supplierFigures.rangeInvalid")}
          </Text>
        )}

        <RefreshOverlay busy={headline.isFetching && !headline.isPending}>
          <FiguresSummary figures={headline.data} testId="statistics-summary" />
        </RefreshOverlay>

        <Stack gap="field">
          <Tabs.Content value="time" p="0" animationStyle="swap">
            {/* The first load shows the table's shape; the rows fade in over it (motion-is-small-quick-and-shared). */}
            {series.isPending && valid ? (
              <ListSkeleton testId="statistics-series-loading" />
            ) : quiet ? (
              empty
            ) : (
              <Stack gap="field">
                <RefreshOverlay busy={series.isFetching && !series.isPending}>
                  <SeriesTable points={series.data?.points ?? []} grain={grain} />
                </RefreshOverlay>

                {/* every-list-pages-with-the-growing-pager — the pages opened so far, one click back to any of them. */}
                <GrowingPager
                  page={seriesPage}
                  onPageChange={setSeriesPage}
                  hasNext={series.isPlaceholderData ? undefined : series.data?.hasNext}
                  resetKey={[grain, from, to, restockTeamId, warehouseId].join("|")}
                  pageSize={PAGE_SIZE}
                  testId="statistics-series-pager"
                />
              </Stack>
            )}
          </Tabs.Content>

          <Tabs.Content value="product" p="0" animationStyle="swap">
            {products.isPending && valid ? (
              <ListSkeleton testId="statistics-products-loading" />
            ) : quiet ? (
              empty
            ) : (
              <Stack gap="field">
                <RefreshOverlay busy={products.isFetching && !products.isPending}>
                  {products.data && <ProductTable rows={products.data.rows} showTeam={restockTeamId === 0n} />}
                </RefreshOverlay>

                <GrowingPager
                  page={productPage}
                  onPageChange={setProductPage}
                  hasNext={products.isPlaceholderData ? undefined : products.data?.hasNext}
                  resetKey={[from, to, restockTeamId, warehouseId].join("|")}
                  pageSize={PAGE_SIZE}
                  testId="statistics-products-pager"
                />
              </Stack>
            )}
          </Tabs.Content>
        </Stack>
      </Stack>
    </Tabs.Root>
  );
}

// One row per period, NEWEST first — every period in the window, the quiet ones included: a missing row reads as a
// period that did not load. Each reads at its grain (a-period-reads-as-its-grain): `2026-10-07`, `Oktober 2026`, `2026`.
function SeriesTable({
  points,
  grain,
}: {
  points: SupplierFigurePoint[];
  grain: PeriodGrain;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Stack gap="2" data-testid="statistics-series">
        {points.map((point) =>
          // A QUIET PERIOD IS ONE THIN LINE, not a block of zeroes (owner, on the phone: *"oke"*,
          // `a-quiet-period-is-one-line-on-a-phone`) — still there, so a missing day never reads as one that did not
          // load; thirty days were thirty full blocks, most of them "Direstok 0 · Rp 0".
          unitsReceived(point.figures) === 0 ? (
            <Text
              key={point.at}
              fontSize="sm"
              color="fg.muted"
              px="3"
              py="1.5"
              borderWidth="1px"
              borderStyle="dashed"
              borderRadius="md"
              data-testid={`statistics-series-row-${point.at}`}
              data-quiet="true"
            >
              {formatPeriod(point.at, grain)} · {t("supplierStats.quietPeriod")}
            </Text>
          ) : (
            <FigureBlock
             
              key={point.at}
              title={formatPeriod(point.at, grain)}
              figures={point.figures}
              testId={`statistics-series-row-${point.at}`}
            />
          ),
        )}
      </Stack>
    );
  }

  return (
    <Box overflowX="auto">
      <Table.Root size="sm" data-testid="statistics-series">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("supplierFigures.col.period")}</Table.ColumnHeader>
            <FigureHeaders />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {points.map((point) => (
            <Table.Row key={point.at} data-testid={`statistics-series-row-${point.at}`}>
              <Table.Cell>
                <Text fontSize="sm">{formatPeriod(point.at, grain)}</Text>
              </Table.Cell>
              <FigureCells figures={point.figures} />
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}

// Product Grouped — the restocking team's product, so two teams buying one item are two rows, each naming its team
// (every-accepted-line-links-its-own-product). The Team column goes when one team is picked: it would say the same
// name on every row.
function ProductTable({
  rows,
  showTeam,
}: {
  rows: SupplierProductRow[];
  showTeam: boolean;
}) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  // An unresolved name reads as TeamItem reads it: "Team #<id>" — and a product as "Product #<id>".
  const teamLabel = (row: SupplierProductRow) =>
    row.team.name || t("supplierFigures.teamNumber", { id: row.team.teamId.toString() });
  const productLabel = (row: SupplierProductRow) =>
    row.name || t("supplierFigures.productNumber", { id: row.productId.toString() });
  // THE PRODUCT AS THE APP DRAWS A PRODUCT — its picture, its name, its SKU under it (owner: *"statistik per produk ada
  // gambar"*, `a-figures-product-shows-its-picture`), as the Produk tab draws it. No picture → the placeholder.
  const productOf = (row: SupplierProductRow) => ({
    id: row.productId,
    name: productLabel(row),
    productCode: row.productCode,
    defaultImageThumbnailUrl: row.thumbnailUrl,
  });

  if (rows.length === 0) {
    return (
      <EmptyHint
        icon={Package}
        size="sm"
        title={t("supplierStats.noProducts")}
        description={t("emptyHint.otherPeriod")}
        testId="statistics-products-empty"
      />
    );
  }

  if (isMobile) {
    return (
      <Stack gap="2" data-testid="statistics-products">
        {rows.map((row) => (
          <FigureBlock
           
            key={row.key}
            title={productLabel(row)}
            // The team as a badge beside the SKU — the Produk tab's phone block.
            header={<ProductListItem product={productOf(row)} teamName={showTeam ? teamLabel(row) : undefined} />}
            figures={row.figures}
            testId={`statistics-product-row-${row.key}`}
          />
        ))}
      </Stack>
    );
  }

  return (
    <Box overflowX="auto">
      <Table.Root size="sm" data-testid="statistics-products">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("supplierFigures.col.product")}</Table.ColumnHeader>
            {showTeam && <Table.ColumnHeader>{t("supplierFigures.col.team")}</Table.ColumnHeader>}
            <FigureHeaders />
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => (
            <Table.Row key={row.key} data-testid={`statistics-product-row-${row.key}`}>
              <Table.Cell>
                <Box minW="14rem">
                  <ProductListItem product={productOf(row)} />
                </Box>
              </Table.Cell>
              {showTeam && (
                <Table.Cell>
                  <Text fontSize="sm" data-testid="statistics-product-team">
                    {teamLabel(row)}
                  </Text>
                </Table.Cell>
              )}
              <FigureCells figures={row.figures} />
            </Table.Row>
          ))}
        </Table.Body>
      </Table.Root>
    </Box>
  );
}
