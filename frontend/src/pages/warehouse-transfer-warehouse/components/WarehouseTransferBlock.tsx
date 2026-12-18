import { useState } from "react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Badge, Box, Flex, Icon, Span, Stack, Text } from "@chakra-ui/react";
import { ListChecks, Truck, UserRound, Users, Warehouse, X } from "lucide-react";

import { BrandLogo, courierLogo } from "../../../components/badges/BrandLogo";
import { WarehouseTransferStatusBadge } from "../../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../../components/chrome/CopyText";
import { RowMenuSheet } from "../../../components/chrome/RowMenu";
import { toaster } from "../../../components/feedback/Toaster";
import { useWarehouseTransferRow } from "../../../features/warehouseTransfer/WarehouseTransferActions";
import { useHold } from "../../../lib/useHold";
import { RootTeamBadge } from "../../../components/entity/ActorName";
import { unitsSent } from "../../../features/warehouseTransfer/summary";
import type { WarehouseTransfer } from "../../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import type { ShipmentChannel } from "../../../gen/warehouse/shipment/v1/shipment_pb";
import { formatUnixDateTimeShort, formatUnixDateTimeShortHover } from "../../../lib/datetime";
import { PRESSABLE } from "../../../lib/motion";

// ONE TRANSFER ON A WAREHOUSE'S PHONE — the restock card's shape (RestockPhoneBlock), NO values (the goods are a selling
// team's). A tap opens the transfer; HELD, it opens its acts as a sheet from the bottom — with none to offer, a toast says
// so. Until it is shipped the parcel's slot names the other warehouse, and the line above it is not drawn.
//
// SEVERAL ARE PICKED BY TAP once one is (the sheet's *Pilih Beberapa* picks the first): a picked card is pale rose with a
// rose edge, a tap puts another in or lets it go, and one that cannot be picked says why. With none picked, taps open again.
//
//   ╭────────────────────────────────────────╮
//   │ #601 [Dibuat]               13 Nov 08:47 │
//   │ ⚇ Toko Melati                     ☺ Ani │
//   │ ⌂ Ke Gudang Cabang                       │
//   │ [JNE] JNE                    [3 produk] │
//   │       JNE7788990011 ⧉          [64 pcs] │
//   ╰────────────────────────────────────────╯
export function WarehouseTransferBlock({
  transfer,
  teamId,
  direction,
  ownerName,
  otherName,
  createdBy,
  courier,
  badges,
  picked,
  selecting,
  onPick,
  onOpen,
}: {
  transfer: WarehouseTransfer;
  /** The warehouse reading the list — which decides the acts a hold opens. */
  teamId: bigint;
  direction: "outgoing" | "incoming";
  ownerName: string;
  /** The other end's name — where it goes (outgoing), or comes from (incoming). */
  otherName: string;
  /** Who opened it, as the page names them — empty when not recorded. */
  createdBy: string;
  courier: ShipmentChannel | undefined;
  /** What the count found wrong, after the status. */
  badges?: ReactNode;
  /** Picked for the bulk card. */
  picked: boolean;
  /** Some card is picked, so a tap picks instead of opening. */
  selecting: boolean;
  /** Puts it in or lets it go — left out when it cannot be picked. */
  onPick?: () => void;
  onOpen: () => void;
}) {
  const { t } = useTranslation();
  const id = transfer.id.toString();
  const receipt = transfer.receipt.trim();
  const shipped = transfer.shippedAtUnix > 0n;
  const courierName = courier?.name ?? (transfer.shipmentId > 0n ? `#${transfer.shipmentId}` : "—");
  const acts = useWarehouseTransferRow(transfer, teamId);
  const items = onPick
    ? [
        ...acts.allItems,
        {
          id: "select",
          label: t(picked ? "warehouseTransfer.actions.unpick" : "warehouseTransfer.actions.pickSeveral"),
          icon: picked ? X : ListChecks,
          testId: `transfer-select-${id}`,
          onSelect: onPick,
        },
      ]
    : acts.allItems;
  const [sheet, setSheet] = useState(false);
  // Held: its acts, or — with none to offer — a word saying so, so a hold never looks ignored.
  const hold = useHold(() => {
    if (items.length > 0) setSheet(true);
    else toaster.create({ type: "info", title: t("warehouseTransfer.holdNoActions", { id }) });
  });

  function tap() {
    if (!selecting) onOpen();
    else if (onPick) onPick();
    else toaster.create({ type: "info", title: t("warehouseTransfer.bulk.notPickable") });
  }

  return (
    <>
    <Stack
      gap="2.5"
      p="4"
      borderWidth="1px"
      borderRadius="md"
      minW="0"
      data-testid={`transfer-row-${id}`}
      data-holds={items.length > 0 || undefined}
      data-picked={picked || undefined}
      {...PRESSABLE}
      // Over PRESSABLE's grey: a phone keeps the hover of the last touch, which would hide the colour just put on.
      {...(picked
        ? { bg: "brand.subtle", borderColor: "brand.solid", _hover: { bg: "brand.subtle" }, _active: { bg: "brand.subtle", scale: "0.99" } }
        : {})}
      {...hold}
      onClick={tap}
    >
      <Flex align="center" gap="2" wrap="wrap">
        <Text fontWeight="bold">#{id}</Text>
        <WarehouseTransferStatusBadge status={transfer.status} />
        {badges}
        <Text fontSize="xs" color="fg.muted" ms="auto" whiteSpace="nowrap" title={formatUnixDateTimeShortHover(transfer.createdAtUnix)}>
          {formatUnixDateTimeShort(transfer.createdAtUnix)}
        </Text>
      </Flex>

      <Stack gap="1.5" fontSize="xs">
        <Flex align="center" justify="space-between" gap="3" data-testid={`transfer-owner-${id}`}>
          <Flex align="center" gap="1.5" minW="0">
            <Icon as={Users} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>{ownerName}</Span>
          </Flex>
          {createdBy && (
            <Flex align="center" gap="1.5" minW="0" maxW="50%" color="fg.muted" data-testid={`transfer-created-by-${id}`}>
              <Icon as={UserRound} boxSize="3.5" flexShrink={0} />
              <Span truncate>{createdBy}</Span>
              {transfer.createdByIsOverride && <RootTeamBadge size="xs" />}
            </Flex>
          )}
        </Flex>
        {shipped && (
          <Flex align="center" gap="1.5" minW="0" data-testid={`transfer-other-${id}`}>
            <Icon as={Warehouse} boxSize="3.5" color="fg.muted" flexShrink={0} />
            <Span truncate>
              {direction === "outgoing" ? t("warehouseTransfer.table.to") : t("warehouseTransfer.table.from")} {otherName}
            </Span>
          </Flex>
        )}
      </Stack>

      <Flex align="center" gap="3" data-testid={`transfer-parcel-${id}`}>
        <Flex boxSize="11" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.muted">
          {!shipped ? (
            <Icon as={Warehouse} boxSize="5" color="fg.muted" />
          ) : courier && courierLogo(courier.code) ? (
            <BrandLogo courier={courier.code} />
          ) : (
            <Icon as={Truck} boxSize="5" color="fg.muted" />
          )}
        </Flex>
        {shipped ? (
          <Box flex="1" minW="0">
            <Text fontWeight="bold" truncate>
              {courierName}
            </Text>
            {receipt !== "" && <CopyText value={receipt} mono maxW="full" testId={`transfer-receipt-${id}`} />}
          </Box>
        ) : (
          // Not shipped yet: no courier to name, so the slot names the other warehouse.
          <Box flex="1" minW="0" data-testid={`transfer-other-${id}`}>
            <Text fontSize="xs" color="fg.muted">
              {direction === "outgoing" ? t("warehouseTransfer.table.toWarehouse") : t("warehouseTransfer.table.fromWarehouse")}
            </Text>
            <Text fontWeight="bold" truncate>
              {otherName}
            </Text>
          </Box>
        )}
        <Stack gap="1" align="flex-end" flexShrink={0}>
          <Badge colorPalette="gray">{t("restock.inbound.productsBadge", { count: transfer.items.length })}</Badge>
          <Badge colorPalette="gray">
            {t("restock.inbound.unitsBadge", { units: unitsSent(transfer.items).toString() })}
          </Badge>
        </Stack>
      </Flex>
    </Stack>
    {/* BESIDE the card, so a tap in the sheet or a dialog never reaches the card's own tap. */}
    <RowMenuSheet
      title={acts.title}
      items={items}
      open={sheet}
      onOpenChange={setSheet}
      menuTestId={`transfer-row-menu-${id}`}
    />
    {acts.dialog}
    </>
  );
}
