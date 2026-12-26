import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { ArrowRight, Truck, UserRound, Warehouse } from "lucide-react";

import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { useCanWrite } from "../../../features/team/TeamContext";
import { unitsSent } from "../../../features/warehouseTransfer/summary";
import { SellingTransferRowSheet, sellingTransferActions } from "../../../features/warehouseTransfer/SellingTransferActions";
import { TransferProblemBadges } from "../../../features/warehouseTransfer/TransferProblemBadges";
import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { SearchMark } from "../../../components/chrome/SearchMark";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { FoundProduct } from "../../../components/products/FoundProduct";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { formatRupiahNumber } from "../../../lib/money";
import { PRESSABLE } from "../../../lib/motion";
import { isRecordNumber } from "../../../lib/searchHit";
import { useHold } from "../../../lib/useHold";

/**
 * A SELLING TRANSFER ON A PHONE — the selling restock's card (SellingRestockPhoneBlock) with a transfer's facts:
 *
 *   #603 [Diterima] [kurang 2]                     10 Nov 08:47   the number and where it has got to; the date
 *   ⌂ Gudang Pusat → Gudang Cabang                                 the route, by warehouse name — a line of its own
 *   👤 Ani Rahayu                                   Rp 1.250.000   who opened it; the goods' value
 *   [logo] JNE Reguler                           [🚚 Rp 18.000]   how it travels, its resi; the shipping as a badge, only
 *          JNE0123456789 ⧉                            [3 produk]   when there is one — BESIDE the value, never in it
 *                                                      [64 pcs]   (a-transfer-has-the-restocks-two-costs); the counts
 *
 * A TAP OPENS THE TRANSFER; A HOLD OPENS ITS ACTS as a bottom sheet — the card draws no ⋯, and the list says so over
 * the cards. A transfer whose status allows nothing, or a team only monitored, has no hold.
 */
export function SellingTransferBlock({
  transfer,
  teamId,
  warehouseName,
  createdBy,
  courier,
  term,
  onOpen,
}: {
  transfer: WarehouseTransfer;
  teamId: bigint;
  warehouseName: (id: bigint) => string;
  /** Who opened it, as the page names them — empty when not recorded. */
  createdBy: string;
  courier: ShipmentChannel | undefined;
  /** The list's search term — the piece it matched is marked; a card found by a product names that product too. */
  term?: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const writable = useCanWrite();
  const [acts, setActs] = useState(false);
  const holds = writable && sellingTransferActions(transfer.status).length > 0;
  const hold = useHold(holds ? () => setActs(true) : undefined);

  const id = transfer.id.toString();
  const receipt = transfer.receipt.trim();
  const courierName = courier?.name ?? (transfer.shipmentId > 0n ? `#${transfer.shipmentId}` : "—");

  return (
    <>
      <Stack
        gap="2.5"
        p="4"
        borderWidth="1px"
        borderRadius="md"
        minW="0"
        data-testid={`transfer-row-${id}`}
        {...PRESSABLE}
        {...hold}
        onClick={onOpen}
      >
        {/* THE NUMBER AND THE STATUS LEAD, the date at the right — as on the restock cards. */}
        <Flex align="center" gap="2" wrap="wrap">
          <Text fontWeight="bold">
            <SearchMark text={`#${id}`} term={isRecordNumber(transfer.id, term) ? `#${id}` : undefined} />
          </Text>
          <WarehouseTransferStatusBadge status={transfer.status} />
          <TransferProblemBadges transfer={transfer} />
          <Text
            fontSize="xs"
            color="fg.muted"
            ms="auto"
            flexShrink={0}
            whiteSpace="nowrap"
            title={formatUnixDateTimeShortHover(transfer.createdAtUnix)}
            data-testid={`transfer-when-${id}`}
          >
            {formatUnixDateTimeShort(transfer.createdAtUnix)}
          </Text>
        </Flex>

        {/* THE ROUTE, A LINE OF ITS OWN — by warehouse NAME, wrapping when long, never cut. */}
        <Flex
          align="center"
          columnGap="1.5"
          wrap="wrap"
          fontSize="sm"
          fontWeight="medium"
          minW="0"
          data-testid={`transfer-route-${id}`}
        >
          <Icon as={Warehouse} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span wordBreak="break-word">{warehouseName(transfer.fromWarehouseId)}</Span>
          <Icon as={ArrowRight} boxSize="3" color="fg.muted" flexShrink={0} />
          <Span wordBreak="break-word">{warehouseName(transfer.toWarehouseId)}</Span>
        </Flex>

        {/* Who opened it at the left, what the goods are worth at the right. */}
        <Flex align="center" justify="space-between" gap="3">
          {createdBy && (
            <Flex align="center" gap="1.5" minW="0" fontSize="xs" color="fg.muted" data-testid={`transfer-created-by-${id}`}>
              <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
              <Span truncate>{createdBy}</Span>
              {transfer.createdByIsOverride && <RootTeamBadge size="xs" flexShrink={0} />}
            </Flex>
          )}
          <Text fontWeight="bold" ms="auto" whiteSpace="nowrap" data-testid={`transfer-value-${id}`}>
            {formatRupiahNumber(transfer.total)}
          </Text>
        </Flex>

        <Flex align="center" gap="3" data-testid={`transfer-parcel-${id}`}>
          <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
            {courier && courierLogo(courier.code) ? (
              <BrandLogo courier={courier.code} />
            ) : (
              <Icon as={Truck} boxSize="5" color="fg.muted" />
            )}
          </Flex>
          <Box flex="1" minW="0">
            <Text fontWeight="bold" truncate textDecoration={courier?.isDeleted ? "line-through" : undefined}>
              {courierName}
            </Text>
            {receipt !== "" ? (
              <CopyText value={receipt} mono maxW="full" highlight={term} testId={`transfer-receipt-${id}`} />
            ) : (
              <Text fontSize="sm" color="fg.muted">
                —
              </Text>
            )}
          </Box>
          <Stack gap="1" align="flex-end" flexShrink={0}>
            {/* The shipping the team pays — its icon and its figure, only when there is one. */}
            {transfer.shipmentCost > 0 && (
              <Badge colorPalette="gray" title={t("warehouseTransfer.summary.shipping")} data-testid={`transfer-cost-${id}`}>
                <Icon as={Truck} boxSize="3" />
                {formatRupiahNumber(transfer.shipmentCost)}
              </Badge>
            )}
            <Badge colorPalette="gray" data-testid={`transfer-products-${id}`}>
              {t("restock.inbound.productsBadge", { count: transfer.items.length })}
            </Badge>
            <Badge colorPalette="gray" data-testid={`transfer-units-${id}`}>
              {t("restock.inbound.unitsBadge", { units: unitsSent(transfer.items).toString() })}
            </Badge>
          </Stack>
        </Flex>

        <FoundProduct items={transfer.items} term={term} testId={`transfer-found-product-${id}`} />
      </Stack>

      {/* Beside the card, never in it: a click in the sheet or a dialog behind it must not open the transfer. */}
      {holds && <SellingTransferRowSheet transfer={transfer} teamId={teamId} open={acts} onOpenChange={setActs} />}
    </>
  );
}
