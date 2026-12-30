import { useState } from "react";
import { Alert, Stack } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { ParcelStatusChange } from "../customShipment/ParcelStatusChange";
import { OrderIdentityCard } from "../orders/OrderIdentityCard";
import { WarehouseStatusBadge, useWarehouseStatusLabel } from "./WarehouseStatusBadge";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../layouts/shell";
import type { WarehouseStep } from "./steps";
import { stepLabelKey, statusOfStep } from "./steps";
import { MOVE_DIALOG_W, MoveTable, useMoveOrders } from "./MoveTable";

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
 *   Maju ke Pengambilan                                  one order: its identity card
 *   ┌ [🛒] AJ0954283990 ⧉               [Perlu konfirmasi] ┐
 *   │      [JNE]                                          │
 *   └─────────────────────────────────────────────────────┘
 *   Status berubah   [Perlu konfirmasi] → [Pengambilan]
 *                                             [Batal] [Maju ke Pengambilan]
 *
 *   Maju ke Sudah diserahkan                             several, in a wider dialog: each with its box, ticked (MoveTable)
 *   ⚠ 2 order lain yang dicentang tidak ikut — statusnya bukan Selesai dikemas.
 *   [Selesai dikemas ③]
 *   [3 dipilih] dari 3 order                       Status diubah menjadi [Sudah diserahkan]
 *   ┌ ☑  Pengiriman  Resi            Order ID        Status            ┐
 *   │ ☑  [JNE]       JP0962959299 ⧉  SP-2410-1002 ⧉  [Selesai dikemas] │
 *   └──────────────────────────────────────────────────────────────────┘
 *
 * A forward move only: every one starts from a single status (steps.ts), so there is one *from*. Going back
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
  /** Yes — for the orders still ticked. */
  onConfirm: (list: Order[]) => Promise<void>;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const labelOf = useWarehouseStatusLabel();
  // What it asked last — kept while it closes, so it never empties as it fades.
  const [shown, setShown] = useState<MoveAsk | null>(ask);
  if (ask && ask !== shown) setShown(ask);
  const { list, taken, left, setLeft } = useMoveOrders(ask?.list);

  if (!shown) return null;

  const { to, skipped } = shown;
  const first = list[0];
  const statuses = { from: first?.status ?? statusOfStep("toConfirm"), to: statusOfStep(to) };
  // The act, in the words of the box or the menu line that opened it — the handover too (hand-over-is-a-line-of-ubah-status).
  // On a phone the status alone: the two buttons share a drawer's width.
  const step = t(stepLabelKey(to));
  const act = t("warehouseOrders.pickStation.statusPopup.forwardTo", { step });
  const many = list.length > 1;

  return (
    <ConfirmDialog
      open={ask !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={phone ? t("warehouseOrders.bulk.changeStep") : act}
      confirmLabel={phone ? step : act}
      destructive={false}
      maxW={many ? MOVE_DIALOG_W : undefined}
      confirmDisabled={taken.length === 0}
      onConfirm={() => onConfirm(taken)}
      sheetOnPhone
    >
      <Stack gap="field" data-testid="pick-queue-move-confirm">
        {skipped > 0 && (
          <Alert.Root status="warning" size="sm" data-testid="pick-queue-move-confirm-skipped">
            <Alert.Indicator />
            {/* The status in words: its badge is lost on the alert's own ground. */}
            <Alert.Description>
              {t("warehouseOrders.moveConfirm.skipped", { count: skipped, status: labelOf(statuses.from) })}
            </Alert.Description>
          </Alert.Root>
        )}
        {!many && first && (
          <OrderIdentityCard
            order={first}
            status={<WarehouseStatusBadge status={first.status} />}
            testId="pick-queue-move-confirm-order"
          />
        )}
        {many ? (
          <MoveTable list={list} left={left} setLeft={setLeft} to={statuses.to} testId="pick-queue-move-confirm" />
        ) : (
          <ParcelStatusChange
            from={<WarehouseStatusBadge status={statuses.from} />}
            to={<WarehouseStatusBadge status={statuses.to} />}
            testId="pick-queue-move-confirm-status"
          />
        )}
      </Stack>
    </ConfirmDialog>
  );
}
