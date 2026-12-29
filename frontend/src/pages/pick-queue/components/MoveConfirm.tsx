import { useState } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { ParcelStatusChange } from "../../../features/customShipment/ParcelStatusChange";
import { OrderConfirmList, confirmableOf, withStatusBadges } from "../../../features/orders/OrderConfirmList";
import { OrderIdentityCard } from "../../../features/orders/OrderIdentityCard";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { WarehouseStep } from "../steps";
import { stepLabelKey, statusOfStep } from "../steps";

/** A move waiting on its confirm — the orders it takes, where to, and how many ticked orders it leaves out. */
export interface MoveAsk {
  list: Order[];
  to: WarehouseStep;
  /** The ticked orders the move does not take (another status) — 0 from a row. */
  skipped: number;
}

/**
 * A MOVE ASKS BEFORE IT RUNS (a-move-confirms-first-and-a-bulk-one-lists-its-orders) — a line of a row's ⋯, its status
 * popup and a box of the bulk Ubah Status all land here. On a phone it is a drawer from the bottom.
 *
 *   Maju ke Dikemas                                       one order: its identity card
 *   ┌ [🛒] AJ0954283990 ⧉               [Perlu konfirmasi] ┐
 *   │      [JNE]                                          │
 *   └─────────────────────────────────────────────────────┘
 *   Status berubah   [Perlu konfirmasi] → [Dikemas]
 *                                                  [Batal] [Maju ke Dikemas]
 *
 *   Maju ke Sudah diserahkan                              several: the move, how many, then the list
 *   Status berubah   [Selesai dikemas] → [Sudah diserahkan]
 *   3 pesanan
 *   ┌ Resi           Order ID        Kurir ┐
 *   │ AJ0954283990 ⧉ SP-2410-1002 ⧉  [J&T] │
 *   └──────────────────────────────────────┘
 *   2 order lain yang dicentang tidak ikut — statusnya bukan [Selesai dikemas].
 *
 * A forward move only: every one starts from a single status (STEP_MOVES), so there is one *from*. Going back
 * asks its reason in StepBackDialog instead, and Paksa Selesai Dikemas in ForceConfirm — each a confirm of its own.
 */
export function MoveConfirm({
  ask,
  onClose,
  onConfirm,
}: {
  /** The move waiting; `null` while nothing is asked. */
  ask: MoveAsk | null;
  onClose: () => void;
  onConfirm: () => Promise<void>;
}) {
  const { t } = useTranslation();
  // What it asked last — kept while it closes, so it never empties as it fades.
  const [shown, setShown] = useState<MoveAsk | null>(ask);
  if (ask && ask !== shown) setShown(ask);

  if (!shown) return null;

  const { list, to, skipped } = shown;
  const first = list[0];
  const statuses = { from: first?.status ?? statusOfStep("toConfirm"), to: statusOfStep(to) };
  // The act, in the words of the box or the menu line that opened it — the handover too (hand-over-is-a-line-of-ubah-status).
  const act = t("warehouseOrders.pickStation.statusPopup.forwardTo", { step: t(stepLabelKey(to)) });
  const many = list.length > 1;

  return (
    <ConfirmDialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={act}
      confirmLabel={act}
      destructive={false}
      onConfirm={onConfirm}
      sheetOnPhone
    >
      <Stack gap="field" data-testid="pick-queue-move-confirm">
        {!many && first && (
          <OrderIdentityCard
            order={first}
            status={<WarehouseStatusBadge status={first.status} />}
            testId="pick-queue-move-confirm-order"
          />
        )}
        <ParcelStatusChange
          from={<WarehouseStatusBadge status={statuses.from} />}
          to={<WarehouseStatusBadge status={statuses.to} />}
          testId="pick-queue-move-confirm-status"
        />
        {many && (
          <Stack gap="0">
            <Text fontSize="sm" fontWeight="bold" data-testid="pick-queue-move-confirm-count">
              {t("warehouseOrders.moveConfirm.count", { count: list.length })}
            </Text>
            <OrderConfirmList orders={list.map(confirmableOf)} testId="pick-queue-move-confirm" />
          </Stack>
        )}
        {skipped > 0 && (
          <Text fontSize="xs" color="fg.muted" lineHeight="tall" data-testid="pick-queue-move-confirm-skipped">
            {withStatusBadges(t("warehouseOrders.moveConfirm.skipped", { count: skipped }), statuses)}
          </Text>
        )}
      </Stack>
    </ConfirmDialog>
  );
}
