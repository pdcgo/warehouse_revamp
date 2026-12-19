import { Flex, Icon, Stack, Text } from "@chakra-ui/react";
import { Package } from "lucide-react";
import { useTranslation } from "react-i18next";

import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { useShipmentChannelsByIds } from "../shipment/queries";
import { CustomShipmentKindBadge, CustomShipmentStatusBadge } from "./CustomShipmentBadges";
import type { CustomShipment } from "./customShipments";

/**
 * WHICH PARCEL a dialog is about — the restock's identity card (RestockIdentityCard), for a custom shipment: its number
 * and kind, its courier and resi under them, its status at the right.
 */
export function CustomShipmentIdentityCard({ shipment, testId }: { shipment: CustomShipment; testId: string }) {
  const { t } = useTranslation();
  const courier = useShipmentChannelsByIds([shipment.shipmentChannelId]).data?.get(shipment.shipmentChannelId.toString());

  return (
    <Flex align="center" gap="3" bg="bg.muted" borderWidth="1px" borderColor="border" borderRadius="l2" px="4" py="3" data-testid={testId}>
      <Flex boxSize="10" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.emphasized" color="fg.muted">
        <Icon as={Package} boxSize="5" aria-hidden />
      </Flex>

      <Stack gap="1" flex="1" minW="0">
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          <Text fontWeight="bold" fontSize="md">
            #{shipment.id.toString()}
          </Text>
          <CustomShipmentKindBadge kind={shipment.kind} />
        </Flex>
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          <ShipmentChannelBadge channelId={shipment.shipmentChannelId} channel={courier} />
          {shipment.resi ? (
            <CopyText value={shipment.resi} mono fontSize="sm" maxW="full" testId={`${testId}-resi`} />
          ) : (
            <Text fontSize="xs" color="fg.muted">
              {t("customShipment.identity.noResi")}
            </Text>
          )}
        </Flex>
      </Stack>

      <Flex flexShrink={0} align="center">
        <CustomShipmentStatusBadge status={shipment.status} />
      </Flex>
    </Flex>
  );
}
