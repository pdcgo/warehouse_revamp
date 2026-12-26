import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Users } from "lucide-react";

import { RowMenuSheet, type RowMenuItem } from "../../../components/chrome/RowMenu";
import { PRESSABLE } from "../../../lib/motion";
import { useHold } from "../../../lib/useHold";

/**
 * A PRODUCT ON THE RACK, ON A PHONE — in the stock lists' card:
 *
 *   [img] Kopi Arabika 250g
 *         SKU-KOPI-250 ⧉
 *   👥 Gudang Pusat                Rp 222.000     whose it is — what its units here are worth
 *   Rp 18.500 / pcs                  [12 pcs]     one unit's cost — how many are on this rack
 *
 * A TAP OPENS THE PRODUCT; A HOLD OPENS ITS ACTS as a bottom sheet — the block draws no ⋯ (HoldHint says so over the
 * blocks). A product the catalogue could not name opens nothing and has no act.
 */
export function RackGoodsBlock({
  id,
  product,
  owner,
  onHand,
  unitCost,
  value,
  menu,
  onOpen,
}: {
  /** The product's id — the end of every test id here. */
  id: bigint;
  /** The product, as the table's cell draws it. */
  product: ReactNode;
  owner: string | undefined;
  onHand: bigint;
  /** Undefined where the server sent no money: the block then has neither figure. */
  unitCost: string | undefined;
  value: string | undefined;
  menu: { title: string; items: RowMenuItem[] };
  onOpen: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  const [acts, setActs] = useState(false);
  const holds = menu.items.length > 0;
  const hold = useHold(holds ? () => setActs(true) : undefined);

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        minW="0"
        borderWidth="1px"
        borderRadius="md"
        {...(onOpen || holds ? PRESSABLE : {})}
        {...hold}
        onClick={onOpen}
        data-testid={`rack-stock-row-${id}`}
      >
        {product}

        <Flex align="center" justify="space-between" gap="3">
          <Flex align="center" gap="1.5" minW="0" fontSize="xs" data-testid={`rack-stock-team-${id}`}>
            <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{owner ?? "—"}</Span>
          </Flex>
          {value !== undefined && (
            <Text fontSize="sm" fontWeight="bold" whiteSpace="nowrap" flexShrink={0} data-testid={`rack-line-value-${id}`}>
              {value}
            </Text>
          )}
        </Flex>

        <Flex align="center" justify="space-between" gap="3">
          <Text fontSize="xs" color="fg.muted" truncate data-testid={`rack-unit-cost-${id}`}>
            {unitCost}
          </Text>
          <Badge colorPalette="success" flexShrink={0} data-testid={`rack-stock-onhand-${id}`}>
            {t("racks.stockCount", { count: Number(onHand) })}
          </Badge>
        </Flex>
      </Stack>

      {/* Beside the block, never in it: a click in the sheet must not open the product. */}
      {holds && (
        <RowMenuSheet title={menu.title} items={menu.items} open={acts} onOpenChange={setActs} menuTestId={`rack-row-menu-${id}`} />
      )}
    </>
  );
}
