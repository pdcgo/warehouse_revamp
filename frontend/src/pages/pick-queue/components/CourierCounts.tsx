import { useTranslation } from "react-i18next";
import { Flex, Text } from "@chakra-ui/react";

import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";

// THE SCANNED PARCELS COUNTED PER COURIER (the-print-page-and-the-courier-count-prototype-is-accepted) — what the crew reads
// out to each courier's driver: JNE 12, SiCepat 4. Scan to Pack and Scan to Hand Over alike.
//
// A COUNT ON SCREEN, NOT A MANIFEST (scanning-is-the-crews-hands): nothing is printed or stored, and
// recording the handover stays deferred (the-handover-is-shipments-and-deferred). It counts the parcels it is given — the
// chosen tab's: every scanned one on Semua, only those the act takes on Valid — grouped by the order's
// `shipment_channel_id`, named from the shared courier catalogue as every courier badge is.
//
// Most first; a tie in the catalogue's id order, so the strip does not reshuffle as equal counts trade places.

export function CourierCounts({
  parcels,
  testId = "handover",
}: {
  parcels: readonly { id: bigint; shipmentChannelId: bigint }[];
  testId?: string;
}) {
  const { t } = useTranslation();

  if (parcels.length === 0) return null;

  const counts = new Map<string, { channelId: bigint; count: number }>();
  for (const parcel of parcels) {
    const k = parcel.shipmentChannelId.toString();
    const row = counts.get(k) ?? { channelId: parcel.shipmentChannelId, count: 0 };
    row.count += 1;
    counts.set(k, row);
  }
  const rows = [...counts.values()].sort(
    (a, b) => b.count - a.count || (a.channelId < b.channelId ? -1 : a.channelId > b.channelId ? 1 : 0),
  );

  return (
    <Flex
      align="center"
      gap="2"
      wrap="wrap"
      role="group"
      aria-label={t("warehouseOrders.handover.perCourier")}
      data-testid={`${testId}-courier-counts`}
    >
      {rows.map((row) => (
        <Flex
          key={row.channelId.toString()}
          align="center"
          // One badge: the courier's own, and its count on the same ground.
          bg="gray.subtle"
          borderRadius="l2"
          ps={row.channelId === 0n ? "2" : undefined}
          pe="2"
          data-testid={`${testId}-courier-count-${row.channelId}`}
          data-count={row.count}
        >
          <OrderCourierBadge channelId={row.channelId} size="md" />
          <Text fontSize="sm" fontWeight="bold" fontVariantNumeric="tabular-nums">
            {row.count}
          </Text>
        </Flex>
      ))}
    </Flex>
  );
}
