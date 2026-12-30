import { useTranslation } from "react-i18next";

import type { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatusBadge } from "../../components/badges/OrderStatusBadge";
import { warehouseLabelKey } from "../../pages/pick-queue/tabs";

/** A status's name in the warehouse's words — the badge's, for a sentence. */
export function useWarehouseStatusLabel(): (status: OrderStatus) => string {
  const { t } = useTranslation();

  return (status) => {
    const key = warehouseLabelKey(status);
    return key ? t(key) : "";
  };
}

/** The status badge in the warehouse's words — the tab's name for its steps, the order status's after (warehouseLabelKey). */
export function WarehouseStatusBadge({ status, testId }: { status: OrderStatus; testId?: string }) {
  const { t } = useTranslation();
  const key = warehouseLabelKey(status);

  return <OrderStatusBadge status={status} label={key ? t(key) : undefined} testId={testId} />;
}
