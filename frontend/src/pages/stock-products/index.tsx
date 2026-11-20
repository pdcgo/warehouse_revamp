import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, ButtonGroup, HStack, Heading, IconButton, Icon, Stack, Table, Text } from "@chakra-ui/react";
import { Boxes, LayoutGrid, List, SearchX } from "lucide-react";

import { rpcError } from "../../api/clients";
import { FilterBar, FilterSearch } from "../../components/chrome/FilterBar";
import { GrowingPager } from "../../components/chrome/GrowingPager";
import { EmptyHint } from "../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../components/feedback/RefreshOverlay";
import { NotImplementedSummary } from "../../features/pending/NotImplementedSummary";
import { useStockSkus } from "../../features/stock/queries";
import { useTeam } from "../../features/team/TeamContext";
import { useIsMobile } from "../../layouts/shell";
import { oneOfCodec, textCodec, useUrlState } from "../../lib/urlState";
import { useDebounced } from "../../lib/useDebounced";
import { SkuMasonry } from "./components/SkuMasonry";
import { FIGURES, FigureIcon, SkuActions, SkuFigures, SkuName } from "./components/SkuParts";
import { STOCK_PRODUCTS_PENDING } from "./pending";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
// One letter matches most of a warehouse — the list stays unnarrowed until the second, as on the inventory Products.
const MIN_TERM = 2;
const LIGHTS_UP = { _hover: { "& > td": { bg: "bg.muted" } } } as const;
const VIEWS = ["table", "card"] as const;
const VIEW_CODEC = oneOfCodec(VIEWS);

// ⚠ stock_thoni — PRODUK (THONI): what this warehouse holds on stock_service (SkuList over SKU_STATEMENT), in the look of
// the inventory Products (tampilan-ikut-layar-yang-ada). Every SKU with a statement here — any team's, at 0 too — with
// its four figures. Adjust and Move are shown and disabled (pending.ts); a row opens nothing yet.
//
// Two views of the same page (owner, 2026-11-18): the TABLE, and CARDS in a masonry grid, each with the product's
// picture (SkuMasonry). The view lives in the URL with the search; both page with the same GrowingPager.
//
//   Produk (Thoni) [Gudang Pusat]
//   [⌕ Search products by product code or name          ×]          [☰ | ▦]
//   Product code · Product · Owner · Ready · On the way · Broken · Lost · Actions
export function StockProductsPage() {
  const { current } = useTeam();
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [q, setQ] = useUrlState("q", "", textCodec);
  const [view, setView] = useUrlState("view", "table", VIEW_CODEC);
  const [pageSize, setPageSize] = useState(20);

  const typed = useDebounced(q.trim());
  const term = [...typed].length >= MIN_TERM ? typed : "";

  const warehouseId = current?.teamId;
  const question = [warehouseId?.toString(), term, pageSize].join("|");
  const [paging, setPaging] = useState({ question, page: 1 });
  const page = paging.question === question ? paging.page : 1;
  const setPage = (next: number) => setPaging({ question, page: next });

  const query = useStockSkus({ warehouseId, q: term, page, pageSize });
  const rows = query.data?.rows ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const error = query.isError ? rpcError(query.error) : "";

  if (!current) {
    return null;
  }

  function clearSearch() {
    setQ("");
    setPage(1);
  }

  const viewSwitch = (
    <ButtonGroup size="sm" variant="outline" attached data-testid="stock-products-view">
      {VIEWS.map((v) => (
        <IconButton
          key={v}
          aria-label={t(`stock.products.view.${v}`)}
          title={t(`stock.products.view.${v}`)}
          aria-pressed={view === v}
          variant={view === v ? "subtle" : "outline"}
          colorPalette={view === v ? "brand" : "gray"}
          onClick={() => setView(v)}
          data-testid={`stock-products-view-${v}`}
        >
          <Icon as={v === "table" ? List : LayoutGrid} boxSize="4" />
        </IconButton>
      ))}
    </ButtonGroup>
  );

  function table() {
    if (isMobile) {
      // A PHONE READS EACH PRODUCT AS A BLOCK (a-phone-reads-each-line-as-a-block): the name, its code and owner, the four
      // figures two by two, the actions beside them.
      return (
        <Stack gap="2" data-testid="stock-products-table">
          {rows.map((row) => {
            const code = row.productCode;

            return (
              <Stack key={row.skuId.toString()} data-testid={`stock-row-${code}`} borderWidth="1px" borderRadius="md" p="3" gap="1">
                <SkuName row={row} />
                <HStack gap="2" align="center">
                  <Stack gap="0" flex="1" minW="0">
                    <Text fontSize="sm" color="fg.muted" truncate>
                      {code} · <span data-testid={`stock-owner-${code}`}>{row.ownerName}</span>
                    </Text>
                    <SkuFigures row={row} />
                  </Stack>
                  <Box onClick={(e) => e.stopPropagation()}>
                    <SkuActions row={row} />
                  </Box>
                </HStack>
              </Stack>
            );
          })}
        </Stack>
      );
    }

    return (
      <Table.Root size="sm" data-testid="stock-products-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("inventory.table.sku")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("inventory.table.product")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("inventory.table.owner")}</Table.ColumnHeader>
            {FIGURES.map((f) => (
              <Table.ColumnHeader key={f} textAlign="end">
                <HStack gap="1.5" justify="end">
                  <FigureIcon figure={f} />
                  {t(`stock.products.figure.${f}`)}
                </HStack>
              </Table.ColumnHeader>
            ))}
            <Table.ColumnHeader textAlign="end">{t("inventory.table.actions")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {rows.map((row) => {
            const code = row.productCode;

            return (
              <Table.Row key={row.skuId.toString()} data-testid={`stock-row-${code}`} css={LIGHTS_UP}>
                <Table.Cell whiteSpace="nowrap">{code}</Table.Cell>
                <Table.Cell maxW="24rem">
                  <SkuName row={row} />
                </Table.Cell>
                <Table.Cell data-testid={`stock-owner-${code}`}>{row.ownerName}</Table.Cell>
                {FIGURES.map((f) => (
                  <Table.Cell key={f} textAlign="end" data-testid={`stock-${f}-${code}`}>
                    {row[f].toString()}
                  </Table.Cell>
                ))}
                <Table.Cell textAlign="end">
                  <SkuActions row={row} />
                </Table.Cell>
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
    );
  }

  function list() {
    if (rows.length === 0) {
      return term !== "" ? (
        <EmptyHint
          icon={SearchX}
          title={t("inventory.noneMatch")}
          description={t("emptyHint.noMatch")}
          testId="stock-products-none-match"
          action={
            <Button variant="outline" colorPalette="gray" onClick={clearSearch}>
              {t("common.clearFilters")}
            </Button>
          }
        />
      ) : (
        <EmptyHint icon={Boxes} title={t("inventory.empty")} description={t("stock.products.emptyHint")} testId="stock-products-empty" />
      );
    }

    return view === "card" ? <SkuMasonry rows={rows} /> : table();
  }

  return (
    <Stack gap="section" animationStyle="enter" data-testid="stock-products-page">
      <Stack gap="1" minW="0">
        <HStack gap="card" wrap="wrap">
          <Heading size="md">{t("nav.stockThoniProducts")}</Heading>
          <Badge colorPalette="brand">{current.teamName || `Team #${current.teamId}`}</Badge>
        </HStack>
        <Text color="fg.muted" fontSize="sm">
          {t("stock.products.lead")}
        </Text>
      </Stack>

      <NotImplementedSummary list={STOCK_PRODUCTS_PENDING} />

      <FilterBar
        testId="stock-products-filter"
        active={q.trim() !== ""}
        count={q.trim() !== "" ? 1 : 0}
        onClear={clearSearch}
        actions={viewSwitch}
      >
        <FilterSearch
          value={q}
          onChange={(value) => {
            setQ(value);
            setPage(1);
          }}
          placeholder={t("inventory.searchPlaceholder")}
          testId="stock-products-search"
        />
      </FilterBar>

      {error && (
        <Text color="error.fg" data-testid="stock-products-error">
          {error}
        </Text>
      )}

      {query.isPending ? (
        <ListSkeleton testId="stock-products-loading" />
      ) : (
        !error && <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
      )}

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
        testId="stock-products-pager"
      />
    </Stack>
  );
}
