import { useTranslation } from "react-i18next";
import { Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { TriangleAlert } from "lucide-react";

import { OrderRefNone } from "../../../features/orders/OrderRowCells";
import { PRESSABLE } from "../../../lib/motion";
import { formatRupiah, formatSignedRupiah } from "../../../lib/money";
import { netReceived, type OrderSettlement } from "../model";

// ONE ORDER OF THE SETTLEMENT LIST, ON A PHONE (the-settlement-list-is-blocks-on-a-phone, the-settlement-list-prototype-is-accepted) —
// the page draws it below `md` instead of its table row (a-phone-reads-each-line-as-a-block). The desktop row's five
// columns as three lines, the figure the list sorts by on the right of the first, where the table had it past the edge:
//
//   LZ-4471955                              −Rp 85.000     the order ref, and Penyesuaian — signed, coloured, the cell's
//                                                          own formatting
//   Melati Official                                        the shop, muted
//   Harga jual Rp 85.000 · Diterima Rp 0                   the row's own figures; an order with no recorded selling price
//                                                          says so here instead, and carries no Penyesuaian
//
// The WHOLE block opens the order (owner: *"when order can click to order detail"*) — `/outbound/orders/<id>`, whose Settlement
// section is the order's ledger, as the desktop row does — so it lights up under a pointer and gives under a thumb
// (a-table-row-lights-up, PRESSABLE). It keeps the row's `settlement-row-<id>` test id (an e2e spec clicks it). Divided
// by rules like the ledger's own blocks (OrderLedgerPanel's LedgerBlock), not boxed.
export function SettlementListBlock({
  order,
  onOpen,
}: {
  order: OrderSettlement;
  onOpen?: (orderId: bigint) => void;
}) {
  const { t } = useTranslation();
  const id = order.orderId.toString();
  const unknown = order.initialTotal === 0;
  const adjustment = order.lastBalance;

  return (
    <Stack
      gap="1"
      py="3"
      minW="0"
      borderBottomWidth="1px"
      borderColor="border"
      {...(onOpen ? PRESSABLE : {})}
      onClick={() => onOpen?.(order.orderId)}
      data-testid={`settlement-row-${id}`}
    >
      <Flex justify="space-between" align="baseline" gap="3" minW="0">
        {/* The order's current marketplace ref (the-settlement-list-reads-each-orders-ref-and-shop) — its id until the
            list's one ref read answers, and the order list's own em-dash for an order with none. */}
        <Box fontSize="sm" minW="0" wordBreak="break-all" data-testid={`settlement-block-ref-${id}`}>
          {order.orderRef === "" ? <OrderRefNone /> : order.orderRef}
        </Box>
        {/* No selling price, no Penyesuaian — its figure would be measured against nothing (the desktop row spans its
            money columns for the same reason). */}
        {!unknown && (
          <Text
            fontSize="sm"
            fontWeight="medium"
            whiteSpace="nowrap"
            flexShrink={0}
            color={adjustment < 0 ? "fg.error" : adjustment > 0 ? "fg.success" : undefined}
            data-testid={`settlement-block-adjustment-${id}`}
          >
            {formatSignedRupiah(adjustment)}
          </Text>
        )}
      </Flex>

      <Text fontSize="sm" color="fg.muted" minW="0" wordBreak="break-word" data-testid={`settlement-block-shop-${id}`}>
        {order.shopName}
      </Text>

      {unknown ? (
        <Flex align="center" gap="2" minW="0" data-testid="row-no-estimate">
          <Icon as={TriangleAlert} boxSize="4" color="warning.fg" flexShrink={0} />
          <Text fontSize="sm" color="fg.muted" minW="0" wordBreak="break-word">
            {t("orderSettlement.rowNoEstimate")}
          </Text>
        </Flex>
      ) : (
        <Text fontSize="sm" minW="0" wordBreak="break-word" data-testid={`settlement-block-figures-${id}`}>
          {t("orderSettlement.col.estimate")}{" "}
          <Span fontWeight="bold" whiteSpace="nowrap">
            {formatRupiah(order.initialTotal)}
          </Span>
          {" · "}
          {t("orderSettlement.col.received")}{" "}
          <Span fontWeight="bold" whiteSpace="nowrap">
            {formatRupiah(netReceived(order))}
          </Span>
        </Text>
      )}
    </Stack>
  );
}
