import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { Lock } from "lucide-react";

import { ProductListItem } from "../../../components/products/ProductListItem";
import type { RackStockLine } from "../../../gen/warehouse/inventory/v1/rack_pb";
import type { Product } from "../../../gen/warehouse/product/v1/product_pb";

/**
 * ONE PRODUCT OF THE RACK IN A DIALOG THAT TAKES UNITS OFF IT — the product and whose it is, how many are here, and the
 * dialog's own controls: at the product's right (`beside`), or under it.
 *
 * A PRODUCT BEING COUNTED IS LOCKED, NOT HIDDEN: it is still on the rack, and saying why it cannot leave is the difference
 * between a rule and a bug (a-move-is-all-or-nothing). Its controls are not drawn.
 */
export function ShelfLine({
  line,
  product,
  name,
  teamName,
  beside,
  children,
  testId,
}: {
  line: RackStockLine;
  product: Product | undefined;
  name: string;
  teamName: string | undefined;
  /** At the right of the product, after its count — a dialog with one control. */
  beside?: ReactNode;
  /** Under the product. */
  children?: ReactNode;
  /** `move` or `sample` — the start of every test id here. */
  testId: string;
}) {
  const { t } = useTranslation();
  const id = line.productId.toString();

  return (
    <Box borderWidth="1px" borderRadius="md" p="3" data-testid={`${testId}-line-${id}`}>
      <Stack gap="3">
        <Flex align="center" gap="3" wrap="wrap">
          <Box flex="1 1 14rem" minW="0">
            <ProductListItem product={product ?? { id: line.productId, name }} teamName={teamName} />
          </Box>
          <Flex align="center" justify="space-between" gap="3" flex={beside && !line.counting ? { base: "1 1 100%", md: "0 0 auto" } : undefined}>
            <Text fontSize="sm" color="fg.muted" whiteSpace="nowrap" data-testid={`${testId}-stock-${id}`}>
              {t("racks.move.onRack", { count: Number(line.onHand) })}
            </Text>
            {!line.counting && beside}
          </Flex>
        </Flex>

        {line.counting ? (
          <Flex align="center" gap="2" wrap="wrap" data-testid={`${testId}-counting-${id}`}>
            <Badge colorPalette="warning" variant="subtle">
              <Icon as={Lock} boxSize="3" />
              {t("racks.move.counting")}
            </Badge>
            <Text fontSize="xs" color="fg.muted">
              {t("racks.move.countingHelp")}
            </Text>
          </Flex>
        ) : (
          children
        )}
      </Stack>
    </Box>
  );
}
