import { useState } from "react";
import { Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { ParcelStatusChange } from "../../../features/customShipment/ParcelStatusChange";
import { OrderConfirmList, confirmableOf } from "../../../features/orders/OrderConfirmList";
import { OrderIdentityCard } from "../../../features/orders/OrderIdentityCard";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";

/**
 * PAKSA DIKEMAS'S ONE CONFIRM (a-warehouse-may-force-an-order-to-picked-without-scanning: "one confirm per action, saying
 * the items are not scanned") — the order (or how many) and who, as the history will say it. A row's ⋯, its status popup
 * and the bulk Ubah Status share it. The bulk one lists its orders under the sentence
 * (a-move-confirms-first-and-a-bulk-one-lists-its-orders).
 */
export function ForceConfirm({
  open,
  orderRef,
  order,
  orders,
  who,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** One order: its name on the crew's screens. */
  orderRef?: string;
  /** One order: which it is, on its identity card. */
  order?: Order;
  /** The ticked orders (Ubah Status): how many, and the list under the sentence. */
  orders?: Order[];
  who: string;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();
  // The ticked orders it asked about last — kept while it closes, so it never empties as it leaves.
  const [shown, setShown] = useState(orders);
  if (orders && orders !== shown) setShown(orders);

  // One order is named by its card, ticked or acted on from its row; several are listed.
  const ticked = shown ?? [];
  const only = order ?? (ticked.length === 1 ? ticked[0] : undefined);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("warehouseOrders.pickStation.forceTitle")}
      confirmLabel={t("warehouseOrders.pickStation.forceConfirm")}
      destructive={false}
      onConfirm={onConfirm}
      sheetOnPhone
    >
      {/* WHICH ORDER, AND WHAT THE ACT DOES TO IT (an-act-names-its-record-and-its-status-move) — only a Dikemas order is forced. */}
      {only && (
        <OrderIdentityCard order={only} status={<WarehouseStatusBadge status={only.status} />} testId="pick-queue-force-order" />
      )}
      <ParcelStatusChange
        from={<WarehouseStatusBadge status={OrderStatus.PROCESSED} />}
        to={<WarehouseStatusBadge status={OrderStatus.PACKED} />}
        testId="pick-queue-force-status"
      />
      <Text>
        {orderRef !== undefined
          ? t("warehouseOrders.pickStation.forceBody", { ref: orderRef, who })
          : t("warehouseOrders.pickStation.forceBodyMany", { count: ticked.length, who })}
      </Text>
      {!only && ticked.length > 0 && (
        <OrderConfirmList orders={ticked.map(confirmableOf)} testId="pick-queue-force" />
      )}
    </ConfirmDialog>
  );
}
