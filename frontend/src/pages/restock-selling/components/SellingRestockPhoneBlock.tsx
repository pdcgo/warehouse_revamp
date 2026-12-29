import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { Truck, UserRound, Warehouse } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { RestockStatusBadge } from "../../../components/badges/RestockStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { FoundProduct } from "../../../components/products/FoundProduct";
import { SellingRestockRowSheet } from "../../../features/restock/SellingRestockActions";
import { CreatedBatchParcel, isCreatedBatch } from "../../../features/restock/createBatch";
import { RestockTagChips } from "../../../features/restock/RestockTagChips";
import { tagsOfRequest } from "../../../features/restock/restockTags";
import { askedQuantity, committedValue } from "../../../features/restock/summary";
import { ResolutionMark } from "../../../features/restockResolution/ListMarks";
import type { RestockRequest } from "../../../gen/warehouse/inventory/v1/restock_request_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";
import { PRESSABLE } from "../../../lib/motion";
import { isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";

/**
 * A SELLING RESTOCK ON A PHONE — the warehouse's restock card (RestockPhoneBlock) with the selling team's facts (owner,
 * 2026-12-21, a-phone-selling-restock-card-mirrors-the-warehouses):
 *
 *   #1001 [Dalam Perjalanan] [kurang 2]            29 Okt 14:43    the number and where it has got to; the date
 *   INV/2026/10/1001 ⧉                             Rp 2.080.000    the order id, copyable, no label; what it cost
 *   🏭 Gudang Pusat                                  👤 Ani Rahayu   to where, and who raised it
 *   [logo] JNE Reguler                              [1 supplier]
 *          JNE0123456789 ⧉                          [3 produk]     how it travels, its resi; the counts as badges
 *                                                    [64 pcs]
 *   [Promo] [Barang kurang]                                         its tags, last
 *
 * A TAP OPENS THE RESTOCK; A HOLD OPENS ITS ACTS as a bottom sheet — the card draws no ⋯, and the list says so over the
 * cards. A restock with no order id has the value alone on its second line.
 */
export function SellingRestockPhoneBlock({
  request,
  teamId,
  warehouseName,
  byName,
  channel,
  badges,
  term,
  onOpen,
  onTags,
}: {
  request: RestockRequest;
  /** The selling team — the acts' scope. Undefined: no acts, the hold does nothing. */
  teamId: bigint | undefined;
  warehouseName: string;
  byName: string;
  channel?: ShipmentChannel;
  /** The problem badges beside the status — *kurang N*, *rusak N*. */
  badges?: ReactNode;
  /** The list's search term — the piece it matched is marked; a card found by a product names that product too. */
  term?: string;
  onOpen: () => void;
  /** *Ubah Tag* in the acts — given only when the reader may tag. */
  onTags?: () => void;
}) {
  const { t } = useTranslation();
  const [acts, setActs] = useState(false);
  const hold = useHold(teamId === undefined ? undefined : () => setActs(true));

  const id = request.id.toString();
  const invoice = request.invoiceRefId.trim();
  const receipt = request.receipt.trim();
  const courierName = channel?.name ?? (request.shipmentId > 0n ? `#${request.shipmentId}` : "—");
  const suppliers = new Set(request.items.filter((item) => item.supplierId > 0n).map((item) => item.supplierId.toString())).size;

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        borderWidth="1px"
        borderRadius="md"
        data-testid={`restock-row-${id}`}
        {...PRESSABLE}
        {...hold}
        onClick={onOpen}
      >
        {/* THE NUMBER AND THE STATUS LEAD (owner, 2026-12-21), as on the warehouse's card — the date at the right. */}
        <Flex align="center" gap="2" wrap="wrap">
          <Text fontWeight="bold" data-testid={`restock-open-${id}`}>
            <SearchMark text={`#${id}`} term={isRecordNumber(request.id, term) ? `#${id}` : undefined} />
          </Text>
          <RestockStatusBadge status={request.status} />
          {badges}
          <ResolutionMark request={request} />
          <Text
            fontSize="xs"
            color="fg.muted"
            ms="auto"
            flexShrink={0}
            whiteSpace="nowrap"
            title={formatUnixDateTimeShortHover(request.createdAtUnix)}
            data-testid={`restock-created-${id}`}
          >
            {formatUnixDateTimeShort(request.createdAtUnix)}
          </Text>
        </Flex>

        {/* The order id under them, copyable and without its label; what it cost at the right. */}
        <Flex align="center" gap="3">
          {invoice !== "" && (
            <Box minW="0">
              <CopyText value={invoice} maxW="full" highlight={term} testId={`restock-invoice-${id}`} />
            </Box>
          )}
          <Text fontWeight="bold" ms="auto" whiteSpace="nowrap" data-testid={`restock-value-${id}`}>
            {formatRupiahNumber(committedValue(request))}
          </Text>
        </Flex>

        <Flex align="center" justify="space-between" gap="3" fontSize="xs">
          <Flex align="center" gap="1.5" minW="0" data-testid={`restock-warehouse-${id}`}>
            <Icon as={Warehouse} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{warehouseName}</Span>
          </Flex>
          {byName && (
            <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={`restock-created-by-${id}`}>
              <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
              <Span truncate>{byName}</Span>
              {request.createdByIsOverride && <RootTeamBadge size="xs" />}
            </Flex>
          )}
        </Flex>

        <Flex align="center" gap="3">
          {isCreatedBatch(request) ? (
            // NO PARCEL (the-selling-owner-creates-a-batch, point 5 part 3): a created batch, by its kind — the badge over
            // *tanpa pengiriman*, where the courier's tile and its resi would be; the counts stay.
            <Box flex="1" minW="0" data-testid={`restock-shipment-${id}`}>
              <CreatedBatchParcel testId={`restock-created-batch-${id}`} />
            </Box>
          ) : (
            <>
              <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
                {channel && courierLogo(channel.code) ? (
                  <BrandLogo courier={channel.code} />
                ) : (
                  <Icon as={Truck} boxSize="5" color="fg.muted" />
                )}
              </Flex>
              <Box flex="1" minW="0" data-testid={`restock-shipment-${id}`}>
                <Text fontWeight="bold" truncate textDecoration={channel?.isDeleted ? "line-through" : undefined}>
                  {courierName}
                </Text>
                {receipt !== "" ? (
                  <CopyText value={receipt} mono maxW="full" highlight={term} testId={`restock-receipt-${id}`} />
                ) : (
                  <Text fontSize="sm" color="fg.muted">
                    —
                  </Text>
                )}
              </Box>
            </>
          )}
          <Stack gap="1" align="flex-end" flexShrink={0}>
            <Badge colorPalette="gray" data-testid={`restock-suppliers-${id}`}>
              {t("restock.selling.suppliersBadge", { count: suppliers })}
            </Badge>
            <Badge colorPalette="gray" data-testid={`restock-products-${id}`}>
              {t("restock.inbound.productsBadge", { count: request.items.length })}
            </Badge>
            <Badge colorPalette="gray" data-testid={`restock-units-${id}`}>
              {t("restock.inbound.unitsBadge", { units: askedQuantity(request.items).toString() })}
            </Badge>
          </Stack>
        </Flex>

        <FoundProduct items={request.items} term={term} testId={`restock-found-product-${id}`} />

        <RestockTagChips tags={tagsOfRequest(request)} line testId={`restock-tags-${id}`} />
      </Stack>

      {/* Beside the card, never in it: a click in the sheet or a dialog behind it must not open the restock. */}
      {teamId !== undefined && (
        <SellingRestockRowSheet request={request} teamId={teamId} onTags={onTags} open={acts} onOpenChange={setActs} />
      )}
    </>
  );
}
