import { Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ParcelStatusChange } from "../customShipment/ParcelStatusChange";
import { OrderIdentityCard } from "../orders/OrderIdentityCard";
import { WarehouseStatusBadge } from "./WarehouseStatusBadge";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../layouts/shell";
import { MOVE_DIALOG_W, MoveTable, useMoveOrders } from "./MoveTable";
import { refOf } from "./orderRef";

/**
 * PAKSA DIKEMAS'S ONE CONFIRM (a-warehouse-may-force-an-order-to-picked-without-scanning: "one confirm per action, saying
 * the items are not scanned") — the order and who, as the history will say it. A row's ⋯, its status popup and the bulk
 * Ubah Status share it. The bulk one says it in its title and lists its orders, each with its box
 * (a-move-confirms-first-and-a-bulk-one-lists-its-orders, MoveTable).
 */
export function ForceConfirm({
  open,
  order,
  orders,
  who,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** One order: which it is, on its identity card. */
  order?: Order;
  /** The ticked orders (Ubah Status). */
  orders?: Order[];
  who: string;
  onClose: () => void;
  /** Yes — for the ticked orders still ticked here; [] for one named by `order`. */
  onConfirm: (list: Order[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const { list, taken, left, setLeft } = useMoveOrders(orders);

  // One order is named by its card, ticked or acted on from its row; several are listed.
  const only = order ?? (list.length === 1 ? list[0] : undefined);

  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={t("warehouseOrders.pickStation.forceTitle")}
      confirmLabel={t(phone ? "warehouseOrders.pickStation.forceConfirmShort" : "warehouseOrders.pickStation.forceConfirm")}
      destructive={false}
      maxW={only ? undefined : MOVE_DIALOG_W}
      confirmDisabled={!only && taken.length === 0}
      onConfirm={() => onConfirm(taken)}
      sheetOnPhone
    >
      {/* WHICH ORDER, AND WHAT THE ACT DOES TO IT (an-act-names-its-record-and-its-status-move). */}
      {only && (
        <>
          <OrderIdentityCard order={only} status={<WarehouseStatusBadge status={only.status} />} testId="pick-queue-force-order" />
          <ParcelStatusChange
            from={<WarehouseStatusBadge status={only.status} />}
            to={<WarehouseStatusBadge status={OrderStatus.PACKED} />}
            testId="pick-queue-force-status"
          />
          <Text>{t("warehouseOrders.pickStation.forceBody", { ref: refOf(only), who })}</Text>
        </>
      )}
      {!only && list.length > 0 && (
        <MoveTable list={list} left={left} setLeft={setLeft} to={OrderStatus.PACKED} testId="pick-queue-force" />
      )}
    </ConfirmDialog>
  );
}
