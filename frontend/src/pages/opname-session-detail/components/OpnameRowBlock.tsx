import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, Flex, Icon, Span, Stack } from "@chakra-ui/react";
import { Grid3x3, Undo2, UserRound } from "lucide-react";

import { differenceOf } from "../../../features/opname/adapt";
import { OpnameDifference, OpnameDrafts, OpnameRowStateBadge } from "../../../features/opname/OpnameBadges";
import { OpnameFigureStrip } from "../../../features/opname/OpnameFigureStrip";
import type { OpnameRow } from "../../../gen/warehouse/inventory/v1/opname_pb";
import { PRESSABLE } from "../../../lib/motion";

/**
 * ONE ROW OF THE COUNT, ON A PHONE — a product on a rack:
 *
 *   [img] Beras Pandan Wangi 5kg
 *         SKU-BERAS-5K ⧉
 *   ▦ A-01-1 · Toko Melati          [Sudah dihitung]
 *   ┌ Sistem 5 ┬ Hitungan 3 ┬ Selisih −2 ┐
 *   [Rusak] 1  “Karung sobek, dibuang”
 *   👤 Budi Santoso                   [↺ Hitung Ulang]
 *
 * A TAP OPENS THE PRODUCT; its button, on a row that can be sent back, never does.
 */
export function OpnameRowBlock({
  row,
  product,
  team,
  by,
  onSendBack,
  onOpen,
}: {
  row: OpnameRow;
  /** The product, as the table's cell draws it. */
  product: ReactNode;
  team: string;
  /** Who counted it — empty until somebody has. */
  by: string;
  onSendBack?: () => void;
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
      data-testid={`opname-row-${row.id}`}
    >
      {product}

      <Flex align="center" justify="space-between" gap="3">
        <Flex align="center" gap="1.5" minW="0" fontSize="xs">
          <Icon as={Grid3x3} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span fontWeight="bold" whiteSpace="nowrap">
            {row.placementCode}
          </Span>
          <Span color="fg.muted" truncate>
            · {team}
          </Span>
        </Flex>
        <OpnameRowStateBadge row={row} />
      </Flex>

      <OpnameFigureStrip
        figures={[
          {
            label: t("opnameSession.detail.table.book"),
            value: row.systemStockCount.toString(),
            testId: `opname-row-book-${row.id}`,
          },
          { label: t("opnameSession.detail.table.count"), value: row.revealed ? row.recountedStockCount.toString() : "—" },
          {
            label: t("opnameSession.detail.table.difference"),
            value: row.revealed ? <OpnameDifference value={differenceOf(row)} testId={`opname-row-difference-${row.id}`} /> : "—",
          },
        ]}
      />

      <OpnameDrafts drafts={row.drafts} testId={`opname-row-drafts-${row.id}`} />

      {(by || onSendBack) && (
        <Flex align="center" justify="space-between" gap="3">
          <Flex align="center" gap="1.5" minW="0" fontSize="xs">
            <Icon as={UserRound} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{by}</Span>
          </Flex>
          {onSendBack && (
            <Button
              variant="outline"
              flexShrink={0}
              onClick={(e) => {
                e.stopPropagation();
                onSendBack();
              }}
              data-testid={`opname-row-send-back-${row.id}`}
            >
              <Icon as={Undo2} boxSize="4" />
              {t("opnameSession.detail.sendBack")}
            </Button>
          )}
        </Flex>
      )}
    </Stack>
  );
}
