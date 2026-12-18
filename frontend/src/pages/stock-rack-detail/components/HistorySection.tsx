import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Link as RouterLink } from "react-router-dom";
import { Badge, Box, Flex, Link, Stack, Table, Text } from "@chakra-ui/react";
import { ArrowRightLeft, ClipboardCheck, History, PackageCheck } from "lucide-react";

import { rpcError } from "../../../api/clients";
import { FilterChips } from "../../../components/chrome/FilterChips";
import { GrowingPager } from "../../../components/chrome/GrowingPager";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { type RackHistoryRow, useRackHistory } from "../../../features/stock/queries";
import { useActors } from "../../../features/users/queries";
import { RackHistoryGroup, RackHistoryKind } from "../../../gen/warehouse/stock/v1/rack_pb";
import { useIsMobile } from "../../../layouts/shell";
import { formatUnixDateTimeShort } from "../../../lib/datetime";

const PAGE_SIZE_OPTIONS = [10, 20, 50];

const KIND: Record<RackHistoryKind, { palette: string; key: string }> = {
  [RackHistoryKind.UNSPECIFIED]: { palette: "gray", key: "other" },
  [RackHistoryKind.PLACED]: { palette: "info", key: "placed" },
  // Not gray: in dark mode a gray badge is the very colour of the card, and disappears.
  [RackHistoryKind.MOVED_IN]: { palette: "indigo", key: "movedIn" },
  [RackHistoryKind.MOVED_OUT]: { palette: "indigo", key: "movedOut" },
  [RackHistoryKind.BROKEN]: { palette: "error", key: "broken" },
  [RackHistoryKind.LOST]: { palette: "warning", key: "lost" },
  [RackHistoryKind.FOUND]: { palette: "success", key: "found" },
};

const signed = (n: bigint) => (n === 0n ? "—" : `${n > 0n ? "+" : "−"}${(n < 0n ? -n : n).toLocaleString("id-ID")}`);

// RIWAYAT — why the rack holds what it holds: each put-away, move and adjustment that changed it, newest first, one row
// per product, with how many units it added or took, good and broken apart.
export function HistorySection({ warehouseId, rackId }: { warehouseId: bigint; rackId: bigint }) {
  const { t } = useTranslation();
  const isMobile = useIsMobile();

  const [group, setGroup] = useState(RackHistoryGroup.UNSPECIFIED);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const query = useRackHistory({ warehouseId, rackId, group, page, pageSize });
  const rows = query.data?.rows ?? [];
  const totalItems = query.data?.totalItems ?? 0;
  const actors = useActors(rows.map((r) => r.createdBy)).data;

  const when = (r: RackHistoryRow) => formatUnixDateTimeShort(r.createdAt?.seconds ?? 0n);
  const who = (r: RackHistoryRow) =>
    actors?.get(r.createdBy.toString())?.name ?? t("stock.restockDetail.userRef", { id: r.createdBy.toString() });

  // "Pindah keluar ke B-01" is ONE phrase, so the other rack is inside the badge: beside it, the badge's edge and the gap
  // after it tore the sentence in two. Units that left went TO the other rack, units that came in came FROM it.
  const badge = (r: RackHistoryRow) => (
    <Badge colorPalette={KIND[r.kind].palette} maxW="full" flexShrink={0}>
      {t(`stock.rackDetail.history.kind.${KIND[r.kind].key}`)}
      {r.otherRackId !== 0n && (
        <>
          {" "}
          {t(r.good + r.broken < 0n ? "stock.rackDetail.history.toRack" : "stock.rackDetail.history.fromRack")}{" "}
          <Link asChild variant="underline" textDecorationColor="currentColor" color="inherit" fontWeight="bold" display="block" truncate>
            <RouterLink to={`/stock/racks/${r.otherRackId}`}>{r.otherRackName}</RouterLink>
          </Link>
        </>
      )}
    </Badge>
  );

  /** The restock the units came in with. */
  const restock = (r: RackHistoryRow) =>
    r.kind === RackHistoryKind.PLACED && (
      <Link asChild colorPalette="brand" variant="underline">
        <RouterLink to={`/stock/restock/${r.txId}`}>{r.receipt || `#${r.txId}`}</RouterLink>
      </Link>
    );

  const product = (r: RackHistoryRow) => (
    <ProductListItem product={{ id: r.skuId, productCode: r.productCode, name: r.name, defaultImageUrl: r.imageUrl }} />
  );
  const note = (r: RackHistoryRow) =>
    r.notes !== "" && (
      <Text fontSize="xs" color="fg.muted" lineClamp={1} title={r.notes}>
        {r.notes}
      </Text>
    );

  function list() {
    if (query.isError) {
      return (
        <Text color="error.fg" data-testid="rack-history-error">
          {rpcError(query.error)}
        </Text>
      );
    }

    if (rows.length === 0) {
      return <EmptyHint size="sm" icon={History} title={t("stock.rackDetail.history.empty")} testId="rack-history-empty" />;
    }

    if (isMobile) {
      return (
        <Stack gap="3" data-testid="rack-history">
          {rows.map((r, i) => (
            <Stack key={i} gap="2" borderWidth="1px" borderRadius="md" p="3" data-testid={`rack-history-row-${i}`}>
              <Flex align="center" gap="2" wrap="wrap" fontSize="sm">
                {badge(r)}
                {restock(r)}
              </Flex>
              {product(r)}
              <Text fontSize="sm" fontWeight="bold">
                {r.good !== 0n && t("stock.rackDetail.history.goodChange", { change: signed(r.good) })}
                {r.good !== 0n && r.broken !== 0n && " · "}
                {r.broken !== 0n && t("stock.rackDetail.history.brokenChange", { change: signed(r.broken) })}
              </Text>
              {note(r)}
              <Text fontSize="xs" color="fg.muted">
                {when(r)} · {who(r)}
              </Text>
            </Stack>
          ))}
        </Stack>
      );
    }

    return (
      <Box overflowX="auto" w="full" minW="0">
        <Table.Root size="sm" data-testid="rack-history">
          <Table.Header>
            <Table.Row>
              <Table.ColumnHeader>{t("stock.rackDetail.history.when")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("stock.rackDetail.history.event")}</Table.ColumnHeader>
              <Table.ColumnHeader>{t("stock.rackDetail.shelf.product")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("stock.rackDetail.shelf.good")}</Table.ColumnHeader>
              <Table.ColumnHeader textAlign="end">{t("stock.rackDetail.shelf.broken")}</Table.ColumnHeader>
            </Table.Row>
          </Table.Header>
          <Table.Body>
            {rows.map((r, i) => (
              <Table.Row key={i} data-testid={`rack-history-row-${i}`}>
                {/* Who and when are one fact: the act. */}
                <Table.Cell whiteSpace="nowrap">
                  <Text>{when(r)}</Text>
                  <Text fontSize="xs" color="fg.muted">
                    {who(r)}
                  </Text>
                </Table.Cell>
                <Table.Cell minW="64">
                  <Flex align="center" gap="2" whiteSpace="nowrap">
                    {badge(r)}
                    {restock(r)}
                  </Flex>
                  {note(r)}
                </Table.Cell>
                <Table.Cell w="full" minW="56">{product(r)}</Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold">
                  {signed(r.good)}
                </Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold">
                  {signed(r.broken)}
                </Table.Cell>
              </Table.Row>
            ))}
          </Table.Body>
        </Table.Root>
      </Box>
    );
  }

  return (
    <Stack gap="card">
      <FilterChips
        value={group}
        onChange={(g) => {
          setGroup(g);
          setPage(1);
        }}
        all={RackHistoryGroup.UNSPECIFIED}
        allLabel={t("stock.rackDetail.history.all")}
        options={[
          { value: RackHistoryGroup.PLACEMENT, label: t("stock.rackDetail.history.placements"), icon: PackageCheck },
          { value: RackHistoryGroup.MOVE, label: t("stock.rackDetail.history.moves"), icon: ArrowRightLeft },
          { value: RackHistoryGroup.ADJUSTMENT, label: t("stock.rackDetail.history.adjustments"), icon: ClipboardCheck },
        ]}
        ariaLabel={t("stock.rackDetail.history.filter")}
        scroll={isMobile}
        testId="rack-history-group"
      />

      {query.isPending ? (
        <ListSkeleton rows={3} testId="rack-history-loading" />
      ) : (
        <RefreshOverlay busy={query.isFetching && !query.isPending}>{list()}</RefreshOverlay>
      )}

      <GrowingPager
        page={page}
        onPageChange={setPage}
        hasNext={query.isPlaceholderData ? undefined : page * pageSize < totalItems}
        resetKey={[group, pageSize].join("|")}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        onPageSizeChange={(n) => {
          setPageSize(n);
          setPage(1);
        }}
        testId="rack-history-pager"
      />
    </Stack>
  );
}
