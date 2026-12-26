import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Span, Stack, Table, Text } from "@chakra-ui/react";

import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BatchPlaceCell } from "../../../features/inventory/BatchRowCells";
import { OpnameDifference } from "../../../features/opname/OpnameBadges";
import type { OpnameFinalizeProduct } from "../../../gen/warehouse/inventory/v1/opname_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../../layouts/shell";
import { fromHere } from "../../../lib/cameFrom";
import { formatRupiahNumber } from "../../../lib/money";
import { ROWS_OPEN } from "../../../lib/motion";
import { useElementWidth } from "../../../lib/useElementWidth";
import { SettlementBlock } from "./SettlementBlock";
import { SettlementBatch, SettlementKind, type SettlementLine, useSettlementLines } from "./settlementLines";

/** Below this the batch has no column of its own: it reads under the kind. */
const BATCH_COLUMN_FROM = 960;
/** A line down the rows' middle: the product and its figures on the left, the kinds they are made of on the right. */
const KIND_START = { ps: "4", borderStartWidth: "1px", borderStartColor: "border" } as const;

/**
 * WHAT FINALIZE POSTS, ONE TABLE — a row per kind and batch, the product and its figures standing once beside all of its
 * rows. The figures are summed over its racks, so the rows on the right are the difference on the left, told apart:
 *
 *   Produk              Tim           Sistem Hitungan Selisih  Jenis            Batch  Unit     Harga    Jumlah
 *   ┌─────────────────────────────────────────────────────────┬──────────────────────────────────────────────────┐
 *   │ [img] Minyak 2L   Toko Anggrek    10      7       −3    │ [Hilang]         #31    2   Rp 30.000  Rp 60.000 │
 *   │       SL-03-ANG   SL-03                                 ├──────────────────────────────────────────────────┤
 *   │                                                         │ [Hilang]         #34    1   Rp 32.000  Rp 32.000 │
 *   └─────────────────────────────────────────────────────────┴──────────────────────────────────────────────────┘
 *
 * The rows of a product light up together and open its page. On a phone, a block per product.
 */
export function SettlementRows({
  settled,
  products,
  teams,
}: {
  settled: OpnameFinalizeProduct[];
  /** For their pictures alone — the names and the codes are the count's. */
  products: Map<string, Product> | undefined;
  teams: Record<string, Team> | undefined;
}) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const phone = useIsMobile();
  const linesOf = useSettlementLines();
  const [boxRef, boxWidth] = useElementWidth<HTMLDivElement>();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);
  const batchColumn = boxWidth >= BATCH_COLUMN_FROM;

  const open = (p: OpnameFinalizeProduct) => navigate(`/inventories/products/${p.productId}`, { state: fromHere(location) });
  const teamOf = (p: OpnameFinalizeProduct) => teams?.[p.teamId.toString()];
  const teamName = (p: OpnameFinalizeProduct) => teamOf(p)?.name ?? `#${p.teamId}`;
  const productItem = (p: OpnameFinalizeProduct) => {
    const product = products?.get(p.productId.toString());
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl;

    return (
      <ProductListItem
        product={{
          id: p.productId,
          name: p.productName,
          productCode: p.productCode,
          defaultImageUrl: product?.defaultImageUrl,
          defaultImageThumbnailUrl: product?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={
          src
            ? (event) => {
                event.stopPropagation();
                setPreview({ src, title: p.productName, caption: p.productCode });
              }
            : undefined
        }
      />
    );
  };
  const keyOf = (p: OpnameFinalizeProduct) => `${p.teamId}:${p.productId}`;

  if (phone) {
    return (
      <Stack gap="3" data-testid="opname-finalize-blocks">
        {settled.map((p) => (
          <SettlementBlock
            key={keyOf(p)}
            settlement={p}
            product={productItem(p)}
            team={teamName(p)}
            lines={linesOf(p)}
            onOpen={() => open(p)}
          />
        ))}
        <ImagePreview target={preview} onClose={() => setPreview(null)} />
      </Stack>
    );
  }

  const lineCells = (p: OpnameFinalizeProduct, line: SettlementLine) => (
    <>
      <Table.Cell {...KIND_START} data-testid={`opname-finalize-kind-${p.productId}`}>
        <Stack gap="1" align="start">
          <SettlementKind line={line} />
          {!batchColumn && <SettlementBatch line={line} nowrap />}
        </Stack>
      </Table.Cell>
      {batchColumn && (
        <Table.Cell>
          {line.batch ?? <Span color="fg.muted">—</Span>}
          {line.claims && (
            <Text fontSize="xs" color="fg.muted">
              {line.claims}
            </Text>
          )}
        </Table.Cell>
      )}
      <Table.Cell ps="1" textAlign="end" fontVariantNumeric="tabular-nums">
        {line.units.toString()}
      </Table.Cell>
      <Table.Cell ps="1" textAlign="end" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
        {line.price === undefined ? <Span color="fg.muted">—</Span> : formatRupiahNumber(line.price)}
      </Table.Cell>
      <Table.Cell ps="1" textAlign="end" fontWeight="bold" fontVariantNumeric="tabular-nums" whiteSpace="nowrap">
        {line.amount === undefined ? (
          <Span color="fg.muted" fontWeight="normal">
            —
          </Span>
        ) : (
          formatRupiahNumber(line.amount)
        )}
      </Table.Cell>
    </>
  );

  return (
    // The table scrolls inside its own box, never the page.
    <Box ref={boxRef} overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" data-testid="opname-finalize-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("opnameSession.detail.table.product")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.detail.table.team")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.detail.table.book")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.detail.table.count")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" pe="4" textAlign="end">{t("opnameSession.detail.table.difference")}</Table.ColumnHeader>
            <Table.ColumnHeader ps={KIND_START.ps}>{t("opnameSession.finalize.lines.type")}</Table.ColumnHeader>
            {batchColumn && <Table.ColumnHeader>{t("opnameSession.finalize.lines.batch")}</Table.ColumnHeader>}
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.finalize.lines.units")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.finalize.lines.price")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.finalize.lines.amount")}</Table.ColumnHeader>
          </Table.Row>
        </Table.Header>
        {settled.map((p) => {
          const lines = linesOf(p);
          const span = { rowSpan: Math.max(1, lines.length) };

          return (
            <Table.Body key={keyOf(p)} {...ROWS_OPEN} onClick={() => open(p)} data-testid={`opname-finalize-product-${p.productId}`}>
              {lines.map((line, i) => (
                <Table.Row key={line.key}>
                  {i === 0 && (
                    <>
                      <Table.Cell {...span} minW="11rem">
                        {productItem(p)}
                      </Table.Cell>
                      <Table.Cell {...span} minW="7rem">
                        <BatchPlaceCell name={teamName(p)} code={teamOf(p)?.teamCode} testId={`opname-finalize-team-${p.productId}`} />
                      </Table.Cell>
                      <Table.Cell {...span} ps="1" textAlign="end" fontVariantNumeric="tabular-nums">
                        {p.bookCount.toString()}
                      </Table.Cell>
                      <Table.Cell {...span} ps="1" textAlign="end" fontWeight="bold" fontVariantNumeric="tabular-nums">
                        {p.sellableCount.toString()}
                      </Table.Cell>
                      <Table.Cell {...span} ps="1" pe="4" textAlign="end">
                        <OpnameDifference value={p.sellableCount - p.bookCount} testId={`opname-finalize-difference-${p.productId}`} />
                      </Table.Cell>
                    </>
                  )}
                  {lineCells(p, line)}
                </Table.Row>
              ))}
            </Table.Body>
          );
        })}
      </Table.Root>
      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Box>
  );
}
