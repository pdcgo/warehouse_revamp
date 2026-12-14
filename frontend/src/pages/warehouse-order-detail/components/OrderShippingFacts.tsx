import { useTranslation } from "react-i18next";
import { Box, SimpleGrid, Stack, Text } from "@chakra-ui/react";

import type { Order, OrderAddress } from "../../../gen/warehouse/selling/v1/order_pb";
import { CopyText } from "../../../components/chrome/CopyText";
import { InfoFact } from "../../../components/chrome/InfoFact";
import { formatUnixDateTime } from "../../../lib/datetime";
import { OrderCourierBadge } from "../../../features/orders/OrderCourierBadge";
import { ReceiptFile } from "../../../features/orders/ReceiptCard";

/** The frozen address as lines — street, region narrowest first, kode pos — or nothing at all. */
function addressLines(address: OrderAddress | undefined): string[] {
  const region = [address?.desaName, address?.kecamatanName, address?.kabupatenName, address?.provinsiName]
    .filter((part) => part)
    .join(", ");

  return [address?.addressLine ?? "", region, address?.kodePos ?? ""].filter((line) => line !== "");
}

// WHERE THE PARCEL IS GOING — what the crew writes on it and hands over: the courier, the tracking number (copies), the
// label file (opens it), the ship-by, who it goes to, the phone (copies) and the whole address, street to kode pos —
// never clamped, a parcel cannot go without the street. Label over value (a-detail-info-is-label-over-value); a fact
// nobody recorded is a dash. The warehouse's order page's Pengiriman.
//
// Test ids, from `prefix`: `<prefix>-shipping`, `<prefix>-address`; the label file is ReceiptFile's `order-detail-receipt`.
export function OrderShippingFacts({
  prefix,
  order,
  teamId,
  deadline,
}: {
  prefix: string;
  order: Order;
  /** The team reading — the label file opens through the order as it (useOrderLabels). */
  teamId: bigint;
  /** The marketplace's ship-by while the parcel is still in the building (orderDeadline); none after. */
  deadline?: bigint;
}) {
  const { t } = useTranslation();
  const address = addressLines(order.address);
  const hasLabel = Boolean(order.receipt?.documentId);

  return (
    <SimpleGrid columns={{ base: 1, md: 2 }} gap="card" data-testid={`${prefix}-shipping`}>
      <InfoFact label={t("warehouseOrderDetail.courier")}>
        {order.shipmentChannelId > 0n ? <OrderCourierBadge channelId={order.shipmentChannelId} /> : undefined}
      </InfoFact>
      <InfoFact label={t("orders.receiptCode")}>
        {order.receiptCode ? <CopyText value={order.receiptCode} /> : undefined}
      </InfoFact>
      <InfoFact label={t("warehouseOrderDetail.labelFile")}>
        {hasLabel ? <ReceiptFile order={order} teamId={teamId} /> : undefined}
      </InfoFact>
      <InfoFact label={t("orderDetail.shipping.deadline")}>
        {deadline !== undefined ? formatUnixDateTime(deadline) : undefined}
      </InfoFact>
      <InfoFact label={t("orderDetail.recipient.title")}>{order.customerName || undefined}</InfoFact>
      <InfoFact label={t("orders.phone")}>
        {order.customerPhone ? <CopyText value={order.customerPhone} /> : undefined}
      </InfoFact>
      <Box gridColumn={{ md: "span 2" }}>
        <InfoFact label={t("orders.address")}>
          {address.length > 0 ? (
            <Stack gap="0" fontWeight="normal" data-testid={`${prefix}-address`}>
              {address.map((line) => (
                <Text key={line} fontSize="sm">
                  {line}
                </Text>
              ))}
            </Stack>
          ) : undefined}
        </InfoFact>
      </Box>
    </SimpleGrid>
  );
}
