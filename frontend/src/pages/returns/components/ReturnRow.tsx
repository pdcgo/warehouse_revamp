import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Button, Flex, Icon, Popover, Portal, Spacer, Stack, Text } from "@chakra-ui/react";
import { CircleAlert, PackageCheck, Truck } from "lucide-react";

import { CopyText } from "../../../components/chrome/CopyText";
import { MarketplaceBadge } from "../../../components/badges/MarketplaceBadge";
import { OrderStatusBadge } from "../../../components/badges/OrderStatusBadge";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import type { ShopNames } from "../../../features/shops/queries";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover, formatUnixRelative } from "../../../lib/datetime";

// THE PARTS OF ONE RETURN on Inventaris › Retur (the-retur-list-prototype-is-accepted) — the state cell, the row's Terima
// and the phone's block. Used by `pages/returns` alone.

/** The row's state in the tab's words — a row reads what the tab above it says; the colour stays the status's. */
export function returnStateKey(status: OrderStatus): string {
  return status === OrderStatus.RETURN_COMPLETED ? "returnList.tab.accepted" : "returnList.tab.waiting";
}

/** A return this warehouse cannot accept: the seller's return warehouse (`undefined` — none set), and whose it is. */
export interface ReturnElsewhere {
  warehouse?: string;
  seller: string;
}

/**
 * WHERE A RETURN GOES WHEN IT IS NOT HERE — a warning BADGE (another-warehouses-return-is-a-badge): a truck and the
 * warehouse's NAME alone, no *Kembali ke* (owner: *"Kembali kenya tidak perlu, kasih aja icon dikirim ke gudang ini, lalu
 * detailnnya pakai modal atau popover untuk kasih tahu"*, another-warehouses-return-explains-in-a-popover); with none set,
 * an alert and *Belum ada gudang retur*. A click opens a popover saying why — a sentence, so not a dialog. The row opens
 * its record on a click: the badge and the portalled popover stop theirs.
 */
function GoesToBadge({ orderId, elsewhere }: { orderId: bigint; elsewhere: ReturnElsewhere }) {
  const { t } = useTranslation();
  const none = elsewhere.warehouse === undefined;
  const label = none ? t("returnList.noReturnWarehouse") : elsewhere.warehouse!;
  const title = none ? t("returnList.noReturnWarehouse") : t("returnList.goesTo", { warehouse: elsewhere.warehouse });
  const body = none
    ? t("returnList.noReturnWarehouseWhy", { seller: elsewhere.seller })
    : t("returnList.goesToWhy", { warehouse: elsewhere.warehouse, seller: elsewhere.seller });
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation();

  return (
    <Popover.Root positioning={{ placement: "bottom-start" }}>
      <Popover.Trigger asChild>
        <Badge
          as="button"
          colorPalette="warning"
          maxW="full"
          cursor="pointer"
          aria-label={title}
          data-testid={`return-list-goes-to-${orderId}`}
          onClick={stop}
          onKeyDown={stop}
        >
          <Icon as={none ? CircleAlert : Truck} boxSize="3" />
          <Text as="span" truncate>
            {label}
          </Text>
        </Badge>
      </Popover.Trigger>
      <Portal>
        {/* Portalled, yet inside the row for React — a click in it never reaches the row's own click. */}
        <Popover.Positioner onClick={stop}>
          <Popover.Content w="20rem" maxW="calc(100vw - 2rem)" data-testid={`return-list-goes-to-${orderId}-why`}>
            <Popover.Arrow>
              <Popover.ArrowTip />
            </Popover.Arrow>
            <Popover.Body>
              <Stack gap="1.5">
                <Flex align="center" gap="2">
                  <Icon as={none ? CircleAlert : Truck} boxSize="4" color="warning.fg" />
                  <Text fontWeight="bold">{title}</Text>
                </Flex>
                <Text fontSize="sm" color="fg.muted">
                  {body}
                </Text>
              </Stack>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}

/** The state badge in the tab's words, and — when the return is not this warehouse's to accept — where it goes. */
export function ReturnStateCell({ order, goesTo }: { order: Order; goesTo?: ReturnElsewhere }) {
  const { t } = useTranslation();

  return (
    <Stack gap="1" minW="0" align="start" data-testid={`return-list-state-${order.id}`}>
      <OrderStatusBadge status={order.status} label={t(returnStateKey(order.status))} />
      {goesTo && <GoesToBadge orderId={order.id} elsewhere={goesTo} />}
    </Stack>
  );
}

/** TERIMA — opens the accept page for a return this warehouse may accept. */
export function ReturnAcceptButton({ order, onAccept }: { order: Order; onAccept: () => void }) {
  const { t } = useTranslation();

  return (
    <Button
      size="xs"
      variant="outline"
      colorPalette="brand"
      aria-label={t("returnList.acceptLabel", { id: order.id.toString() })}
      data-testid={`return-list-accept-${order.id}`}
      onClick={(e) => {
        e.stopPropagation();
        onAccept();
      }}
    >
      <Icon as={PackageCheck} boxSize="4" />
      {t("returnList.accept")}
    </Button>
  );
}

/**
 * ONE RETURN ON A PHONE — a block, not eight clamped columns (a-phone-reads-each-line-as-a-block). The state and the
 * Accept lead; the storefront, the parcel's label and whose it is follow, then when it was asked and accepted.
 */
export function ReturnBlock({
  order,
  team,
  shops,
  goesTo,
  accept,
  onOpen,
}: {
  order: Order;
  team: string;
  shops: ShopNames;
  goesTo?: ReturnElsewhere;
  accept?: ReactNode;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const shop = shops.get(order.shopId.toString());
  const when = (unix: bigint) => `${formatUnixDateTimeShort(unix)} (${formatUnixRelative(unix)})`;

  return (
    <Box
      borderWidth="1px"
      borderColor="border"
      bg="bg"
      borderRadius="l2"
      p="3"
      cursor="pointer"
      onClick={onOpen}
      data-testid={`return-list-block-${order.id}`}
    >
      <Stack gap="1.5">
        <Flex align="center" gap="2" wrap="wrap">
          <OrderStatusBadge status={order.status} label={t(returnStateKey(order.status))} />
          {/* Beside the state, as the row's cell has it under — the first thing read on the block. */}
          {goesTo && <GoesToBadge orderId={order.id} elsewhere={goesTo} />}
          <Text fontSize="xs" color="fg.muted" data-testid={`return-list-qty-${order.id}`}>
            {t("orders.qty")} {Number(order.itemQuantity)}
          </Text>
          <Spacer />
          {accept && <Box onClick={(e) => e.stopPropagation()}>{accept}</Box>}
        </Flex>
        <Flex align="center" gap="1.5" minW="0" wrap="wrap">
          {shop && <MarketplaceBadge marketplace={shop.marketplace} size="sm" />}
          <Text fontSize="sm" lineClamp={1}>
            {shop?.name ?? "—"}
          </Text>
          {order.orderExternalRefId && (
            <Box onClick={(e) => e.stopPropagation()}>
              <CopyText value={order.orderExternalRefId} fontSize="xs" />
            </Box>
          )}
        </Flex>
        <Flex align="center" gap="1.5" wrap="wrap">
          {order.shipmentChannelId > 0n && <OrderCourierBadge channelId={order.shipmentChannelId} />}
          {order.receiptCode && (
            <Box onClick={(e) => e.stopPropagation()}>
              <CopyText value={order.receiptCode} mono fontSize="xs" />
            </Box>
          )}
        </Flex>
        <Text fontSize="xs" color="fg.muted" lineClamp={1} data-testid={`return-list-order-${order.id}`}>
          #{order.id.toString()} · {team} · {order.customerName || "—"}
        </Text>
        <Text fontSize="xs" color="fg.muted" data-testid={`return-list-asked-${order.id}`} title={formatUnixDateTimeShortHover(order.dateEnteredAtUnix)}>
          {t("returnList.block.asked", { when: order.dateEnteredAtUnix > 0n ? when(order.dateEnteredAtUnix) : "—" })}
        </Text>
        {order.status === OrderStatus.RETURN_COMPLETED && (
          <Text fontSize="xs" color="fg.muted" data-testid={`return-list-accepted-${order.id}`} title={formatUnixDateTimeShortHover(order.statusAtUnix)}>
            {t("returnList.block.accepted", { when: when(order.statusAtUnix) })}
          </Text>
        )}
      </Stack>
    </Box>
  );
}
