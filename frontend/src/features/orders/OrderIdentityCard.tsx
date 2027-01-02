import type { ReactNode } from "react";
import { Text } from "@chakra-ui/react";
import { ShoppingCart } from "lucide-react";
import { useTranslation } from "react-i18next";

import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import { ShipmentChannelBadge } from "../../components/badges/ShipmentChannelBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { IdentityCard } from "../../components/chrome/IdentityCard";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { useShipmentChannelsByIds } from "../shipment/queries";

/** WHICH ORDER a dialog is about — the restock's identity card (RestockIdentityCard): the resi, the courier, the status. */
export function OrderIdentityCard({
  order,
  status,
  foot,
  testId,
}: {
  order: Pick<Order, "receiptCode" | "shipmentChannelId" | "status">;
  /** The badge under the caller's own names — the warehouse's list has its own. */
  status?: ReactNode;
  /** What the act works from, under a line across the card — the shop an order is in, for Ubah Toko. */
  foot?: ReactNode;
  testId: string;
}) {
  const { t } = useTranslation();
  const courier = useShipmentChannelsByIds([order.shipmentChannelId]).data?.get(order.shipmentChannelId.toString());

  return (
    <IdentityCard
      icon={ShoppingCart}
      title={
        order.receiptCode ? (
          <CopyText value={order.receiptCode} mono fontSize="md" maxW="full" testId={`${testId}-receipt`} />
        ) : (
          <Text color="fg.muted">{t("restock.actions.sign.noReceipt")}</Text>
        )
      }
      under={<ShipmentChannelBadge channelId={order.shipmentChannelId} channel={courier} />}
      status={status ?? <OrderStatusBadge status={order.status} testId={`${testId}-status-badge`} />}
      foot={foot}
      testId={testId}
    />
  );
}
