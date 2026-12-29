import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Box, Button, HStack, Stack, Table, Text } from "@chakra-ui/react";
import { ArrowRightLeft, Boxes, Package, Pencil, SearchX, Wallet } from "lucide-react";
import { rpcError } from "../../api/clients";
import { FilterBar, FilterField, SettledSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { ProductListItem } from "../../components/products/ProductListItem";
import { useIsMobile } from "../../layouts/shell";
import { PRESSABLE } from "../../lib/motion";
import { idCodec, textCodec, useUrlState } from "../../lib/urlState";
import { formatRupiah } from "../../lib/money";
import { TeamSelect } from "../../components/teams/TeamSelect";
import { TeamType } from "../../gen/warehouse/team/v1/team_pb";
import { canWrite, useTeam } from "../team/TeamContext";
import { SummaryCard, SummaryStrip, tallWhenOdd } from "../orders/SummaryCard";
import { AdjustStockDialog } from "./AdjustStockDialog";
import { LastCountBadge } from "./LastCountBadge";
import { MoveStockDialog } from "./MoveStockDialog";
import { type StockScreenRow, useWarehouseStock } from "./queries";
import { ProductTagFilter } from "../products/tags/ProductTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfProduct } from "../products/tags/productTags";
import { NO_PRODUCT_TAGS, useProductTagCatalogue } from "../products/tags/tagQueries";
import { RestockTagChips } from "../restock/RestockTagChips";

export const description =
  "What one warehouse handles, in the selling shape: three summary cards over the whole narrowed list (products and how many at 0, units on hand, stock value), the filter strip (the search filling it, the owner team, the tags, Reset at its end — all in the address), and every product linked to it — any team's, archived ones labelled, at 0 too, one not received yet too — as one product cell (its picture opening big, its name, its code to copy) with its tags, its owner, its units on hand, its stock value and its last count, searched and filtered on the server and paged. Adjust and Move open from the row's ⋯ (a phone block's ⋯ as a sheet); a row opens the warehouse product page when `opensProduct` is set.";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

// The server searches from the SECOND character (WarehouseStockList refuses one): until then the list is unnarrowed.
const MIN_TERM = 2;

interface WarehouseStockListProps {
  /** The warehouse whose shelves are listed. */
  warehouseId: bigint;
  /**
   * A row opens the warehouse product page (`/inventories/products/:id`) — a warehouse's own Products
   * (a-warehouses-products-is-what-it-holds). Off on the root/admin Inventory: that page reads the CURRENT team's
   * building, so it opens only for a warehouse team.
   */
  opensProduct?: boolean;
  /**
   * The page's heading, drawn first — given how many products wait for this warehouse's reprint of changed codes
   * (backlog #151), which rides on the list's own read (WarehouseStockList `reprint_waiting`): the warehouse's Products
   * puts its *Cetak ulang kode (N)* there. Without it the list asks no count.
   */
  heading?: (reprintWaiting: number) => ReactNode;
}

// WarehouseStockList is THE WAREHOUSE'S PRODUCT LIST (a-warehouses-product-list-is-its-links): every product linked to
// this warehouse — any team's, archived ones labelled, at 0 or not, one not received yet too — each with its owner team
// and its units on hand, searched by name or code on the server, paged. A product emptied to 0 stays, so it can still be
// found and adjusted. Two screens show it (a-warehouses-products-is-what-it-holds):
//
//   a warehouse's Products (/products)   its own building; a row opens the warehouse product page
//   root/admin Inventory (/inventory)     the building picked above it; rows open nothing
//
// IN THE SELLING SHAPE (the-warehouse-product-pages-take-the-selling-shape, accepted with the picture in the list — #446):
//
//   [Produk 16 · 5 stoknya 0]  [Tersedia 196 pcs]  [Nilai stok Rp 2.178.000]
//   [⌕ Search products by product code or name                 ] [All owners ⌄] [All tags ⌄] [↺ Reset]
//   Product                                   · Tags                  · Owner        · On hand · Stock value · Last counted ·
//   [▣] Minyak Goreng 2L  [Archived]           [🔒 need_reprint_code]   Toko Anggrek        0          Rp 0   [15 Okt]   [⋯]
//       SL-03-ANG-003 ⧉                                                                                       Adjust · Move
//                                                                Per page [20 ⌄]  ‹ [1] ›
//
// The search, the owner and the tags live in the URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a
// product, opens the same narrowed list. Goods come IN only by a restock (a-box-nobody-raised-comes-in-by-the-teams-
// restock), so a row offers Adjust and Move and no receive.
export function WarehouseStockList({ warehouseId, opensProduct = false, heading }: WarehouseStockListProps) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [q, setQ] = useUrlState("q", "", textCodec);
  const [pageSize, setPageSize] = useState(20);
  // THE OWNER-TEAM FILTER — whose goods, as the batch list's (the-batch-list-filters-by-team): one selling team, in the
  // address (`?owner=12`), narrowed on the server (`owner_team_id`) inside the list's one count, page and totals.
  const [ownerTeamId, setOwnerTeamId] = useUrlState("owner", 0n, idCodec);

  // Asked of the server once typing pauses — the search box hands `q` on settled (SettledSearch, #500), so a key draws
  // the box alone — and only from the second character: one letter matches most of a warehouse, and the server refuses it.
  const typed = q.trim();
  const term = [...typed].length >= MIN_TERM ? typed : "";

  // Another warehouse, another term or another page size is a new question, so it starts again at page one — the page is
  // held WITH the question it belongs to, and a different question reads page one without an effect to reset it.
  // THE TAG FILTER (the-team-code-and-product-tags-prototype-is-accepted) — several product tags, ANY of them, in the
  // address (`?tag=1,2`), narrowed on the server (`tag_ids`) inside the list's one count and page. Its options are the
  // products' one list — a picker feed, read once (ProductTagList).
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);
  const tagged = tagIds.length > 0;
  const owned = ownerTeamId > 0n;
  const tagCatalogue = useProductTagCatalogue(current?.teamId).data ?? NO_PRODUCT_TAGS;

  const question = [warehouseId.toString(), term, pageSize, tagIds.map(String).join(","), ownerTeamId.toString()].join("|");
  const [paging, setPaging] = useState({ question, page: 1 });
  const page = paging.question === question ? paging.page : 1;
  const setPage = (next: number) => setPaging({ question, page: next });

  const [dialog, setDialog] = useState<{ kind: "adjust" | "move"; row: StockScreenRow } | null>(null);
  // THE PICTURE OPENED BIG (a-small-picture-opens-its-preview) — one dialog for whichever row's picture was clicked.
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  // ONE READ (WarehouseStockList): the page's rows with their pictures and figures, the narrowed list's size and its
  // totals for the cards — and, for the warehouse's own Products, the reprint count.
  const query = useWarehouseStock({
    warehouseId,
    q: term,
    page,
    pageSize,
    tagIds,
    ownerTeamId,
    withReprint: heading !== undefined,
  });
  const answer = query.data;

  // THE TAGS a warehouse holding the stock sees (products-have-their-own-tag-list, 🔄 who sees) ride on the rows the list
  // already reads (WarehouseProductSearchItem.tags): a Tag column after the product, a line of chips per phone block.
  const rows: StockScreenRow[] = answer?.rows ?? [];
  const totalItems = answer?.totalItems ?? 0;
  const totals = answer?.totals;
  const error = query.isError ? rpcError(query.error) : "";
  const writes = canWrite(current);

  // The open dialog reads the row's figure as it is NOW — a refetch behind it (a move by the person at the next shelf)
  // reaches the dialog, as it did when the figure was a lookup.
  const onHandNow = (row: StockScreenRow) => rows.find((r) => r.product.id === row.product.id)?.onHand ?? row.onHand;

  const open = (row: StockScreenRow) => navigate(`/inventories/products/${row.product.id}`);

  function clearSearch() {
    setQ("");
    setTagIds(NO_TAGS);
    setOwnerTeamId(0n);
    setPage(1);
  }

  // THE ROW'S MENU (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click, #208): goods come in by a
  // restock, so no act here is a row's next step and the row keeps no button — Adjust and Move open from the row's ⋯ at
  // its right end (a right-click is the browser's own, owner "B"), and from the block's ⋯ on a phone (components/chrome/
  // RowMenu). Their dialogs
  // are mounted once, below the list, never inside a row — picking one never also opens the product.
  //
  //   ┌ Product SKU-GULA-1K ┐
  //   │ ✎ Adjust            │
  //   │ ⇄ Move              │   a monitor is offered neither: no menu, no ⋯
  //   └─────────────────────┘
  function menuItems(row: StockScreenRow): RowMenuItem[] {
    if (!writes) return [];

    const code = row.product.productCode;

    return [
      { id: "adjust", label: t("inventory.adjust"), icon: Pencil, testId: `adjust-${code}`, onSelect: () => setDialog({ kind: "adjust", row }) },
      { id: "move", label: t("inventory.move"), icon: ArrowRightLeft, testId: `move-${code}`, onSelect: () => setDialog({ kind: "move", row }) },
    ];
  }

  const menuTitle = (row: StockScreenRow) => t("inventory.rowMenuTitle", { code: row.product.productCode });

  // THE PRODUCT AS THE SELLING LIST DRAWS IT (#446 🔄, the owner: *"product picture in the list"*) — ProductListItem: the
  // picture (it opens big, a-small-picture-opens-its-preview; the package placeholder opens nothing), the name and the
  // code to copy, in ONE cell — so the code is no column of its own. The *Diarsipkan* label sits at the cell's end. A
  // click on the picture or the code stays in the cell: it never also opens the product.
  function productItem(row: StockScreenRow) {
    const code = row.product.productCode;
    const src = row.product.defaultImageUrl || row.product.defaultImageThumbnailUrl;

    return (
      <Box minW={isMobile ? "0" : "15rem"} data-testid={`stock-product-${code}`}>
        <ProductListItem
          product={{
            id: row.product.id,
            productCode: code,
            name: row.product.name,
            defaultImageUrl: row.product.defaultImageUrl,
            defaultImageThumbnailUrl: row.product.defaultImageThumbnailUrl,
          }}
          productCodeCopyable
          onImageClick={
            src
              ? (event) => {
                  event.stopPropagation();
                  setPreview({ src, title: row.product.name, caption: code });
                }
              : undefined
          }
          action={
            row.archived ? (
              <Badge colorPalette="gray" flexShrink={0} data-testid={`stock-archived-${code}`}>
                {t("products.picker.archived")}
              </Badge>
            ) : undefined
          }
        />
      </Box>
    );
  }

  // THE SELLING SHAPE'S TWO FIGURES (#446) — what the units here are worth at their batches' cost (every batch carries
  // its price, so it is always a sum: Rp 0 at 0 units), and the last count as its badge: green within two weeks, amber
  // past them, *Belum pernah* grey (last-opname-is-a-badge — the product page's shelves' two-week rule).
  function stockValue(row: StockScreenRow) {
    return (
      <Text as="span" data-testid={`stock-value-${row.product.productCode}`}>
        {formatRupiah(row.stockValue)}
      </Text>
    );
  }

  function lastCounted(row: StockScreenRow) {
    return <LastCountBadge unix={row.lastCountedUnix} testId={`stock-counted-${row.product.productCode}`} />;
  }

  function list() {
    if (rows.length === 0) {
      return term !== "" || tagged || owned ? (
        <EmptyHint
          icon={SearchX}
          title={t("inventory.noneMatch")}
          description={t("emptyHint.noMatch")}
          testId="inventory-none-match"
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearSearch}>
              {t("common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <EmptyHint icon={Boxes} title={t("inventory.empty")} description={t("inventory.emptyHint")} testId="inventory-empty" />
      );
    }

    if (isMobile) {
      // A PHONE READS EACH PRODUCT AS A BLOCK (`a-phone-reads-each-line-as-a-block`): led by the same product line as the
      // table's cell (the picture, the name, the code — #446 🔄), then its tags, its owner and its units on hand with
      // the row's actions beside them, then one line of its value and its last count. A block lights up and gives under
      // a thumb only when it opens something (a-table-row-lights-up).
      return (
        <Stack gap="2" data-testid="inventory-table">
          {rows.map((row) => {
            const code = row.product.productCode;

            return (
              <Stack
                key={row.product.id.toString()}
                data-testid={`stock-row-${code}`}
                borderWidth="1px"
                borderRadius="md"
                p="3"
                gap="1"
                {...(opensProduct ? PRESSABLE : {})}
                onClick={opensProduct ? () => open(row) : undefined}
              >
                {productItem(row)}
                <RestockTagChips tags={tagsOfProduct(row.product)} wrap testId={`stock-tags-${code}`} />
                <HStack gap="2" align="center">
                  <Stack gap="0" flex="1" minW="0">
                    <Text fontSize="sm" color="fg.muted" truncate data-testid={`stock-owner-${code}`}>
                      {row.ownerName}
                    </Text>
                  </Stack>
                  <Text fontWeight="bold" data-testid={`stock-onhand-${code}`}>
                    {row.onHand.toString()}
                  </Text>
                  <RowMenuButton
                    title={menuTitle(row)}
                    items={menuItems(row)}
                    label={t("inventory.rowActions")}
                    testId={`row-actions-${code}`}
                    menuTestId={`stock-row-menu-${code}`}
                  />
                </HStack>
                {/* THE SELLING SHAPE'S TWO FIGURES, a line of their own (#446): what it is worth, and when it was last
                    counted here. */}
                <HStack gap="2" justify="space-between" fontSize="sm" data-testid={`stock-figures-${code}`}>
                  <HStack gap="1" minW="0">
                    <Text as="span" color="fg.muted">
                      {t("inventory.shape.valueShort")}
                    </Text>
                    <Text as="span" fontWeight="bold">
                      {stockValue(row)}
                    </Text>
                  </HStack>
                  {lastCounted(row)}
                </HStack>
              </Stack>
            );
          })}
        </Stack>
      );
    }

    const table = (
      <Table.Root size="sm" data-testid="inventory-table">
        <Table.Header>
          <Table.Row>
            {/* ONE PRODUCT COLUMN — its picture, its name and its code under it (#446 🔄): the code is no column of its own. */}
            <Table.ColumnHeader>{t("inventory.table.product")}</Table.ColumnHeader>
            {/* THE TAG COLUMN after the product — two chips and +N, two lines at most (one-context-per-column-and-never-three-lines). */}
            <Table.ColumnHeader data-testid="inventory-tag-header">{t("products.tags.column")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("inventory.table.owner")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("inventory.table.onHand")}</Table.ColumnHeader>
            {/* THE SELLING SHAPE'S TWO COLUMNS after On hand (#446) — what the units are worth, when it was last counted
                here. */}
            <Table.ColumnHeader textAlign="end" data-testid="inventory-value-header">
              {t("inventory.shape.value")}
            </Table.ColumnHeader>
            <Table.ColumnHeader data-testid="inventory-counted-header">{t("inventory.shape.lastCounted")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("inventory.table.actions")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {rows.map((row) => {
            const code = row.product.productCode;

            return (
              <RowMenu key={row.product.id.toString()} title={menuTitle(row)} items={menuItems(row)} testId={`stock-row-menu-${code}`}>
                <Table.Row
                  data-testid={`stock-row-${code}`}
                  cursor={opensProduct ? "pointer" : undefined}
                  onClick={opensProduct ? () => open(row) : undefined}
                >
                  <Table.Cell maxW="26rem">{productItem(row)}</Table.Cell>
                  <Table.Cell data-testid={`stock-tags-cell-${code}`}>
                    <RestockTagChips tags={tagsOfProduct(row.product)} testId={`stock-tags-${code}`} />
                  </Table.Cell>
                  <Table.Cell data-testid={`stock-owner-${code}`}>{row.ownerName}</Table.Cell>
                  <Table.Cell textAlign="end" data-testid={`stock-onhand-${code}`}>
                    {row.onHand.toString()}
                  </Table.Cell>
                  <Table.Cell textAlign="end" whiteSpace="nowrap">
                    {stockValue(row)}
                  </Table.Cell>
                  <Table.Cell>{lastCounted(row)}</Table.Cell>
                  {/* The row's ⋯ — its menu under it (nothing drawn for a monitor). */}
                  <Table.Cell textAlign="end">
                    <RowMenuDots label={t("inventory.rowActions")} testId={`row-actions-${code}`} />
                  </Table.Cell>
                </Table.Row>
              </RowMenu>
            );
          })}
        </Table.Body>
      </Table.Root>
    );

    // With its seven columns the table outgrows a 1024 screen beside the open sidebar (837px in 725) — it scrolls in its
    // own box then, as the batch list's does, instead of pushing the page sideways; nothing is cut with ….
    return (
      <Box overflowX="auto" w="full" maxW="full" minW="0">
        {table}
      </Box>
    );
  }

  return (
    <>
      {heading?.(answer?.reprintWaiting ?? 0)}

      {/* THE SUMMARY, the order list's card strip (a-list-summary-is-the-order-lists-card-strip — the batch list's three
          cards): over the WHOLE narrowed list, never the page, so it follows every filter — the read's own `totals`.
          Products held leads (the-figure-sought-leads-and-each-says-what-it-counts), its line how many are at 0; each
          card says what it counts. "—" until the first answer, as the batch list's cards; a new filter keeps the last
          figures up under the overlay. */}
      <SummaryStrip testId="inventory-summary">
        <SummaryCard
          emphasis
          large
          small={isMobile}
          tall={tallWhenOdd(3, isMobile)}
          icon={Package}
          label={t("inventory.shape.products")}
          value={totals ? totals.products.toLocaleString("id-ID") : "—"}
          line={totals && totals.atZero > 0 ? t("inventory.shape.atZero", { count: totals.atZero }) : undefined}
          note={t("inventory.shape.productsNote")}
          testId="inventory-stat-products"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Boxes}
          label={t("inventory.shape.units")}
          value={totals ? t("products.stat.pcs", { n: totals.units.toLocaleString("id-ID") }) : "—"}
          note={t("inventory.shape.unitsNote")}
          testId="inventory-stat-units"
        />
        <SummaryCard
          large
          small={isMobile}
          icon={Wallet}
          label={t("inventory.shape.value")}
          value={totals ? formatRupiah(totals.value) : "—"}
          note={t("inventory.shape.valueNote")}
          testId="inventory-stat-value"
        />
      </SummaryStrip>

      {/* THE APP'S FILTER STRIP — the search fills it and Reset ends it (a-list-search-fills-the-strip-and-reset-ends-it),
          and the owner team sits between the search and the tags:
            [⌕ Cari produk …                              ] [Semua pemilik ⌄] [Semua tag ⌄] [↺ Reset] */}
      <FilterBar
        testId="inventory-filter"
        active={q.trim() !== "" || tagged || owned}
        count={(q.trim() !== "" ? 1 : 0) + (tagged ? 1 : 0) + (owned ? 1 : 0)}
        onClear={clearSearch}
        reset
      >
        <SettledSearch
          word={q}
          onSearch={(word) => {
            setQ(word);
            setPage(1);
          }}
          placeholder={t("inventory.searchPlaceholder")}
          testId="inventory-search"
          fill
        />
        {/* WHOSE GOODS — a selling team, as the batch list's team filter (the-batch-list-filters-by-team): a search select,
            there is no ceiling on how many teams; every option a selling team, so the name alone
            (a-one-type-picker-shows-the-name-alone). Its list is read only when it is opened or a team is picked
            (`loadOnOpen`): most loads never touch it, and the list's load asks nothing more than before. */}
        <FilterField w="15rem" testId="inventory-owner-filter">
          <TeamSelect
            teamType={TeamType.SELLING}
            loadOnOpen
            value={owned ? ownerTeamId : undefined}
            placeholder={t("inventory.shape.ownerAll")}
            showType={false}
            onChange={(id) => {
              setOwnerTeamId(id);
              setPage(1);
            }}
          />
        </FilterField>
        <FilterField w="16rem" testId="inventory-tag-filter">
          <ProductTagFilter
            tags={tagCatalogue}
            value={tagIds}
            onChange={(next) => {
              setTagIds(next);
              setPage(1);
            }}
          />
        </FilterField>
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="inventory-error">
          {error}
        </Text>
      )}

      {/* THE FIRST LOAD SHOWS THE LIST'S SHAPE (motion-is-small-quick-and-shared); a refresh keeps the rows up behind the
          overlay. */}
      {query.isPending ? (
        <ListSkeleton testId="inventory-loading" />
      ) : (
        !error && <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
      )}

      {/* THE PAGES GROW AS THEY ARE OPENED (every-list-pages-with-the-growing-pager). */}
      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={question}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="inventory-pager"
      />

      {dialog?.kind === "adjust" && (
        <AdjustStockDialog
          key={dialog.row.product.id.toString()}
          warehouseId={warehouseId}
          product={dialog.row.product}
          currentOnHand={onHandNow(dialog.row)}
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
        />
      )}

      {dialog?.kind === "move" && (
        <MoveStockDialog
          key={dialog.row.product.id.toString()}
          warehouseId={warehouseId}
          product={dialog.row.product}
          currentOnHand={onHandNow(dialog.row)}
          open
          onOpenChange={(o) => {
            if (!o) setDialog(null);
          }}
        />
      )}

      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </>
  );
}
