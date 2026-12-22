import { Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { ClipboardList } from "lucide-react";
import { useTranslation } from "react-i18next";

import { RestockStatusBadge } from "../../components/badges/RestockStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import type { RestockRequest } from "../../gen/warehouse/inventory/v1/restock_request_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";

// WHICH RESTOCK, AS AN IDENTITY CARD — one line naming the restock for a dialog that edits something ON it, not the box
// itself: Ubah Tag (the-ubah-tag-popup-shows-the-restock). The owner's sketch: *"buat semacam identity card … bawahnya
// itu resi dan kurir"*, after the full card read as too much (*"infonya tidak perlu selengkap itu"*); then *"Restok #id
// jadi resi saja, bold resinya copyable"* — the dialog's own title already says #501.
//
//   ╭──────────────────────────────────────────────────────╮
//   │ [▤]  JNE0123456789 ⧉                [Dalam Perjalanan] │   ← the resi, bold, copyable; cut with a tooltip when long;
//   │      [JNE]                                            │     *Tanpa resi* when there is none
//   ╰──────────────────────────────────────────────────────╯
//
// The tile carries the menu's own Restok icon. Who sent it and what is in it stay on the row and on the restock's page —
// Tandai Tiba, which acts on the box, keeps the full card (RestockInfoCard).

export function RestockIdentityCard({ request, testId }: { request: RestockRequest; testId: string }) {
  const { t } = useTranslation();
  const courier = useShipmentChannelsByIds([request.shipmentId]).data?.get(request.shipmentId.toString());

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
        <Icon as={ClipboardList} boxSize="5" aria-hidden />
      </Flex>

      <Stack gap="1" flex="1" minW="0">
        <Flex align="center" minW="0" fontWeight="bold" data-testid={`${testId}-title`}>
          {request.receipt ? (
            <CopyText value={request.receipt} mono fontSize="md" maxW="full" testId={`${testId}-receipt-value`} />
          ) : (
            <Text color="fg.muted">{t("restock.actions.sign.noReceipt")}</Text>
          )}
        </Flex>
        <Flex align="center" minW="0" data-testid={`${testId}-courier`}>
          <ShipmentChannelBadge channelId={request.shipmentId} channel={courier} />
        </Flex>
      </Stack>

      <Flex flexShrink={0} align="center" data-testid={`${testId}-status`}>
        <RestockStatusBadge status={request.status} />
      </Flex>
    </Flex>
  );
}
