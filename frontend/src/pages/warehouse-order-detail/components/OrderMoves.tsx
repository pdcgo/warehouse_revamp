import { useMemo } from "react";

import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { useAuth } from "../../../features/auth/AuthContext";
import { ForceConfirm } from "../../../features/picking/ForceConfirm";
import { MoveConfirm } from "../../../features/picking/MoveConfirm";
import { OrderPickDialog } from "../../../features/picking/OrderPickDialog";
import { StepBackDialog } from "../../../features/picking/StepBackDialog";
import { ValidateDialog } from "../../../features/picking/ValidateDialog";
import { type StepAct, isMove } from "../../../features/picking/steps";
import { useStepMove } from "../../../features/picking/useStepMove";

/**
 * WHAT AN ACT OF UBAH STATUS OPENS ON THE ORDER'S PAGE — the list's own dialogs, for this one order: the pick
 * (*Daftar Ambil*), Validasi, the forced move's confirm, a move's confirm, and the reason of one going back.
 */
export function OrderMoves({
  order,
  warehouseId,
  mayWrite,
  act,
  onClose,
}: {
  order: Order;
  warehouseId: bigint;
  /** False for a monitor, who only reads the pick. */
  mayWrite: boolean;
  /** The act asked for; null while none is. */
  act: StepAct | null;
  onClose: () => void;
}) {
  const { identity } = useAuth();
  const { move } = useStepMove(warehouseId);
  const orders = useMemo(() => [order], [order]);
  const ids = useMemo(() => [order.id], [order.id]);
  const forward = act !== null && isMove(act) && act !== "toConfirm";
  const asking = useMemo(
    () => (forward ? { list: orders, to: act, skipped: 0 } : null),
    [forward, orders, act],
  );

  return (
    <>
      {/* The order in the dialog's list is this very page: opening it only closes the dialog. */}
      <OrderPickDialog ids={act === "pick" ? ids : null} onClose={onClose} onOpen={() => undefined} />
      {mayWrite && (
        <>
          <ValidateDialog order={order} open={act === "validate"} warehouseId={warehouseId} onClose={onClose} />
          <ForceConfirm
            open={act === "force"}
            order={order}
            who={identity?.username ?? "—"}
            onClose={onClose}
            onConfirm={async () => {
              onClose();
              await move(orders, "packed", { forced: true });
            }}
          />
          <MoveConfirm
            ask={asking}
            onClose={onClose}
            onConfirm={async (list) => {
              if (asking) await move(list, asking.to);
            }}
          />
          <StepBackDialog
            open={act === "toConfirm"}
            orders={orders}
            onClose={onClose}
            onConfirm={(reason, list) => {
              onClose();
              void move(list, "toConfirm", { note: reason });
            }}
          />
        </>
      )}
    </>
  );
}
