import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { CircleAlert, Store, UserRound, Users } from "lucide-react";
import { useTranslation } from "react-i18next";

import { BrandLogo } from "../../../components/badges/BrandLogo";
import { marketplaceLabel } from "../../../components/badges/MarketplaceBadge";
import { OrderStatusBadge } from "../../../components/badges/OrderStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { DeadlineCell, FoundBuyer, MarginPctBadge, OrderNumber, OrderRefNone } from "../../../features/orders/OrderRowCells";
import { orderFee, orderMargin, orderMarginPct, orderSpend } from "../../../features/orders/margin";
import { orderBuyerPaid, orderSale } from "../../../features/orders/orderSale";
import { tagsOfOrder } from "../../../features/orders/tags/orderTags";
import { CourierPicture } from "../../../features/picking/CourierPicture";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { TrackingLink, useTrackingHref } from "../../../features/shipment/CourierTrackingLink";
import { useShippingCatalogue } from "../../../features/shipping/catalogue";
import type { Marketplace } from "../../../gen/warehouse/marketplace/v1/marketplace_pb";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { formatRupiah } from "../../../lib/money";
import { PRESSABLE } from "../../../lib/motion";
import { useHold } from "../../../lib/useHold";
import { OrderUnits } from "./OrderUnits";

// ONE ORDER ON THE SELLING TEAM'S PHONE — the warehouse's order card (OrderPhoneBlock) with the seller's facts:
//
//   ╭──────────────────────────────────────────╮
//   │ #110 [Diproses]           [⏱ Telat 10 jam] │   which, where it has got to, and when it must be out
//   │ SP-2410-1002 ⧉                 Rp 303.500 │   the marketplace's name for it, and what it sold for
//   │ [S] Kenanga Official   Margin kotor Rp 112.060 (36,9%) │
//   │ ☺ Ani Rahayu               Total beli Rp 191.440 │
//   │ [JNE] JNE                            3 pcs │   how it travels, and what is in it
//   │       AJ0954283990 ⧉ ↗                     │
//   │ [Tanpa settlement]                         │
//   │ (VIP)                                      │
//   │ Dibuat 27 Des 14:55     MP 27 Des 13:35    │
//   ╰──────────────────────────────────────────╯
//
// A TAP OPENS THE ORDER, A HOLD OPENS ITS ACTS as a bottom sheet (a-phone-card-with-acts-is-held-for-them) — the card draws
// no button and no ⋯. An order past its deadline has a red edge, as on the warehouse's list.
export function SellerOrderPhoneBlock({
  order,
  teamId,
  shop,
  team,
  typist,
  deadline,
  overdue,
  platformDate,
  stageDate,
  term,
  onOpen,
  onHold,
}: {
  order: Order;
  /** The team its products are read as. */
  teamId: bigint | undefined;
  /** Its storefront, once named. */
  shop?: { name: string; marketplace: Marketplace };
  /** The selling team's name — the root team's list alone, which holds every team's orders. */
  team?: string;
  /** Who typed it in; "" when that was never recorded. */
  typist: string;
  /** The marketplace's ship-by time while the parcel is still here. */
  deadline?: bigint;
  overdue: boolean;
  /** When the buyer ordered on the storefront. */
  platformDate?: bigint;
  /** The date of the status being filtered by, with its name — *Dikirim* 28 Des 10:00. */
  stageDate?: { label: string; unix: bigint };
  /** The list's search term — what it matched is marked yellow. */
  term?: string;
  onOpen: () => void;
  /** Opens its acts — nothing when it offers none. */
  onHold?: () => void;
}) {
  const { t } = useTranslation();
  const { couriers } = useShippingCatalogue();
  const courier = couriers.find((c) => c.id === order.shipmentChannelId);
  const hold = useHold(onHold);
  const id = order.id.toString();
  const ref = order.orderExternalRefId.trim();
  const receipt = order.receiptCode.trim();
  const trackingHref = useTrackingHref(order.shipmentChannelId, receipt);
  const tags = tagsOfOrder(order);

  const sale = orderSale(order);
  const buyerPaid = orderBuyerPaid(order);
  const fee = orderFee(order);
  const spend = orderSpend(order.goodsCost, fee ?? 0, order.goodsCost > 0 && fee !== null);
  const margin = orderMargin(sale, spend);

  return (
    <Stack
      gap="2.5"
      p="4"
      minW="0"
      borderWidth="1px"
      borderRadius="md"
      data-testid={`order-row-${id}`}
      data-overdue={overdue ? "true" : undefined}
      {...PRESSABLE}
      borderColor={overdue ? "error.solid" : undefined}
      {...hold}
      onClick={onOpen}
    >
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="bold" data-testid={`open-order-${id}`}>
          <OrderNumber id={order.id} term={term} />
        </Text>
        <OrderStatusBadge status={order.status} />
        {deadline !== undefined && (
          <Box ms="auto">
            <DeadlineCell unix={deadline} />
          </Box>
        )}
      </Flex>

      <Flex align="center" gap="3">
        <Box minW="0">{ref === "" ? <OrderRefNone /> : <CopyText value={ref} maxW="full" highlight={term} testId="order-ref" />}</Box>
        <Text fontWeight="bold" ms="auto" whiteSpace="nowrap" data-testid="order-total-mp">
          {sale > 0 ? formatRupiah(sale) : "—"}
        </Text>
      </Flex>

      <Stack gap="1.5" fontSize="xs">
        {team !== undefined && (
          <Flex align="center" gap="1.5" minW="0" data-testid={`order-team-${id}`}>
            <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{team || "—"}</Span>
          </Flex>
        )}

        <Flex align="center" justify="space-between" gap="3">
          <Flex align="center" gap="1.5" minW="0" data-testid={`order-shop-${id}`}>
            {shop ? (
              <Box as="span" display="inline-flex" flexShrink={0} title={marketplaceLabel(shop.marketplace)}>
                <BrandLogo marketplace={shop.marketplace} />
              </Box>
            ) : (
              <Icon as={Store} boxSize="3.5" color="fg.muted" flexShrink={0} />
            )}
            <Span truncate>{shop?.name ?? "—"}</Span>
          </Flex>
          {margin !== null && (
            <Flex align="center" gap="1.5" flexShrink={0}>
              <Span color="fg.muted" whiteSpace="nowrap" data-testid="order-margin">
                {t("orders.margin")} {formatRupiah(margin)}
              </Span>
              <MarginPctBadge margin={margin} pct={orderMarginPct(sale, spend)} />
            </Flex>
          )}
        </Flex>

        <Flex align="center" justify="space-between" gap="3" color="fg.muted">
          <Flex align="center" gap="1.5" minW="0" data-testid={`order-created-by-${id}`}>
            <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
            <Span truncate>{typist || "—"}</Span>
            {order.isOverride && typist !== "" && <RootTeamBadge size="xs" />}
          </Flex>
          <Span whiteSpace="nowrap" flexShrink={0} data-testid="order-spend">
            {t("orders.cost")} {spend === null ? "—" : formatRupiah(spend)}
          </Span>
        </Flex>

        {buyerPaid !== undefined && (
          <Text color="fg.muted" textAlign="end" data-testid="order-buyer-paid">
            {t("orders.buyerPaid")} {formatRupiah(buyerPaid)}
          </Text>
        )}
      </Stack>

      <Flex align="center" gap="3">
        <CourierPicture courier={courier} />
        <Box flex="1" minW="0">
          <Text fontWeight="bold" truncate textDecoration={courier?.isDeleted ? "line-through" : undefined}>
            {courier?.name ?? (order.shipmentChannelId > 0n ? `#${order.shipmentChannelId}` : "—")}
          </Text>
          {receipt !== "" && (
            <Flex align="center" gap="1.5" minW="0">
              <CopyText value={receipt} mono maxW="full" highlight={term} testId="order-receipt" />
              {trackingHref && <TrackingLink href={trackingHref} testId="order-receipt-track" />}
            </Flex>
          )}
        </Box>
        <OrderUnits order={order} teamId={teamId} />
      </Flex>

      <FoundBuyer order={order} term={term} testId={`order-found-buyer-${id}`} />

      {order.settlementOpenedAtUnix <= 0n && (
        <Flex>
          <SettlementMissingBadge orderId={order.id} />
        </Flex>
      )}

      {tags.length > 0 && <RestockTagChips tags={tags} line testId={`order-tags-${id}`} />}

      <Flex align="center" justify="space-between" gap="3" rowGap="1" wrap="wrap" fontSize="xs" color="fg.muted">
        <Span title={formatUnixDateTimeShortHover(order.createdAtUnix)} data-testid="order-placed-at">
          {t("restock.table.created")} {formatUnixDateTimeShort(order.createdAtUnix)}
        </Span>
        {platformDate !== undefined && platformDate > 0n && (
          <Span title={formatUnixDateTimeShortHover(platformDate)} data-testid="order-placed-mp">
            {t("warehouseOrders.col.mpShort")} {formatUnixDateTimeShort(platformDate)}
          </Span>
        )}
        {stageDate && (
          <Span title={formatUnixDateTimeShortHover(stageDate.unix)} data-testid="order-placed-stage">
            {stageDate.label} {formatUnixDateTimeShort(stageDate.unix)}
          </Span>
        )}
      </Flex>
    </Stack>
  );
}

/** The order's settlement account never opened — it is opened by hand on the order's page (a-missing-account-is-fixed-by-hand). */
export function SettlementMissingBadge({ orderId }: { orderId: bigint }) {
  const { t } = useTranslation();

  return (
    <Badge colorPalette="warning" size="sm" data-testid={`order-settlement-missing-${orderId}`}>
      <Icon as={CircleAlert} boxSize="3" />
      {t("orders.settlementMissing.badge")}
    </Badge>
  );
}
