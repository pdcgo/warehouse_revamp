import { Fragment, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Box, Button, Flex, HStack, Icon, IconButton, Link, Span, Stack, Table, Text } from "@chakra-ui/react";
import { ChevronDown, ChevronRight, PackageOpen, SearchX } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { FilterBar, FilterSearch } from "../../../components/chrome/FilterBar";
import { GrowingPager } from "../../../components/chrome/GrowingPager";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { type RackStockRow, useRackArrivals, useRackContents } from "../../../features/stock/queries";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDate } from "../../../lib/datetime";
import { useDebounced } from "../../../lib/useDebounced";

const PAGE_SIZE_OPTIONS = [10, 20, 50];
const digits = (n: bigint) => n.toLocaleString("id-ID");

// ISI RAK — what lies on the rack, per product: whose it is, good and broken apart, and since when the oldest of it has
// been in the warehouse. A row opens on the restocks its units came in with, oldest first: the order good units leave in.
export function ShelfSection({ warehouseId, rackId }: { warehouseId: bigint; rackId: bigint }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [opened, setOpened] = useState<string[]>([]);

  const term = useDebounced(q.trim());
  const query = useRackContents({ warehouseId, rackId, q: term, page, pageSize });
  const rows = query.data?.rows ?? [];
  const totalItems = query.data?.totalItems ?? 0;

  // A move or an adjustment can empty the page being read: step back to the last one that holds something, or the rack
  // would read as empty.
  const pastTheEnd = !query.isPlaceholderData && rows.length === 0 && totalItems > 0;
  useEffect(() => {
    if (pastTheEnd) setPage(Math.ceil(totalItems / pageSize));
  }, [pastTheEnd, totalItems, pageSize]);

  const search = (value: string) => {
    setQ(value);
    setPage(1);
  };
  const isOpen = (row: RackStockRow) => opened.includes(row.skuId.toString());
  const toggle = (row: RackStockRow) => {
    const id = row.skuId.toString();
    setOpened((was) => (was.includes(id) ? was.filter((x) => x !== id) : [...was, id]));
  };

  const product = (row: RackStockRow) => (
    <ProductListItem product={{ id: row.skuId, productCode: row.productCode, name: row.name, defaultImageUrl: row.imageUrl }} />
  );
  const owner = (row: RackStockRow) => row.ownerName || t("stock.restockList.teamRef", { id: row.teamId.toString() });
  const arrivals = (row: RackStockRow) => <Arrivals warehouseId={warehouseId} rackId={rackId} skuId={row.skuId} />;

  function list() {
    if (query.isError) {
      return (
        <Text color="error.fg" data-testid="rack-shelf-error">
          {rpcError(query.error)}
        </Text>
      );
    }

    if (rows.length === 0) {
      return term !== "" ? (
        <EmptyHint size="sm" icon={SearchX} title={t("stock.rackDetail.shelf.none")} testId="rack-shelf-none" />
      ) : (
        <EmptyHint
          size="sm"
          icon={PackageOpen}
          title={t("stock.rackDetail.shelf.empty")}
          description={t("stock.rackDetail.shelf.emptyHint")}
          testId="rack-shelf-empty"
        />
      );
    }

    if (isMobile) {
      return (
        <Stack gap="3" data-testid="rack-shelf">
          {rows.map((row) => (
            <Stack
              key={row.skuId.toString()}
              gap="2"
              borderWidth="1px"
              borderRadius="md"
              p="3"
              data-testid={`rack-shelf-row-${row.skuId}`}
            >
              {product(row)}
              <Text fontSize="sm" color="fg.muted">
                {owner(row)}
              </Text>
              <Text fontSize="sm">
                <Span fontWeight="bold">{t("stock.rackDetail.shelf.goodCount", { count: Number(row.good) })}</Span>
                {row.broken > 0n && (
                  <Span color="error.fg"> · {t("stock.rackDetail.shelf.brokenCount", { count: Number(row.broken) })}</Span>
                )}
              </Text>
              <Button
                variant="outline"
                aria-expanded={isOpen(row)}
                data-testid={`rack-shelf-toggle-${row.skuId}`}
                onClick={() => toggle(row)}
              >
                <Icon as={isOpen(row) ? ChevronDown : ChevronRight} boxSize="4" />
                {t("stock.rackDetail.shelf.arrivals")}
              </Button>
              {isOpen(row) && arrivals(row)}
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Box overflowX="auto" w="full" minW="0">
        <Table.Root size="sm" data-testid="rack-shelf">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader w="10" />
              <Table.ColumnHeader>{t("stock.rackDetail.shelf.product")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("stock.rackDetail.shelf.team")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("stock.rackDetail.shelf.good")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("stock.rackDetail.shelf.broken")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("stock.rackDetail.shelf.oldest")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.map((row) => (
              <Fragment key={row.skuId.toString()}>
                <Table.Row cursor="pointer" data-testid={`rack-shelf-row-${row.skuId}`} onClick={() => toggle(row)}>
                  <Table.Cell>
                    {/* The keyboard's way in; its click bubbles to the row, which toggles once. */}
                    <IconButton
                      size="xs"
                      variant="ghost"
                      aria-label={t("stock.rackDetail.shelf.arrivalsOf", { name: row.name })}
                      aria-expanded={isOpen(row)}
                      data-testid={`rack-shelf-toggle-${row.skuId}`}
                    >
                      <Icon as={isOpen(row) ? ChevronDown : ChevronRight} boxSize="4" />
                    </IconButton>
                  </Table.Cell>
                  <Table.Cell minW="56">{product(row)}</Table.Cell>
                  <Table.Cell>{owner(row)}</Table.Cell>
                  <Table.Cell textAlign="end" fontWeight="bold">
                    {digits(row.good)}
                  </Table.Cell>
                  <Table.Cell textAlign="end" color={row.broken > 0n ? "error.fg" : "fg.muted"}>
                    {digits(row.broken)}
                  </Table.Cell>
                  <Table.Cell whiteSpace="nowrap">{row.oldestAt ? formatUnixDate(row.oldestAt) : "—"}</Table.Cell>
                </Table.Row>
                {isOpen(row) && (
                  <Table.Row>
                    <Table.Cell />
                    <Table.Cell colSpan={5}>{arrivals(row)}</Table.Cell>
                  </Table.Row>
                )}
              </Fragment>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack gap="card">
      <FilterBar testId="rack-shelf-filter" active={q !== ""} count={q !== "" ? 1 : 0} onClear={() => search("")}>
        <FilterSearch value={q} onChange={search} placeholder={t("stock.rackDetail.shelf.search")} testId="rack-shelf-search" />
      </FilterBar>

      {query.isPending ? (
        <ListSkeleton rows={3} testId="rack-shelf-loading" />
      ) : (
        <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
      )}

      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[term, pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="rack-shelf-pager"
      />
    </Stack>
  );
}

// The restocks a product's units came in with — read only when its row is opened.
function Arrivals({ warehouseId, rackId, skuId }: { warehouseId: bigint; rackId: bigint; skuId: bigint }) {
  const { t } = useTranslation();
  const query = useRackArrivals({ warehouseId, rackId, skuId });

  if (query.isPending) return <ListSkeleton rows={1} testId={`rack-arrivals-loading-${skuId}`} />;
  if (query.isError) return <Text color="error.fg">{rpcError(query.error)}</Text>;

  const hidden = query.data.totalItems - query.data.rows.length;

  return (
    <Stack gap="2" py="1" data-testid={`rack-arrivals-${skuId}`}>
      {query.data.rows.map((a) => (
        <Flex key={a.txId.toString()} gap="4" rowGap="0" wrap="wrap" fontSize="sm" data-testid={`rack-arrival-${a.txId}`}>
          <Text minW="24">{a.placedAt ? formatUnixDate(a.placedAt.seconds) : "—"}</Text>
          <Link asChild colorPalette="brand" variant="underline" minW="32">
            <RouterLink to={`/stock/restock/${a.txId}`}>{a.receipt || `#${a.txId}`}</RouterLink>
          </Link>
          <HStack gap="1">
            <Span fontWeight="bold">{t("stock.rackDetail.shelf.goodCount", { count: Number(a.good) })}</Span>
            {a.broken > 0n && (
              <Span color="error.fg">· {t("stock.rackDetail.shelf.brokenCount", { count: Number(a.broken) })}</Span>
            )}
          </HStack>
        </Flex>
      ))}
      {hidden > 0 && (
        <Text fontSize="sm" color="fg.muted">
          {t("stock.rackDetail.shelf.moreArrivals", { count: hidden })}
        </Text>
      )}
    </Stack>
  );
}
