import type { ReactNode } from "react";
import { Flex, Icon, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { courierCodeOf, useShippingCatalogue } from "../../../features/shipping/catalogue";
import { TrackingLink, useTrackingHref } from "../../../features/shipment/CourierTrackingLink";
import { Truck } from "lucide-react";

import { formatUnixDateTime } from "../../../lib/datetime";
import { CopyText } from "../../../components/chrome/CopyText";
import type { TrailEvent } from "../shipmentMock";
import { Fact, SectionEmpty } from "../../../components/chrome/DetailSection";
import { Rail } from "../../../features/orders/Rail";

// THE ORDER'S LEG OF THE PARCEL'S JOURNEY — out to the buyer: a courier, a tracking number, the ship-by
// deadline, and the trail the courier reported.
//
// ⚠ THERE IS NO RETURN LEG (the-return-leg-waits-for-tracking): no return shipment record exists, and the
// return resi is asked again when tracking is designed.
//
// ⚠ A LEG WITH NO TRAIL SAYS SO. Most parcels carry no trail here — nothing reads the courier back yet
// — and a missing trail must read as "not recorded", not as "this screen does not show trails".
//
// THE COURIER'S TRACKING PAGE (the-tracking-link-prototype-is-accepted): the resi gets a ↗ *Lacak di situs kurir* beside
// its copy action — the way to follow the parcel while no trail is read back — when the courier has a link (the shared
// catalogue, as the courier code above). No link: the copyable resi alone.
export function ShipmentLeg({
  title,
  channelId = 0n,
  receiptCode,
  extra,
  trail,
  trailMark,
  testId,
}: {
  title: string;
  /** ⚠ beside the trail's label — nothing reads the courier back. */
  trailMark?: ReactNode;
  /** The order's `shipment_channel_id` — printed as its courier code, read from the shared catalogue. 0 = none. */
  channelId?: bigint;
  receiptCode?: string;
  /** A third fact — the order leg's ship-by deadline. */
  extra?: { label: string; value?: ReactNode; mark?: ReactNode };
  trail: TrailEvent[];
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

      {trail.length === 0 ? (
        <SectionEmpty>{t("orderDetail.shipping.noTracking")}</SectionEmpty>
      ) : (
        // NEWEST FIRST — the question is "where is it now", and the answer is the top line.
        <Rail
          testId={`${testId}-trail`}
          items={[...trail].reverse().map((event) => ({
            key: event.at.toString(),
            title: event.text,
            meta: `${formatUnixDateTime(event.at)} · ${event.place}`,
          }))}
        />
      )}
    </Stack>
  );
}
