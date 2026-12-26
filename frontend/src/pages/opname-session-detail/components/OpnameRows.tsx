import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocation, useNavigate } from "react-router-dom";
import { Box, Button, Span, Stack, Table } from "@chakra-ui/react";
import { ClipboardList, SearchX, Undo2 } from "lucide-react";

import { RowStepButton } from "../../../components/chrome/RowStepButton";
import { EmptyHint } from "../../../components/feedback/EmptyHint";
import { ImagePreview, type PreviewTarget } from "../../../components/feedback/ImagePreview";
import { ProductListItem } from "../../../components/products/ProductListItem";
import { BatchPlaceCell } from "../../../features/inventory/BatchRowCells";
import { differenceOf } from "../../../features/opname/adapt";
import { OpnameDifference, OpnameDrafts, OpnameRowStateBadge } from "../../../features/opname/OpnameBadges";
import { type OpnameRow, OpnameRowStatus } from "../../../gen/warehouse/inventory/v1/opname_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";
import type { Team } from "../../../gen/warehouse/team/v1/team_pb";
import { useIsMobile } from "../../../layouts/shell";
import { fromHere } from "../../../lib/cameFrom";
import { ROW_OPENS } from "../../../lib/motion";
import { OpnameRowBlock } from "./OpnameRowBlock";

/**
 * THE ROWS OF THE COUNT, WITH THE BOOK — a product on a rack each: what the system says, what was counted, the difference and
 * the reason staff wrote for it. A row opens its product. Its one act is sending a counted row back
 * (a-counted-row-is-read-only-until-sent-back): a button at the row's end, at a phone card's foot — given only while the
 * count is active, to whoever may write.
 */
export function OpnameRows({
  rows,
  products,
  teams,
  nameOf,
  onSendBack,
  onClear,
}: {
  rows: OpnameRow[];
  products: Map<string, Product> | undefined;
  teams: Record<string, Team> | undefined;
  nameOf: (userId: bigint) => string;
  onSendBack?: (row: OpnameRow) => void;
  /** Given while something narrows the rows — what an empty list offers. */
  onClear?: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const navigate = useNavigate();
  const location = useLocation();
  const [preview, setPreview] = useState<PreviewTarget | null>(null);

  if (rows.length === 0) {
    return (
      <EmptyHint
        size="sm"
        icon={onClear ? SearchX : ClipboardList}
        title={t("opnameSession.detail.empty")}
        description={onClear ? t("emptyHint.noMatch") : undefined}
        action={
          onClear && (
            <Button variant="outline" colorPalette="gray" onClick={onClear}>
              {t("common.clearFilters")}
            </Button>
          )
        }
        testId="opname-detail-empty"
      />
    );
  }

  const teamOf = (row: OpnameRow) => teams?.[row.teamId.toString()];
  const open = (row: OpnameRow) => navigate(`/inventories/products/${row.productId}`, { state: fromHere(location) });

  // The name and the code are the snapshot's; only the picture is looked up.
  const productItem = (row: OpnameRow) => {
    const product = products?.get(row.productId.toString());
    const src = product?.defaultImageUrl || product?.defaultImageThumbnailUrl;

    return (
      <ProductListItem
        product={{
          id: row.productId,
          name: row.productName,
          productCode: row.productCode,
          defaultImageUrl: product?.defaultImageUrl,
          defaultImageThumbnailUrl: product?.defaultImageThumbnailUrl,
        }}
        productCodeCopyable
        onImageClick={
          src
            ? (event) => {
                event.stopPropagation();
                setPreview({ src, title: row.productName, caption: row.productCode });
              }
            : undefined
        }
      />
    );
  };

  const sendBackOf = (row: OpnameRow) =>
    onSendBack && row.status === OpnameRowStatus.COUNTED ? () => onSendBack(row) : undefined;

  if (phone) {
    return (
      <Stack gap="3" data-testid="opname-detail-blocks">
        {rows.map((row) => (
          <OpnameRowBlock
            key={row.id.toString()}
            row={row}
            product={productItem(row)}
            team={teamOf(row)?.name ?? `#${row.teamId}`}
            by={nameOf(row.countedById)}
            onSendBack={sendBackOf(row)}
            onOpen={() => open(row)}
          />
        ))}
        <ImagePreview target={preview} onClose={() => setPreview(null)} />
      </Stack>
    );
  }

  return (
    // The table scrolls inside its own box, never the page.
    <Box overflowX="auto" w="full" maxW="full" minW="0">
      <Table.Root size="sm" data-testid="opname-detail-table">
        <Table.Header>
          <Table.Row>
            <Table.ColumnHeader>{t("opnameSession.detail.table.rack")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.detail.table.product")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.detail.table.team")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.detail.table.book")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.detail.table.count")}</Table.ColumnHeader>
            <Table.ColumnHeader ps="1" textAlign="end">{t("opnameSession.detail.table.difference")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.detail.table.drafts")}</Table.ColumnHeader>
            <Table.ColumnHeader>{t("opnameSession.detail.table.state")}</Table.ColumnHeader>
            {onSendBack && <Table.ColumnHeader w="1" aria-label={t("opnameSession.detail.table.actions")} />}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {rows.map((row) => {
            const by = nameOf(row.countedById);
            const sendBack = sendBackOf(row);

            return (
              <Table.Row key={row.id.toString()} {...ROW_OPENS} onClick={() => open(row)} data-testid={`opname-row-${row.id}`}>
                <Table.Cell fontWeight="bold" whiteSpace="nowrap">
                  {row.placementCode}
                </Table.Cell>
                <Table.Cell minW="11rem">{productItem(row)}</Table.Cell>
                <Table.Cell minW="7rem">
                  <BatchPlaceCell name={teamOf(row)?.name ?? `#${row.teamId}`} code={teamOf(row)?.teamCode} testId={`opname-row-team-${row.id}`} />
                </Table.Cell>
                <Table.Cell ps="1" textAlign="end" fontVariantNumeric="tabular-nums" data-testid={`opname-row-book-${row.id}`}>
                  {row.systemStockCount.toString()}
                </Table.Cell>
                <Table.Cell ps="1" textAlign="end" fontWeight="bold" fontVariantNumeric="tabular-nums">
                  {row.revealed ? row.recountedStockCount.toString() : <Span color="fg.muted">—</Span>}
                </Table.Cell>
                <Table.Cell textAlign="end">
                  {row.revealed ? (
                    <OpnameDifference value={differenceOf(row)} testId={`opname-row-difference-${row.id}`} />
                  ) : (
                    <Span color="fg.muted">—</Span>
                  )}
                </Table.Cell>
                <Table.Cell minW="7.25rem">
                  <OpnameDrafts drafts={row.drafts} testId={`opname-row-drafts-${row.id}`} />
                </Table.Cell>
                <Table.Cell>
                  <Stack gap="0.5" align="start">
                    <OpnameRowStateBadge row={row} />
                    {by && (
                      <Span fontSize="xs" color="fg.muted" whiteSpace="nowrap">
                        {t("opnameSession.table.by", { name: by })}
                      </Span>
                    )}
                  </Stack>
                </Table.Cell>
                {onSendBack && (
                  <Table.Cell textAlign="end">
                    {sendBack && (
                      <RowStepButton
                        icon={Undo2}
                        label={t("opnameSession.detail.sendBack")}
                        fullLabel={t("opnameSession.detail.sendBack")}
                        testId={`opname-row-send-back-${row.id}`}
                        onClick={sendBack}
                      />
                    )}
                  </Table.Cell>
                )}
              </Table.Row>
            );
          })}
        </Table.Body>
      </Table.Root>
      <ImagePreview target={preview} onClose={() => setPreview(null)} />
    </Box>
  );
}
