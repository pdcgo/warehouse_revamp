import { useState } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../../components/feedback/ConfirmDialog";
import { OrderConfirmList, confirmableOf, withStatusBadges } from "../../../features/orders/OrderConfirmList";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import type { WarehouseStep } from "../steps";
import { stepLabelKey, statusOfStep } from "../steps";
import { refOf } from "./PickStation";

/** A move waiting on its confirm — the orders it takes, where to, and how many ticked orders it leaves out. */
export interface MoveAsk {
  list: Order[];
  to: WarehouseStep;
  /** The ticked orders the move does not take (another status) — 0 from a row. */
  skipped: number;
}

/**
 * A MOVE ASKS BEFORE IT RUNS (owner: *"action yang call api butuh confirm dialog dulu, yang bulk kasih list ordernya"*,
 * a-move-confirms-first-and-a-bulk-one-lists-its-orders) — a row's step button, a line of its ⋯, its status popup and a
 * line of the bulk Ubah Status all land here:
 *
 *   Pindah ke Dikemas                                     one order: the sentence names it
 *   Order SP-2409-8841 yang statusnya [Perlu konfirmasi] akan diubah menjadi [Dikemas].
 *                                                  [Batal] [Pindah ke Dikemas]
 *
 *   Pindah ke Sudah diserahkan                            several: how many, then the list
 *   3 order yang statusnya [Selesai dikemas] akan diubah menjadi [Sudah diserahkan].
 *   ┌ AWB            Order ID        Kurir ┐
 *   │ AJ0954283990 ⧉ SP-2410-1002 ⧉  [J&T] │
 *   └──────────────────────────────────────┘
 *   2 order lain yang dicentang tidak ikut — statusnya bukan [Selesai dikemas].
 *                                         [Batal] [Pindah ke Sudah diserahkan]
 *
 * A forward move only: every one starts from a single status (STEP_MOVES), so the sentence has one *from*. Going back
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
  // The act, named the way its menu line is — Pindah ke <step>, the handover too (hand-over-is-a-line-of-ubah-status).
  const act = t("warehouseOrders.row.moveTo", { step: t(stepLabelKey(to)) });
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
    >
      <Stack gap="field" data-testid="pick-queue-move-confirm">
        <Text lineHeight="tall" data-testid="pick-queue-move-confirm-message">
          {withStatusBadges(
            many || !first
              ? t("warehouseOrders.moveConfirm.many", { count: list.length })
              : t("warehouseOrders.moveConfirm.one", { ref: refOf(first) }),
            statuses,
          )}
        </Text>
        {many && <OrderConfirmList orders={list.map(confirmableOf)} testId="pick-queue-move-confirm" />}
        {skipped > 0 && (
          <Text fontSize="xs" color="fg.muted" lineHeight="tall" data-testid="pick-queue-move-confirm-skipped">
            {withStatusBadges(t("warehouseOrders.moveConfirm.skipped", { count: skipped }), statuses)}
          </Text>
        )}
      </Stack>
    </ConfirmDialog>
  );
}
