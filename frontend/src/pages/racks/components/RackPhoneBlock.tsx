import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Flex, Stack, Text } from "@chakra-ui/react";

import { RowMenuSheet, type RowMenuItem } from "../../../components/chrome/RowMenu";
import { SearchMark } from "../../../components/chrome/SearchMark";
import type { RackTotals } from "../../../features/racks/adapt";
import type { Rack } from "../../../gen/warehouse/inventory/v1/rack_pb";
import { PRESSABLE } from "../../../lib/motion";
import { useHold } from "../../../lib/useHold";

/**
 * A RACK ON A PHONE (a-phone-reads-each-line-as-a-block):
 *
 *   A-01-1                          [3 produk] [25 pcs]
 *   Aisle A bawah
 *   Dekat pintu bongkar
 *
 * An empty rack has [Kosong] in place of its two counts.
 *
 * A TAP OPENS THE RACK; A HOLD OPENS ITS ACTS as a bottom sheet — the block draws no ⋯, and the list says so over the
 * blocks. Whoever may not set racks up has no act, and so no hold.
 */
export function RackPhoneBlock({
  rack,
  totals,
  term,
  menuTitle,
  items,
  onOpen,
}: {
  rack: Rack;
  totals: RackTotals | undefined;
  /** The list's search term — the piece it matched is marked. */
  term?: string;
  /** The sheet's title, naming the rack. */
  menuTitle: string;
  /** Its acts, as the desktop row's menu has them. Empty: the hold does nothing. */
  items: RowMenuItem[];
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const [acts, setActs] = useState(false);
  const holds = items.length > 0;
  const hold = useHold(holds ? () => setActs(true) : undefined);
  const stock = totals?.stockCount ?? 0n;

  return (
    <>
      <Stack
        data-testid={`rack-row-${rack.code}`}
        borderWidth="1px"
        borderRadius="md"
        p="4"
        gap="1"
        minW="0"
        {...PRESSABLE}
        {...hold}
        onClick={onOpen}
      >
        <Flex align="center" gap="2" minW="0">
          <Text fontWeight="bold" truncate flex="1" minW="0">
            <SearchMark text={rack.code} term={term} />
          </Text>
          {stock === 0n ? (
            <Badge colorPalette="gray" flexShrink={0} data-testid={`rack-empty-${rack.code}`}>
              {t("racks.emptyBadge")}
            </Badge>
          ) : (
            <>
              <Badge flexShrink={0} data-testid={`rack-products-${rack.code}`}>
                {t("racks.productCount", { count: totals?.productCount ?? 0 })}
              </Badge>
              <Badge flexShrink={0} data-testid={`rack-stock-${rack.code}`}>
                {t("racks.stockCount", { count: Number(stock) })}
              </Badge>
            </>
          )}
        </Flex>
        {rack.name && (
          <Text fontSize="sm" lineClamp={1}>
            <SearchMark text={rack.name} term={term} />
          </Text>
        )}
        {rack.description && (
          <Text fontSize="xs" color="fg.muted" lineClamp={2}>
            {rack.description}
          </Text>
        )}
      </Stack>

      {/* Beside the block, never in it: a click in the sheet must not open the rack. */}
      {holds && (
        <RowMenuSheet title={menuTitle} items={items} open={acts} onOpenChange={setActs} menuTestId={`rack-row-menu-${rack.code}`} />
      )}
    </>
  );
}
