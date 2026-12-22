import { Flex, Icon, Span, Stack } from "@chakra-ui/react";
import { ArrowLeftRight, ArrowRight } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { WarehouseTransferStatusBadge } from "../../components/badges/WarehouseTransferStatusBadge";
import { CopyText } from "../../components/chrome/CopyText";
import type { WarehouseTransfer } from "../../gen/warehouse/inventory/v1/warehouse_transfer_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { useTeamsByIds } from "../teams/queries";

// WHICH TRANSFER, AS AN IDENTITY CARD — the restock's (RestockIdentityCard) for a dialog that acts ON a transfer: Ubah
// Biaya, Batalkan Transfer, Tandai Hilang. The dialog's own title already says #603, so the card names the ROUTE — what
// a transfer is — and how it travels under it.
//
//   ╭──────────────────────────────────────────────────────╮
//   │ [⇄]  Gudang Pusat → Gudang Cabang          [Dikirim] │   ← the route, bold, by warehouse name; the status
//   │      [JNE] JNE0123456789 ⧉                            │   ← the courier, and its resi once A has shipped it
//   ╰──────────────────────────────────────────────────────╯
//
// The tile carries the menu's own Transfer Stok icon.
export function TransferIdentityCard({ transfer, testId }: { transfer: WarehouseTransfer; testId: string }) {
  const { t } = useTranslation();
  const teams = useTeamsByIds({ ids: [transfer.fromWarehouseId, transfer.toWarehouseId] }).data;
  const courier = useShipmentChannelsByIds([transfer.shipmentId]).data?.get(transfer.shipmentId.toString());
  const nameOf = (id: bigint) => teams?.[id.toString()]?.name || t("warehouseTransfer.warehouseRef", { id: id.toString() });
  const receipt = transfer.receipt.trim();

  return (
    <Flex
      align="center"
      gap="3"
      bg="bg.muted"
      borderWidth="1px"
      borderColor="border"
      borderRadius="l2"
      px="4"
      py="3"
      data-testid={testId}
    >
      <Flex
        boxSize="10"
        flexShrink={0}
        align="center"
        justify="center"
        borderRadius="l2"
        bg="bg.emphasized"
        color="fg.muted"
        data-testid={`${testId}-tile`}
      >
        <Icon as={ArrowLeftRight} boxSize="5" aria-hidden />
      </Flex>

      <Stack gap="1" flex="1" minW="0">
        <Flex align="center" columnGap="1.5" wrap="wrap" minW="0" fontWeight="bold" data-testid={`${testId}-route`}>
          <Span wordBreak="break-word">{nameOf(transfer.fromWarehouseId)}</Span>
          <Icon as={ArrowRight} boxSize="3.5" color="fg.muted" flexShrink={0} />
          <Span wordBreak="break-word">{nameOf(transfer.toWarehouseId)}</Span>
        </Flex>
        <Flex align="center" gap="2" minW="0" data-testid={`${testId}-courier`}>
          <ShipmentChannelBadge channelId={transfer.shipmentId} channel={courier} />
          {receipt !== "" && <CopyText value={receipt} mono maxW="full" testId={`${testId}-receipt`} />}
        </Flex>
      </Stack>

      <Flex flexShrink={0} align="center" data-testid={`${testId}-status`}>
        <WarehouseTransferStatusBadge status={transfer.status} />
      </Flex>
    </Flex>
  );
}
