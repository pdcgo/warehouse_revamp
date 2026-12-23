import type { ReactNode } from "react";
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
  return (
    <ParcelIdentityCard
      id={shipment.id}
      kind={<CustomShipmentKindBadge kind={shipment.kind} />}
      status={<CustomShipmentStatusBadge status={shipment.status} />}
      channelId={shipment.shipmentChannelId}
      resi={shipment.resi}
      testId={testId}
    />
  );
}

/** The card itself — an inbound reshipping parcel (features/restockResolution) draws it with its own two badges. */
export function ParcelIdentityCard({
  id,
  kind,
  status,
  channelId,
  resi,
  statusByNumber = false,
  testId,
}: {
  id: bigint;
  kind: ReactNode;
  status: ReactNode;
  channelId: bigint;
  resi: string;
  /** The status on the number's own line and the kind under it — for a kind too long to share the row on a phone. */
  statusByNumber?: boolean;
  testId: string;
}) {
  const { t } = useTranslation();
  const courier = useShipmentChannelsByIds([channelId]).data?.get(channelId.toString());

  return (
    <Flex align="center" gap="3" bg="bg.muted" borderWidth="1px" borderColor="border" borderRadius="l2" px="4" py="3" data-testid={testId}>
      <Flex boxSize="10" flexShrink={0} align="center" justify="center" borderRadius="l2" bg="bg.emphasized" color="fg.muted">
        <Icon as={Package} boxSize="5" aria-hidden />
      </Flex>

      <Stack gap="1" flex="1" minW="0">
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          <Text fontWeight="bold" fontSize="md">
            #{id.toString()}
          </Text>
          {statusByNumber ? <Flex ms="auto">{status}</Flex> : kind}
        </Flex>
        {statusByNumber && <Flex minW="0">{kind}</Flex>}
        <Flex align="center" gap="2" minW="0" wrap="wrap">
          <ShipmentChannelBadge channelId={channelId} channel={courier} />
          {resi ? (
            <CopyText value={resi} mono fontSize="sm" maxW="full" testId={`${testId}-resi`} />
          ) : (
            <Text fontSize="xs" color="fg.muted">
              {t("customShipment.identity.noResi")}
            </Text>
          )}
        </Flex>
      </Stack>

      {!statusByNumber && (
        <Flex flexShrink={0} align="center">
          {status}
        </Flex>
      )}
    </Flex>
  );
}
