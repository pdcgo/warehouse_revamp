import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Stack, Table, Text } from "@chakra-ui/react";
import { PackageOpen, Pencil } from "lucide-react";

import { ENDS_BARE, GrowingPager, pagerStepsAside } from "../../../components/chrome/GrowingPager";
import { HoldHint } from "../../../components/chrome/HoldHint";
import { RowMenu, RowMenuDots, type RowMenuItem } from "../../../components/chrome/RowMenu";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ListSkeleton } from "../../../components/feedback/ListSkeleton";
import { RefreshOverlay } from "../../../components/feedback/RefreshOverlay";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BatchPlaceCell } from "../../../features/inventory/BatchRowCells";
import type { RackStockLine } from "../../../gen/warehouse/inventory/v1/rack_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import { useIsMobile } from "../../../layouts/shell";
import { fromHere } from "../../../lib/cameFrom";
import { formatRupiah } from "../../../lib/money";
import { ROW_OPENS } from "../../../lib/motion";
import type { RackShelf } from "../useRackShelf";
import { RackGoodsBlock } from "./RackGoodsBlock";

export const PAGE_SIZE_OPTIONS = [10, 20, 50];

/**
 * WHAT IS ON THE RACK — each product, whose it is, how many are here, one unit's cost and what they are worth; on a phone a
 * card each. A product opens its page, which says where else it sits.
 *
 * Its one act is Sesuaikan Stok (broken-is-recorded-by-a-count-or-a-quick-adjust): the row's ⋯, a phone card held. `onAdjust`
 * is given only to those who may — without it there is no ⋯ and no hold. Not for a product the catalogue could not name:
 * the dialog adjusts a product it shows.
 *
 * The money is drawn only where the server sent it: a read with none shows no empty column and no Rp 0.
 */
export function RackGoods({
  shelf,
  onAdjust,
}: {
  shelf: RackShelf;
  onAdjust?: (product: Product, onHand: bigint) => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const { lines, products, teams, page, pageSize, totalItems } = shelf;

  if (shelf.error) {
    return (
      <Text color="error.fg" data-testid="rack-detail-stock-error">
        {shelf.error}
      </Text>
    );
  }

  if (shelf.loading) return <ListSkeleton rows={3} testId="rack-stock-loading" />;

  // AN EMPTY SHELF SAYS SO, AND WHAT FILLS IT (an-empty-list-shows-a-hint).
  if (lines.length === 0) {
    return (
      <EmptyHint
        size="sm"
        icon={PackageOpen}
        title={t("racks.detail.empty")}
        description={t("racks.detail.emptyHint")}
        testId="rack-detail-empty"
      />
    );
  }

  const productOf = (line: RackStockLine) => products.get(line.productId.toString());
  // WHOSE IT IS — a warehouse holds other teams' goods. The names arrive after the rows, so until then, and when they
  // cannot be read, the team's id; a product the catalogue could not name has no known owner.
  const ownerOf = (line: RackStockLine): { name: string | undefined; code?: string } => {
    const product = productOf(line);
    if (!product) return { name: undefined };
    const team = teams.get(product.teamId.toString());
    return { name: team?.name ?? t("productListItem.teamFallback", { id: product.teamId.toString() }), code: team?.teamCode };
  };

  // A product that did not resolve still gets a ROW and its count: the box is on the shelf whether or not the catalogue
  // still lists it. Shown without its team, which has its own column.
  const productItem = (line: RackStockLine) => {
    const product = productOf(line);
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl;

    return (
      <ProductListItem
        product={
          product
            ? { ...product, teamId: undefined }
            : { id: line.productId, name: t("racks.detail.productUnknown", { id: line.productId.toString() }) }
        }
        productCodeCopyable
        onImageClick={
          product && src
            ? (event) => {
                event.stopPropagation();
                setPreview({ src, title: product.name, caption: product.productCode });
              }
            : undefined
        }
      />
    );
  };

  // ⚠ UNKNOWN IS NOT FREE: a word, never "Rp 0".
  const money = (line: RackStockLine, value: number | undefined) =>
    line.costKnown ? formatRupiah(value ?? 0) : t("racks.detail.costUnknown");
  // `cost_known` is set, true or false, on every line the server priced.
  const priced = lines.some((line) => line.costKnown !== undefined);

  const open = (line: RackStockLine) =>
    productOf(line) && (() => navigate(`/inventories/products/${line.productId}`, { state: fromHere(location) }));

  const menuItems = (line: RackStockLine): RowMenuItem[] => {
    const product = productOf(line);
    return onAdjust && product
      ? [
          {
            id: "adjust",
            label: t("racks.detail.adjustStock"),
            icon: Pencil,
            testId: `rack-action-adjust-${line.productId}`,
            onSelect: () => onAdjust(product, line.onHand),
          },
        ]
      : [];
  };
  const menuTitle = (line: RackStockLine) =>
    t("inventory.rowMenuTitle", { code: productOf(line)?.productCode ?? `#${line.productId}` });

  // With no pager under it, no line under its last row (the-batch-page-hides-a-pager-that-fits).
  const pagerAside = pagerStepsAside({ page, total: totalItems, pageSize, pageSizeOptions: PAGE_SIZE_OPTIONS });

  const blocks = (
    <Stack gap="3" data-testid="rack-detail-stock">
      {onAdjust && <HoldHint testId="rack-goods-hold-hint" />}
      {lines.map((line) => (
        <RackGoodsBlock
          key={line.productId.toString()}
          id={line.productId}
          product={productItem(line)}
          owner={ownerOf(line).name}
          onHand={line.onHand}
          unitCost={
            !priced ? undefined : line.costKnown ? t("racks.detail.perPiece", { price: formatRupiah(line.unitCost ?? 0) }) : t("racks.detail.costUnknown")
          }
          value={priced ? (line.costKnown ? formatRupiah(line.value ?? 0) : "—") : undefined}
          menu={{ title: menuTitle(line), items: menuItems(line) }}
          onOpen={open(line)}
        />
      ))}
    </Stack>
  );

  const table = (
    // The table scrolls inside its own box, never the page.
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" css={pagerAside ? ENDS_BARE : undefined} data-testid="rack-detail-stock">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("racks.detail.product")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("racks.detail.team")}</Table.ColumnHeader>
            {/* This rack's share, not the warehouse's total. */}
            <Table.ColumnHeader textAlign="end" whiteSpace="nowrap">
              {t("racks.detail.onThisRack")}
            </Table.ColumnHeader>
            {priced && (
              <Table.ColumnHeader textAlign="end" whiteSpace="nowrap">
                {t("racks.detail.unitCost")}
              </Table.ColumnHeader>
            )}
            {priced && <Table.ColumnHeader textAlign="end">{t("racks.detail.lineValue")}</Table.ColumnHeader>}
            {onAdjust && <Table.ColumnHeader w="1" aria-label={t("racks.detail.rowActions")} />}
          </Table.Row>
        </Table.Header>

        <Table.Body>
          {lines.map((line) => {
            const id = line.productId;
            const opens = open(line);
            const row = (
              <Table.Row key={id.toString()} {...(opens ? ROW_OPENS : {})} data-testid={`rack-stock-row-${id}`} onClick={opens}>
                <Table.Cell minW="14rem">{productItem(line)}</Table.Cell>
                <Table.Cell>
                  <BatchPlaceCell {...ownerOf(line)} testId={`rack-stock-team-${id}`} />
                </Table.Cell>
                <Table.Cell textAlign="end" fontWeight="bold" data-testid={`rack-stock-onhand-${id}`}>
                  {line.onHand.toString()}
                </Table.Cell>
                {priced && (
                  <Table.Cell textAlign="end" whiteSpace="nowrap" data-testid={`rack-unit-cost-${id}`}>
                    {money(line, line.unitCost)}
                  </Table.Cell>
                )}
                {priced && (
                  <Table.Cell textAlign="end" whiteSpace="nowrap" fontWeight="bold" data-testid={`rack-line-value-${id}`}>
                    {line.costKnown ? formatRupiah(line.value ?? 0) : "—"}
                  </Table.Cell>
                )}
                {onAdjust && (
                  <Table.Cell textAlign="end">
                    <RowMenuDots label={t("racks.detail.rowActions")} testId={`rack-row-actions-${id}`} />
                  </Table.Cell>
                )}
              </Table.Row>
            );

            return onAdjust ? (
              <RowMenu key={id.toString()} title={menuTitle(line)} items={menuItems(line)} testId={`rack-row-menu-${id}`}>
                {row}
              </RowMenu>
            ) : (
              row
            );
          })}
        </Table.Body>
      </Table.Root>
    </Box>
  );

  return (
    <Stack gap="card">
      {/* A re-read — a write on the page, a page turned — dims the rows already drawn (HARD RULE 10). */}
      <RefreshOverlay busy={shelf.refreshing}>{phone ? blocks : table}</RefreshOverlay>
      <GrowingPager
        page={page}
        onPageChange={shelf.setPage}
        hasNext={page * pageSize < totalItems}
        resetKey={String(pageSize)}
        pageSize={pageSize}
        pageSizeOptions={PAGE_SIZE_OPTIONS}
        total={totalItems}
        testId="rack-stock-pager"
        onPageSizeChange={shelf.setPageSize}
      />
      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Stack>
  );
}
