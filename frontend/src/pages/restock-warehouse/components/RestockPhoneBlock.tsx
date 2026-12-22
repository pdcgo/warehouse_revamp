import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Truck, UserRound, Users } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { tagsOfRequest } from "../../../features/restock/restockTags";
import { askedQuantity } from "../../../features/restock/summary";
import type { RestockRequest } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";
import { useHold } from "../../../lib/useHold";

// ONE RESTOCK ON A PHONE (the-phones-restock-card-is-held-to-select):
//
//   ╭────────────────────────────────────────╮
//   │ #501 [Dalam Perjalanan]    29 Okt 13:05 │
//   │ ⚇ Toko Melati                     ☺ Ani │
//   │ [JNE] JNE                    [3 produk] │
//   │       JNE0123456789 ⧉          [48 pcs] │
//   │ (Pecah Belah) (Prioritas) +2 lainnya    │
//   ╰────────────────────────────────────────╯
//
// A TAP PICKS IT for printing, and another lets it go — there is no box to tick: a picked card turns pale rose with a rose
// edge. HOLDING it opens the restock, where its acts are; the line above the list says both.
export function RestockPhoneBlock({
  request,
  teamName,
  byName,
  channel,
  badges,
  picked,
  onPick,
  onOpen,
}: {
  request: RestockRequest;
  teamName: string;
  /** Who raised it — "" when it was not recorded. */
  byName: string;
  channel?: ShipmentChannel;
  /** What the count found wrong, after the status. */
  badges: ReactNode;
  picked: boolean;
  /** A tap: picks it, or lets it go — or says why it cannot be picked. */
  onPick: () => void;
  /** A hold. */
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const hold = useHold(onOpen);

  const id = request.id.toString();
  const receipt = request.receipt.trim();
  const courierName = channel?.name ?? (request.shipmentId > 0n ? `#${request.shipmentId}` : "—");

  return (
    <Stack
      gap="2.5"
      p="4"
      borderWidth="1px"
      borderRadius="md"
      data-testid={`restock-row-${id}`}
      data-picked={picked || undefined}
      {...PRESSABLE}
      // Over PRESSABLE's grey: a phone keeps the hover of the last touch, which would hide the colour just put on.
      {...(picked
        ? { bg: "brand.subtle", borderColor: "brand.solid", _hover: { bg: "brand.subtle" }, _active: { bg: "brand.subtle", scale: "0.99" } }
        : {})}
      {...hold}
      onClick={onPick}
    >
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="bold" data-testid={`restock-open-${id}`}>
          #{id}
        </Text>
        <RestockStatusBadge status={request.status} />
        {badges}
        <Text fontSize="xs" color="fg.muted" ms="auto" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(request.createdAtUnix)}>
          {formatUnixDateTimeShort(request.createdAtUnix)}
        </Text>
      </Flex>

      <Flex align="center" justify="space-between" gap="3" fontSize="xs" data-testid={`restock-from-${id}`}>
        <Flex align="center" gap="1.5" minW="0">
          <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span truncate>{teamName}</Span>
        </Flex>
        {byName && (
          <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={`restock-created-by-${id}`}>
            <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
            <Span truncate>{byName}</Span>
            {request.createdByIsOverride && <RootTeamBadge size="xs" />}
          </Flex>
        )}
      </Flex>

      {request.arrivedAtUnix > 0n && (
        <Text fontSize="xs" color="fg.muted" data-testid={`restock-arrived-${id}`} title={formatUnixDateTimeShortHover(request.arrivedAtUnix)}>
          {t("restock.table.arrived")} {formatUnixDateTimeShort(request.arrivedAtUnix)}
        </Text>
      )}

      <Flex align="center" gap="3">
        <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
          {channel && courierLogo(channel.code) ? (
            <BrandLogo courier={channel.code} />
          ) : (
            <Icon as={Truck} boxSize="5" color="fg.muted" />
          )}
        </Flex>
        <Box flex="1" minW="0">
          <Text fontWeight="bold" truncate textDecoration={channel?.isDeleted ? "line-through" : undefined}>
            {courierName}
          </Text>
          {receipt !== "" && <CopyText value={receipt} mono maxW="full" testId={`restock-receipt-${id}`} />}
        </Box>
        <Stack gap="1" align="flex-end" flexShrink={0}>
          <Badge colorPalette="gray" data-testid={`restock-products-${id}`}>
            {t("restock.inbound.productsBadge", { count: request.items.length })}
          </Badge>
          <Badge colorPalette="gray" data-testid={`restock-units-${id}`}>
            {t("restock.inbound.unitsBadge", { units: askedQuantity(request.items).toString() })}
          </Badge>
        </Stack>
      </Flex>

      <RestockTagChips tags={tagsOfRequest(request)} line testId={`restock-tags-${id}`} />
    </Stack>
  );
}
