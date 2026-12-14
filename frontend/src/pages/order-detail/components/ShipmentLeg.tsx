import type { ReactNode } from "react";
import { Flex, Icon, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { courierCodeOf, useShippingCatalogue } from "../../../features/shipping/catalogue";
import { TrackingLink, useTrackingHref } from "../../../features/shipment/CourierTrackingLink";
import { TrackingTrail, trackingDrawsTrail } from "../../../features/shipment/ShipmentTracking";
import type { TrackingRead } from "../../../features/shipment/tracking";
import { Truck } from "lucide-react";

import { CopyText } from "../../../components/chrome/CopyText";
import { Fact, SectionEmpty } from "../../../components/chrome/DetailSection";

// THE ORDER'S LEG OF THE PARCEL'S JOURNEY — out to the buyer: a courier, a tracking number, the ship-by
// deadline, and the trail the courier reported.
//
// ⚠ THERE IS NO RETURN LEG (the-return-leg-waits-for-tracking): no return shipment record exists, and the
// return resi is asked again when tracking is designed.
//
// THE TRAIL IS THE COURIER'S, READ THROUGH BITESHIP (an-orders-tracking-is-read-through-biteship, the look:
// the-biteship-tracking-design-is-accepted): the page reads the order's tracking once and hands it here — the rail
// newest first and its *Dibaca … dari Biteship* line, or the one line that stands in its place (not trackable, not
// found yet, failed). The status chip is NOT repeated here: the rail's top row already is the latest status.
//
// ⚠ A LEG WITH NO TRAIL SAYS SO. With no Biteship key on the server (or a read this seat may not make) the leg reads
// exactly as it did before tracking — *no tracking trail recorded*, its ⚠ mark beside the label.
//
// THE COURIER'S TRACKING PAGE (the-tracking-link-prototype-is-accepted): the resi gets a ↗ *Lacak di situs kurir* beside
// its copy action when the courier has a link (the shared catalogue, as the courier code above). No link: the copyable
// resi alone.
export function ShipmentLeg({
  title,
  channelId = 0n,
  receiptCode,
  extra,
  tracking,
  trailMark,
  testId,
}: {
  title: string;
  /** ⚠ beside the trail's label — only while the server reads no tracking (no Biteship key). */
  trailMark?: ReactNode;
  /** The order's `shipment_channel_id` — printed as its courier code, read from the shared catalogue. 0 = none. */
  channelId?: bigint;
  receiptCode?: string;
  /** A third fact — the order leg's ship-by deadline. */
  extra?: { label: string; value?: ReactNode; mark?: ReactNode };
  /** The order's tracking, read once by the page (`useShipmentTracking`). */
  tracking: TrackingRead;
  testId: string;
}) {
  const { t } = useTranslation();
  const { couriers, loading } = useShippingCatalogue();
  const courier = courierCodeOf(couriers, channelId, loading);
  const trackingHref = useTrackingHref(channelId, receiptCode);

  return (
    <Stack gap="3" data-testid={testId}>
      <Text fontWeight="bold" fontSize="sm">
        {title}
      </Text>

      <SimpleGrid minChildWidth="9rem" gap="card">
        <Fact label={t("orders.shipping")}>
          {courier ? (
            <Flex gap="1.5" align="center">
              <Icon as={Truck} boxSize="3.5" color="fg.subtle" />
              {courier.toUpperCase()}
            </Flex>
          ) : undefined}
        </Fact>
        <Fact label={t("orders.receiptColumn")}>
          {receiptCode ? (
            trackingHref ? (
              <Flex gap="2" align="center" wrap="wrap">
                <CopyText value={receiptCode} mono />
                <TrackingLink href={trackingHref} hint testId={`${testId}-track`} />
              </Flex>
            ) : (
              <CopyText value={receiptCode} mono />
            )
          ) : undefined}
        </Fact>
        {extra && (
          <Fact label={extra.label} mark={extra.mark}>
            {extra.value}
          </Fact>
        )}
      </SimpleGrid>

      {/* The trail gets a label of its own, so its mark has something to sit beside. */}
      <Flex gap="1" align="center">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {t("orderDetail.shipping.trail")}
        </Text>
        {trailMark}
      </Flex>

      {trackingDrawsTrail(tracking) ? (
        <TrackingTrail read={tracking} trackingHref={trackingHref} testId={`${testId}-trail`} />
      ) : (
        <SectionEmpty>
          {/* No resi: nothing to read yet — said as that, not as a courier that reads nothing back. */}
          {receiptCode?.trim() ? t("orderDetail.shipping.noTracking") : t("orderDetail.shipping.noResi")}
        </SectionEmpty>
      )}
    </Stack>
  );
}
