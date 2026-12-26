import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Flex, Span, Stack, Text } from "@chakra-ui/react";

import { OpnameDifference } from "../../../features/opname/OpnameBadges";
import { OpnameFigureStrip } from "../../../features/opname/OpnameFigureStrip";
import type { OpnameFinalizeProduct } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { formatRupiahNumber } from "../../../lib/money";
import { PRESSABLE } from "../../../lib/motion";
import { SettlementBatch, SettlementKind, type SettlementLine } from "./settlementLines";

/**
 * ONE PRODUCT BEING FINALIZED, ON A PHONE — its figures, then each thing it posts on two lines of its own:
 *
 *   [img] Minyak Goreng Sawit 2L
 *         SL-03-ANG-001 ⧉ [Toko Anggrek]
 *   ┌ Sistem 10 ┬ Hitungan 7 ┬ Selisih −3 ┐
 *   [Hilang]                      Rp 60.000
 *   Batch #31                 2 × Rp 30.000
 */
export function SettlementBlock({
  settlement: p,
  product,
  team,
  lines,
  onOpen,
}: {
  settlement: OpnameFinalizeProduct;
  /** The product, as the table's cell draws it. */
  product: ReactNode;
  team: string;
  lines: SettlementLine[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();

  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      {...PRESSABLE}
      onClick={onOpen}
      data-testid={`opname-finalize-product-${p.productId}`}
    >
      {product}
      <Text fontSize="xs" color="fg.muted" truncate>
        {team}
      </Text>

      <OpnameFigureStrip
        figures={[
          { label: t("opnameSession.detail.table.book"), value: p.bookCount.toString() },
          { label: t("opnameSession.detail.table.count"), value: p.sellableCount.toString() },
          {
            label: t("opnameSession.detail.table.difference"),
            value: <OpnameDifference value={p.sellableCount - p.bookCount} testId={`opname-finalize-difference-${p.productId}`} />,
          },
        ]}
      />

      {lines.map((line) => (
        <Flex key={line.key} gap="3" align="flex-start" justify="space-between" data-testid={`opname-finalize-line-${p.productId}`}>
          <Stack gap="1" align="start" minW="0">
            <SettlementKind line={line} />
            <SettlementBatch line={line} />
          </Stack>
          <Stack gap="0" align="end" flexShrink={0} fontVariantNumeric="tabular-nums">
            {line.amount === undefined || line.price === undefined ? (
              <Span>{t("opnameSession.finalize.summary.movedValue", { count: Number(line.units) })}</Span>
            ) : (
              <>
                <Span fontWeight="bold">{formatRupiahNumber(line.amount)}</Span>
                <Span fontSize="xs" color="fg.muted">
                  {line.units.toString()} × {formatRupiahNumber(line.price)}
                </Span>
              </>
            )}
          </Stack>
        </Flex>
      ))}
    </Stack>
  );
}
