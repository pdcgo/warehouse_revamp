import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Flex, Grid, Heading, Link, SimpleGrid, Spacer, Stack, Text, useBreakpointValue } from "@chakra-ui/react";
import { Package, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { FilterChips } from "../../components/chrome/FilterChips";
import { FilterPanel } from "../../components/chrome/FilterPanel";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { useDiscoverProducts } from "../../features/products/queries";
import { useTeam } from "../../features/team/TeamContext";
import { usePriorityTeamIds, useTeamsByIds } from "../../features/teams/queries";
import { useIsMobile } from "../../layouts/shell";
import { boolCodec, idCodec, oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import { type DiscoverFilters, DiscoverFilterGroups, LOCK_FILTERS } from "./components/DiscoverFilterGroups";
import { DiscoverCard } from "./components/DiscoverCard";
import { DiscoverSearch, DiscoverSearchBar } from "./components/DiscoverSearch";
import { DISCOVER_SORTS, DiscoverSortSelect } from "./components/DiscoverSortSelect";
import { DIVISION, DIVISIONS, type Division } from "../../features/products/division";
import { CUSTOM, NO_RANGE, PRICE_BANDS, PRICE_MAX, type RangePick, STOCK_BANDS, STOCK_MAX, bandCodec, rangeAsk, rangeOn } from "./ranges";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

/**
 * THE CHIPS — (Semua) (Prioritas) (Riset) (Umum), every one real (a-research-team-marks-its-research-products): the pick is
 * ProductDiscoverRequest.division, Semua no narrowing. Its own key in the URL: `all`, `priority`, `research`, `general`;
 * no key is THE DEFAULT, which the page works out (below).
 */
type DivisionPick = Division | "all";
const DIVISION_PICKS = ["all", ...DIVISIONS] as const;
/** No `division` in the URL — the default, whatever it is now. */
const NO_PICK = "";

// DiscoverProductsPage lists products across ALL teams (#106) so a selling team can find another team's product to sell.
// Read-only; the current team is only the authorizing scope, not a filter — cross-team discovery is open
// (owner-confirmed). A card opens the DISCOVER detail (/products/discover/:id), never the owner's /products/:id, which
// answers only the owning team.
//
// MANY FILTERS, IN A PANEL BESIDE THE GRID (owner: *"filternya akan banyak"*, `discover-filters-in-a-side-panel`):
//
//   Temukan Produk
//   ┌ ⚲ Filter ────────┐  [⌕ Cari SKU atau nama   ]            128 produk   [Terbaru ⌄]
//   │ Gudang           │  (Semua) (★ Prioritas) (⚗ Riset) (🏷 Umum)
//   │ Tim pemilik      │  ┌─────┐ ┌─────┐ ┌─────┐
//   │ ☐ Sembunyikan …  │  │cover│ │cover│ │cover│
//   │ Kategori         │  │name │ │name │ │name │
//   │ Stok siap        │  │Cross│ │Cross│ │Cross│
//   │ Harga cross      │  └─────┘ └─────┘ └─────┘
//   │ Kunci            │
//   └──────────────────┘
//
// Every filter narrows ON THE SERVER, before its count and page (ProductDiscover): the Gudang keeps what holds ready
// units there now and is the warehouse every card reads; Stok siap and Harga cross read that warehouse (or every one);
// Kategori keeps a branch with everything below it; the division chips keep one division.
//
// Below `lg` there is no room for the column: the search stays in the row and the same groups open from a Filter button
// into the bottom sheet, the sort with them (FilterBar `sheetBelow="lg"`). The division is CHIPS over the grid on both,
// never in the sheet: it is what the grid is showing by default, so it must be in sight, not behind a button.
//
// A card says the CROSS price — what a borrower pays; the team's own products add the cost (discover-shows-the-cross-
// price). It renders a GRID of ProductCard (#121) rather than a table: this is a browse, and a product is recognised by
// its picture.
export function DiscoverProductsPage() {
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();
  // The column needs `lg`; read before the first paint, so a desktop never draws the sheet layout for a frame.
  const panel = useBreakpointValue({ base: false, lg: true }, { ssr: false }) ?? false;

  // THE FILTERS LIVE IN THE URL (a-lists-filters-live-in-the-url) — Back from a product opens the same narrowed browse.
  const [q, setQ] = useUrlState("q", "", textCodec);
  const [warehouseId, setWarehouseId] = useUrlState("warehouse", 0n, idCodec);
  const [ownerTeamId, setOwnerTeamId] = useUrlState("team", 0n, idCodec);
  const [hideMine, setHideMine] = useUrlState("hideMine", false, boolCodec);
  const [categoryId, setCategoryId] = useUrlState("category", 0n, idCodec);
  // A range is its band, or "custom" and the two ends typed (discover-ranges-are-picked).
  const [stockBand, setStockBand] = useUrlState("stock", "", bandCodec(STOCK_BANDS));
  const [stockMin, setStockMin] = useUrlState("stockMin", "", textCodec);
  const [stockMax, setStockMax] = useUrlState("stockMax", "", textCodec);
  const [crossBand, setCrossBand] = useUrlState("cross", "", bandCodec(PRICE_BANDS));
  const [crossMin, setCrossMin] = useUrlState("crossMin", "", textCodec);
  const [crossMax, setCrossMax] = useUrlState("crossMax", "", textCodec);
  // The typed ends count only while the range is a custom one.
  const stock: RangePick =
    stockBand === CUSTOM ? { band: CUSTOM, min: stockMin, max: stockMax } : { ...NO_RANGE, band: stockBand };
  const cross: RangePick =
    crossBand === CUSTOM ? { band: CUSTOM, min: crossMin, max: crossMax } : { ...NO_RANGE, band: crossBand };
  // Terbuka or Terkunci (discover-filters-by-lock) — "" for both.
  const [lock, setLock] = useUrlState("lock", "", oneOfCodec(LOCK_FILTERS));
  // The division the person picked — NO_PICK while the URL names none, which reads as the default below.
  const [divisionPick, setDivisionPick] = useUrlState<DivisionPick | typeof NO_PICK>(
    "division",
    NO_PICK,
    oneOfCodec<DivisionPick | typeof NO_PICK>(DIVISION_PICKS),
  );
  const [sort, setSort] = useUrlState("sort", "newest", oneOfCodec(DISCOVER_SORTS));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  // THE DEFAULT DIVISION (discover-opens-on-priority, a-research-team-marks-its-research-products): Prioritas while ANY
  // team is a priority team, else Semua — an empty Prioritas is no place to open. Read with the product picker's own
  // priority-team read, IN PARALLEL with the grid's: the grid asks Prioritas at once, and asks again for Semua only if the
  // answer is that no team is priority. Unknown (the read failed) keeps Prioritas — the server still answers it truly.
  const priorityTeams = usePriorityTeamIds();
  const noPriorityTeam = priorityTeams.data !== undefined && priorityTeams.data.length === 0;
  const defaultDivision: DivisionPick = noPriorityTeam ? "all" : "priority";
  // An explicit pick holds whatever the teams are — `?division=priority` stays Prioritas with no priority team.
  const division: DivisionPick = divisionPick === NO_PICK ? defaultDivision : divisionPick;
  // Whether the grid's division is settled: picked, or the default's read has answered.
  const divisionSettled = divisionPick !== NO_PICK || !priorityTeams.isPending;

  // THE SETTLED WORD — the search box holds what is typed and hands the page a word only once typing pauses (250 ms,
  // DiscoverSearch, #483), so `q` is already settled: a word is one request, not one per key, and a key draws the box
  // alone, never this page.
  const term = q.trim();
  const teamId = current?.teamId;

  // What the two ranges ask the server — both ends included, the top band open-ended (ranges.ts `rangeAsk`).
  const readyAsk = rangeAsk(stock, STOCK_BANDS, STOCK_MAX);
  const crossAsk = rangeAsk(cross, PRICE_BANDS, PRICE_MAX);

  // EVERY FILTER NARROWS ON THE SERVER (discover-filters-by-lock, discovers-warehouse-keeps-ready-stock-there,
  // discover-ranges-are-picked, a-cross-band-keeps-a-range-that-touches-it, a-picked-branch-keeps-its-whole-subtree) —
  // and the Gudang is the warehouse the cards read, so a card never contradicts the filter that kept it.
  const query = useDiscoverProducts({
    teamId,
    q: term,
    page,
    pageSize,
    ownerTeamId,
    excludeOwnTeam: hideMine,
    sort,
    lock: lock === "" ? undefined : lock,
    warehouseId,
    categoryId,
    ready: readyAsk,
    cross: crossAsk,
    division,
  });
  const products = query.data?.products ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";

  // THE FIRST LOAD WAITS FOR BOTH READS — the grid's and the default's — so a page with no priority team never flashes an
  // empty Prioritas before it reads Semua. Once a settled answer has been shown, a refetch keeps the cards up behind the
  // overlay as every other change does (HARD RULE 10).
  const answered = divisionSettled && !query.isPending && !query.isPlaceholderData;
  const [shownOnce, setShownOnce] = useState(false);
  useEffect(() => {
    if (answered && !shownOnce) setShownOnce(true);
  }, [answered, shownOnce]);
  const firstLoad = !shownOnce && !answered;

  // The owning team's NAME for each card — the page's ids in one batch (TeamByIds), cached as reference data. The cards
  // render at once with ProductCard's "Team #<id>" and upgrade when the names land.
  const teams = useTeamsByIds({ ids: products.map((p) => p.teamId) });
  const teamName = (id: bigint) => teams.data?.[id.toString()]?.name;

  const filters: DiscoverFilters = { warehouseId, ownerTeamId, hideMine, categoryId, stock, cross, lock };

  // The division counts only while it differs from the default — Hapus Filter is there to take it back.
  const filtering =
    q.trim() !== "" ||
    warehouseId !== 0n ||
    ownerTeamId !== 0n ||
    hideMine ||
    categoryId !== 0n ||
    rangeOn(stock) ||
    rangeOn(cross) ||
    lock !== "" ||
    division !== defaultDivision;
  // The phone's Filter count — what is IN the sheet; the search and the chips are on screen.
  const inSheet =
    (warehouseId !== 0n ? 1 : 0) +
    (ownerTeamId !== 0n ? 1 : 0) +
    (hideMine ? 1 : 0) +
    (categoryId !== 0n ? 1 : 0) +
    (rangeOn(stock) ? 1 : 0) +
    (rangeOn(cross) ? 1 : 0) +
    (lock !== "" ? 1 : 0);
  // What the cards on screen were asked with — what "nothing matches" is about. A division narrows too.
  const narrowed =
    term !== "" ||
    ownerTeamId !== 0n ||
    hideMine ||
    lock !== "" ||
    warehouseId !== 0n ||
    categoryId !== 0n ||
    readyAsk !== undefined ||
    crossAsk !== undefined ||
    division !== "all";

  // A range into the URL — its band, and its typed ends only while it is a custom one.
  function setRange(
    pick: RangePick,
    setBand: (v: string) => void,
    setMin: (v: string) => void,
    setMax: (v: string) => void,
  ) {
    setBand(pick.band);
    setMin(pick.band === CUSTOM ? pick.min : "");
    setMax(pick.band === CUSTOM ? pick.max : "");
  }

  // A filter change is a new question, so it starts again at page one.
  function refilter(change: () => void) {
    change();
    setPage(1);
  }

  function changeFilters(next: Partial<DiscoverFilters>) {
    refilter(() => {
      if (next.warehouseId !== undefined) setWarehouseId(next.warehouseId);
      if (next.ownerTeamId !== undefined) setOwnerTeamId(next.ownerTeamId);
      if (next.hideMine !== undefined) setHideMine(next.hideMine);
      if (next.categoryId !== undefined) setCategoryId(next.categoryId);
      if (next.stock !== undefined) setRange(next.stock, setStockBand, setStockMin, setStockMax);
      if (next.cross !== undefined) setRange(next.cross, setCrossBand, setCrossMin, setCrossMax);
      if (next.lock !== undefined) setLock(next.lock);
    });
  }

  // Every filter back to its start — the panel's, the sheet's and a no-match hint's Hapus Filter, one function. The
  // division goes back to the DEFAULT — Prioritas while a team is priority, else Semua — so the URL names none; the sort is
  // an order, not a filter, and stays.
  const clearFilters = () =>
    refilter(() => {
      setQ("");
      setWarehouseId(0n);
      setOwnerTeamId(0n);
      setHideMine(false);
      setCategoryId(0n);
      setRange(NO_RANGE, setStockBand, setStockMin, setStockMax);
      setRange(NO_RANGE, setCrossBand, setCrossMin, setCrossMax);
      setLock("");
      setDivisionPick(NO_PICK);
    });

  if (!current) {
    return (
      <Stack gap="section">
        <Heading size="md">{t("discover.title")}</Heading>
        <Text color="fg.muted" data-testid="discover-no-team">
          {t("discover.selectTeam")}
        </Text>
      </Stack>
    );
  }

  // A new word from the box — settled already (DiscoverSearch): a new question, so page one.
  const newSearch = (word: string) => refilter(() => setQ(word));

  const sortSelect = <DiscoverSortSelect value={sort} onChange={(next) => refilter(() => setSort(next))} />;

  const count = (
    <Text fontSize="sm" color="fg.muted" flexShrink={0} data-testid="discover-count">
      {t("discover.count", { count: totalItems })}
    </Text>
  );

  function grid() {
    if (products.length === 0 && !error) {
      // AN EMPTY LIST SAYS WHAT NEXT (an-empty-list-shows-a-hint).
      return narrowed ? (
        <EmptyHint
          icon={SearchX}
          title={t("discover.noneMatch")}
          description={t("emptyHint.noMatch")}
          action={
            // Only while something can be taken back — the default division alone is where Hapus Filter would return.
            filtering ? (
              <Button variant="outline" colorPalette="gray" onClick={clearFilters}>
                {t("common.clearFilters")}
              </Button>
            ) : undefined
          }
          testId="discover-none-match"
        />
      ) : (
        <EmptyHint icon={Package} title={t("discover.empty")} description={t("discover.emptyHint")} testId="discover-empty" />
      );
    }

    return (
      // BESIDE THE PANEL THE CARDS FILL BY WIDTH — as many 12.5rem cards as the row holds, whatever the sidebar and the
      // panel leave of the canvas. Below `lg`, TWO A ROW even on a phone: one full-width square cover per screen made a
      // browse one product at a time.
      // ⚠ One prop or the other, never both: an explicit `templateColumns={undefined}` overrides the template
      // SimpleGrid derives from `columns`, and the grid falls back to one column.
      <SimpleGrid
        {...(panel ? { templateColumns: "repeat(auto-fill, minmax(12.5rem, 1fr))" } : { columns: { base: 2, md: 3 } })}
        gap={{ base: "3", md: "card" }}
        data-testid="discover-grid"
      >
        {products.map((product) => {
          const own = product.teamId === teamId;
          // The owner's own cost — only for a product the team standing here owns. Every card's figures come from the
          // page's one DiscoverStockByIds.
          const ownStock = own ? query.data?.ownStock.get(product.id.toString()) : undefined;
          const stock = query.data?.stock.get(product.id.toString());

          return (
            // The card carries its own testid keyed by id; this cell keys the SAME card by SKU, which is what a test
            // naming a product actually knows. It is also the grid cell, so `h="full"` on the Card has a box to fill.
            <Box key={product.id.toString()} data-testid={`discover-card-${product.productCode}`}>
              {/* The whole card is the link to the discover detail — a real anchor, so it opens in a new tab like any
                  link. `h="full"` passes the stretched cell on to the card. */}
              <Link
                asChild
                display="block"
                h="full"
                borderRadius="l3"
                focusRing="outside"
                _hover={{ textDecoration: "none", "& > *": { borderColor: "border.emphasized" } }}
              >
                <RouterLink to={`/products/discover/${product.id}`} data-testid={`discover-open-${product.productCode}`}>
                  <DiscoverCard
                    product={product}
                    divisions={query.data?.divisions.get(product.id.toString())}
                    teamName={teamName(product.teamId)}
                    own={own}
                    ownStock={ownStock}
                    stock={stock}
                  />
                </RouterLink>
              </Link>
            </Box>
          );
        })}
      </SimpleGrid>
    );
  }

  const browse = (
    <Stack gap="card" minW="0">
      {panel ? (
        // THE SEARCH OVER THE GRID — with how many there are and how they are ordered, on the same line.
        <Flex align="center" gap="card" wrap="wrap">
          <DiscoverSearch word={q} onSearch={newSearch} />
          <Spacer />
          {count}
          <Box w="12rem">{sortSelect}</Box>
        </Flex>
      ) : (
        <DiscoverSearchBar word={q} onSearch={newSearch} active={filtering} count={inSheet} onClear={clearFilters}>
          <DiscoverFilterGroups value={filters} onChange={changeFilters} sort={sortSelect} />
        </DiscoverSearchBar>
      )}

      {/* THE DIVISION — (Semua) (★ Prioritas) (⚗ Riset) (🏷 Umum) over the grid, every chip real: the pick narrows
          ProductDiscover (a-research-team-marks-its-research-products). Semua first, with no icon; Prioritas chosen when
          Discover opens while any team is priority (owner: *"secara default di tampilkan yang prioritas semua"*), Semua
          while none is. One row that scrolls sideways on a phone. */}
      <FilterChips<DivisionPick>
        value={division}
        onChange={(next) => refilter(() => setDivisionPick(next))}
        all="all"
        allLabel={t("discover.division.all")}
        // Each with the icon its card badge carries (division.ts).
        options={DIVISIONS.map((d) => ({ value: d, label: t(`discover.division.${d}`), icon: DIVISION[d].icon }))}
        ariaLabel={t("discover.division.label")}
        scroll={isMobile}
        testId="discover-division"
      />

      {!panel && count}

      {error && (
        <Text color="error.fg" data-testid="discover-error">
          {error}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE GRID'S SHAPE — until the grid AND the default division have answered; a refetch keeps
          the cards up behind the overlay (HARD RULE 10). */}
      {query.isPending || firstLoad ? (
        <ListSkeleton testId="discover-loading" />
      ) : (
        <RefreshOverlay busy={query.isFetching && !query.isPending}>{grid()}</RefreshOverlay>
      )}

      {/* every-list-pages-with-the-growing-pager — the pages opened so far, one click back to any of them. */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[
          term,
          ownerTeamId,
          hideMine,
          sort,
          lock,
          warehouseId,
          categoryId,
          JSON.stringify(readyAsk ?? null),
          JSON.stringify(crossAsk ?? null),
          division,
          pageSize,
        ].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="discover-pager"
      />
    </Stack>
  );

  return (
    // The page arrives — a fade and a short rise (`motion-is-small-quick-and-shared`).
    <Stack gap="section" animationStyle="enter" data-testid="discover-page">
      <Stack gap="1">
        <Heading size="md">{t("discover.title")}</Heading>
        <Text fontSize="sm" color="fg.muted">
          {t("discover.subtitle")}
        </Text>
      </Stack>

      {panel ? (
        <Grid templateColumns="16rem minmax(0, 1fr)" gap="section" alignItems="start">
          <FilterPanel active={filtering} onClear={clearFilters} testId="discover-filter-panel">
            <DiscoverFilterGroups value={filters} onChange={changeFilters} />
          </FilterPanel>
          {browse}
        </Grid>
      ) : (
        browse
      )}
    </Stack>
  );
}
