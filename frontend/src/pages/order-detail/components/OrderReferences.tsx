import type { ReactNode } from "react";
import { Box, Flex, SimpleGrid, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { courierCodeOf, useShippingCatalogue } from "../../../features/shipping/catalogue";
import { TrackingLink, useTrackingHref } from "../../../features/shipment/CourierTrackingLink";
import { TrackingChip } from "../../../features/shipment/ShipmentTracking";
import type { TrackingRead } from "../../../features/shipment/tracking";

import { CopyText } from "../../../components/chrome/CopyText";

// THE TWO NUMBERS THAT LEAVE THE APP — first thing in the first card (owner: *"resi lumayan penting di
// atas agar kelihatan"*, and *"jangan di sticky"*).
//
// The resi is pasted into a courier's site and quoted by a buyer chasing a parcel; the marketplace order
// id is pasted into the platform's dashboard. They are the references somebody opened this page to
// carry somewhere else, so they are a pair, and they sit a size above the facts that are only context.
//
// ⚠ NOT IN THE STICKY HEADER. The header stays short and holds only what the order IS and what can be
// done to it; the references are read once on arrival and are allowed to scroll away.
//
// The resi always shows, `—` if empty: *"resi pasti ada"*, so its absence is worth seeing.
//
// ⚠ NO RETURN RESI (the-return-leg-waits-for-tracking): there is no return shipment record, and the
// return resi is asked again when tracking is designed.
//
// THE COURIER'S TRACKING PAGE (the-tracking-link-prototype-is-accepted): beside the copyable resi, a ↗ *Lacak di situs
// kurir* opening the courier's own page on this parcel in a new tab — when the courier has a link (read from the same
// shared catalogue that names the courier here; features/shipment/CourierTrackingLink.tsx). No link: the resi alone.
//
// THE PARCEL'S LATEST STATUS (the-biteship-tracking-design-is-accepted): a chip `<status> · <time>` after the ↗, in the
// same wrapping row — read through Biteship by the page and handed here. On a narrow column it wraps under the resi,
// its time kept (the owner's A); with no answer to show (no key, not trackable, not found) there is no chip.
export function OrderReferences({
  channelId = 0n,
  receiptCode,
  orderRefId,
  tracking,
}: {
  /** The order's `shipment_channel_id` — printed as its courier code, read from the shared catalogue. 0 = none. */
  channelId?: bigint;
  receiptCode?: string;
  /** `order_external_ref_id`. "" on a phone order. */
  orderRefId: string;
  /** The order's tracking, read once by the page — its chip follows the ↗. */
  tracking?: TrackingRead;
}) {
  const { t } = useTranslation();
  const { couriers, loading } = useShippingCatalogue();
  const courier = courierCodeOf(couriers, channelId, loading);
  const trackingHref = useTrackingHref(channelId, receiptCode);

  return (
    <Stack gap="3" data-testid="order-references">
      <SimpleGrid columns={{ base: 1, sm: 2 }} gap="card">
        <Reference label={t("orders.receiptColumn")} testId="order-reference-receipt">
          {receiptCode ? (
            <Flex gap="2" align="center" wrap="wrap">
              {courier && (
                <Text color="fg.muted" fontSize="sm">
                  {courier.toUpperCase()}
                </Text>
              )}
              <CopyText value={receiptCode} mono fontSize="md" />
              {trackingHref && <TrackingLink href={trackingHref} hint testId="order-reference-track" />}
              {tracking && <TrackingChip read={tracking} />}
            </Flex>
          ) : undefined}
        </Reference>

        <Reference label={t("orders.orderExternalRefId")} testId="order-reference-mp">
          {orderRefId.trim() ? <CopyText value={orderRefId.trim()} fontSize="md" /> : undefined}
        </Reference>
      </SimpleGrid>
    </Stack>
  );
}

/** A reference, a size larger than an ordinary fact. `—` when absent. */
function Reference({
  label,
  mark,
  children,
  testId,
}: {
  label: string;
  mark?: ReactNode;
  children?: ReactNode;
  testId: string;
}) {
  return (
    <Stack gap="1" minW="0" data-testid={testId}>
      <Flex gap="1" align="center">
        <Text fontSize="xs" fontWeight="bold" color="fg.label">
          {label}
        </Text>
        {mark}
      </Flex>
      <Box fontSize="md" fontWeight="bold" minW="0">
        {children ?? <Text color="fg.subtle">—</Text>}
      </Box>
    </Stack>
  );
}
