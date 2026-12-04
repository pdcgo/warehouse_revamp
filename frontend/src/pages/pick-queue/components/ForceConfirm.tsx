import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { OrderConfirmList, confirmableOf } from "../../../features/orders/OrderConfirmList";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";

/**
 * PAKSA DIKEMAS'S ONE CONFIRM (a-warehouse-may-force-an-order-to-picked-without-scanning: "one confirm per action, saying
 * the items are not scanned") — the order (or how many) and who, as the history will say it. The station's footer, a
 * row's status popup and *Ubah Langkah* share it; the shared confirm dialog's colour (the-pick-station-prototype-is-
 * accepted). The bulk one lists its orders under the sentence (owner: *"yang bulk kasih list ordernya"*,
 * a-move-confirms-first-and-a-bulk-one-lists-its-orders).
 */
export function ForceConfirm({
  open,
  orderRef,
  count,
  orders,
  who,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** One order: its name on the crew's screens. */
  orderRef?: string;
  /** Many ticked orders (Ubah Langkah): how many — used when `orderRef` is not given. */
  count?: number;
  /** Many ticked orders: the list under the sentence. */
  orders?: Order[];
  who: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("warehouseOrders.pickStation.forceTitle")}
      message={
        orderRef !== undefined
          ? t("warehouseOrders.pickStation.forceBody", { ref: orderRef, who })
          : t("warehouseOrders.pickStation.forceBodyMany", { count: count ?? 0, who })
      }
      confirmLabel={t("warehouseOrders.pickStation.forceConfirm")}
      destructive={false}
      onConfirm={onConfirm}
    >
      {orderRef === undefined && orders && orders.length > 0 && (
        <OrderConfirmList orders={orders.map(confirmableOf)} testId="pick-queue-force" />
      )}
    </ConfirmDialog>
  );
}
