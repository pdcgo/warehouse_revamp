import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { Badge, Button, HStack, Stack, Table, Text } from "@chakra-ui/react";
import { ArrowRightLeft, Boxes, Pencil, SearchX } from "lucide-react";
import { rpcError } from "../../api/clients";
import { FilterBar, FilterField, FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { RowMenu, RowMenuButton, RowMenuDots, type RowMenuItem } from "../../components/chrome/RowMenu";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { useIsMobile } from "../../layouts/shell";
import { PRESSABLE } from "../../lib/motion";
import { textCodec, useUrlState } from "../../lib/urlState";
import { useDebounced } from "../../lib/useDebounced";
import { canWrite, useTeam } from "../team/TeamContext";
import { AdjustStockDialog } from "./AdjustStockDialog";
import { MoveStockDialog } from "./MoveStockDialog";
import { type StockScreenRow, useWarehouseStock } from "./queries";
import { ProductTagFilter } from "../products/tags/ProductTagFilter";
import { NO_TAGS, TAGS_CODEC, tagsOfProduct } from "../products/tags/productTags";
import { NO_PRODUCT_TAGS, useProductTagCatalogue } from "../products/tags/tagQueries";
import { RestockTagChips } from "../restock/RestockTagChips";

export const description =
  "What one warehouse holds: every product with a batch there — any team's, archived ones labelled, at 0 too — with its tags, its owner and its units on hand, searched and filtered by tag (any of the picked) on the server and paged. Adjust and Move open from the row's ⋯ (a phone block's ⋯ as a sheet); a row opens the warehouse product page when `opensProduct` is set.";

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

// WarehouseStockList is THE LIST OF WHAT A WAREHOUSE HOLDS (the-stock-screen-lists-what-the-warehouse-has-held): every
// product with a batch in this warehouse — any team's, archived ones labelled, at 0 or not — each with its owner team and
// its units on hand, searched by name or code on the server, paged. A product emptied to 0 stays, so it can still be found
// and adjusted. Two screens show it (a-warehouses-products-is-what-it-holds):
//
//   a warehouse's Products (/products)   its own building; a row opens the warehouse product page
//   root/admin Inventory (/inventory)     the building picked above it; rows open nothing
//
//   [⌕ Search products by product code or name                ×] [All tags ⌄]
//   Product code   · Product                     · Tags                  · Owner          · On hand
//   SL-03-ANG-003    Minyak Goreng 2L [Archived]   [🔒 need_reprint_code]   Toko Anggrek          0   [⋯] Adjust · Move
//                                                                Per page [20 ⌄]  ‹ [1] ›
//
// The search and the tags live in the URL (a-lists-filters-live-in-the-url) — a refresh, or Back from a product, opens the same
// narrowed list. Goods come IN only by a restock (a-box-nobody-raised-comes-in-by-the-teams-restock), so a row offers
// Adjust and Move and no receive.
export function WarehouseStockList({ warehouseId, opensProduct = false, heading }: WarehouseStockListProps) {
  const { current } = useTeam();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const isMobile = useIsMobile();

  const [q, setQ] = useUrlState("q", "", textCodec);
  const [pageSize, setPageSize] = useState(20);

  // Asked of the server once typing pauses, and only from the second character — one letter matches most of a
  // warehouse, and the server refuses it.
  const typed = useDebounced(q.trim());
  const term = [...typed].length >= MIN_TERM ? typed : "";

  // Another warehouse, another term or another page size is a new question, so it starts again at page one — the page is
  // held WITH the question it belongs to, and a different question reads page one without an effect to reset it.
  // THE TAG FILTER (the-team-code-and-product-tags-prototype-is-accepted) — several product tags, ANY of them, in the
  // address (`?tag=1,2`), narrowed on the server (`tag_ids`) inside the list's one count and page. Its options are the
  // products' one list — a picker feed, read once (ProductTagList).
  const [tagIds, setTagIds] = useUrlState("tag", NO_TAGS, TAGS_CODEC);
  const tagged = tagIds.length > 0;
  const tagCatalogue = useProductTagCatalogue(current?.teamId).data ?? NO_PRODUCT_TAGS;

  const question = [warehouseId.toString(), term, pageSize, tagIds.map(String).join(",")].join("|");
  const [paging, setPaging] = useState({ question, page: 1 });
  const page = paging.question === question ? paging.page : 1;
  const setPage = (next: number) => setPaging({ question, page: next });

  const [dialog, setDialog] = useState<{ kind: "adjust" | "move"; row: StockScreenRow } | null>(null);

  const query = useWarehouseStock({ warehouseId, q: term, page, pageSize, tagIds, withReprint: heading !== undefined });

  // THE TAGS a warehouse holding the stock sees (products-have-their-own-tag-list, 🔄 who sees) ride on the rows the list
  // already reads (WarehouseProductSearchItem.tags): a Tag column after the product, a line of chips per phone block.
  const rows = query.data?.rows ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";
  const writes = canWrite(current);

  // The open dialog reads the row's figure as it is NOW — a refetch behind it (a move by the person at the next shelf)
  // reaches the dialog, as it did when the figure was a lookup.
  const onHandNow = (row: StockScreenRow) => rows.find((r) => r.product.id === row.product.id)?.onHand ?? row.onHand;

  const open = (row: StockScreenRow) => navigate(`/inventories/products/${row.product.id}`);

  function clearSearch() {
    setQ("");
    setTagIds(NO_TAGS);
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

  // The product's name, and — when its seller archived it — the label that says so (an archived product held here is
  // still listed, and still adjusted).
  function productName(row: StockScreenRow) {
    const code = row.product.productCode;

    return (
      <HStack gap="2" minW="0">
        <Text lineClamp={2}>{row.product.name}</Text>
        {row.archived && (
          <Badge colorPalette="gray" flexShrink={0} data-testid={`stock-archived-${code}`}>
            {t("products.picker.archived")}
          </Badge>
        )}
      </HStack>
    );
  }

  function list() {
    if (rows.length === 0) {
      return term !== "" || tagged ? (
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
      // A PHONE READS EACH PRODUCT AS A BLOCK (`a-phone-reads-each-line-as-a-block`): the name at full width with its
      // label, then its code and owner, the units on hand at the end, and the row's actions beside them. A block lights
      // up and gives under a thumb only when it opens something (a-table-row-lights-up).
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
                {productName(row)}
                <RestockTagChips tags={tagsOfProduct(row.product)} wrap testId={`stock-tags-${code}`} />
                <HStack gap="2" align="center">
                  <Stack gap="0" flex="1" minW="0">
                    <Text fontSize="sm" color="fg.muted" truncate>
                      {code}
                    </Text>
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
              </Stack>
            );
          })}
        </Stack>
      );
    }

    return (
      <Table.Root size="sm" data-testid="inventory-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("inventory.table.sku")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("inventory.table.product")}</Table.ColumnHeader>
            {/* THE TAG COLUMN after the product — two chips and +N, two lines at most (one-context-per-column-and-never-three-lines). */}
            <Table.ColumnHeader data-testid="inventory-tag-header">{t("products.tags.column")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("inventory.table.owner")}</Table.ColumnHeader>
            <Table.ColumnHeader textAlign="end">{t("inventory.table.onHand")}</Table.ColumnHeader>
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
                  <Table.Cell whiteSpace="nowrap">{code}</Table.Cell>
                  <Table.Cell maxW="24rem">{productName(row)}</Table.Cell>
                  <Table.Cell data-testid={`stock-tags-cell-${code}`}>
                    <RestockTagChips tags={tagsOfProduct(row.product)} testId={`stock-tags-${code}`} />
                  </Table.Cell>
                  <Table.Cell data-testid={`stock-owner-${code}`}>{row.ownerName}</Table.Cell>
                  <Table.Cell textAlign="end" data-testid={`stock-onhand-${code}`}>
                    {row.onHand.toString()}
                  </Table.Cell>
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
  }

  return (
    <>
      {heading?.(query.data?.reprintWaiting ?? 0)}

      <FilterBar
        testId="inventory-filter"
        active={q.trim() !== "" || tagged}
        count={(q.trim() !== "" ? 1 : 0) + (tagged ? 1 : 0)}
        onClear={clearSearch}
      >
        <FilterSearch
          value={q}
          onChange={(value) => {
            setQ(value);
            setPage(1);
          }}
          placeholder={t("inventory.searchPlaceholder")}
          testId="inventory-search"
        />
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
    </>
  );
}
