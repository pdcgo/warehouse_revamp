import { useState } from "react";
import type { ReactNode } from "react";
import { Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { rpcError } from "../../api/clients";
import { OrderStatusBadge, orderStatusLabelKey } from "../../components/badges/OrderStatusBadge";
import { ConfirmDialog } from "../../components/feedback/ConfirmDialog";
import { toaster } from "../../components/feedback/Toaster";
import { EditReceiptDialog } from "./EditReceiptDialog";
import { withStatusBadges } from "./OrderConfirmList";
import { useCancelOrder, useOrderStatusChange } from "./queries";
import type { RowAction } from "./rowActions";
import { rowActionsFor } from "./rowActions";
import { OrderStatus } from "../../gen/warehouse/selling/v1/order_pb";
import type { Order } from "../../gen/warehouse/selling/v1/order_pb";
import { ParcelStatusChange } from "../customShipment/ParcelStatusChange";
import { OrderIdentityCard } from "./OrderIdentityCard";
import type { OrderStageId } from "./stages";
import { orderStage } from "./stages";
import { useCanWrite } from "../team/TeamContext";

// WHAT AN ORDER OFFERS, AND WHAT PRESSING ONE DOES — the runner, shared by every place that draws the
// actions.
//
// Two screens draw them differently: the list folds them behind a kebab (twenty rows of buttons is a
// wall), the detail page shows them as buttons and folds only the overflow. They must still DO the same
// thing — the same confirm on a destructive act, the same dialog, the same mutation — so the doing lives
// here and each screen only draws.
//
// ⚠ IT RETURNS THE DIALOGS, and the caller renders them. A confirm or Edit Resi is opened FROM a menu
// item or a button, so each is controlled: a `trigger` inside `Menu.Content` would be unmounted by the
// menu closing before the dialog ever opened.
//
// ⚠ AN ILLEGAL ACTION IS ABSENT, NEVER GREYED — `actions` holds only what this order can take now, and
// only the ones the reader's end of the order may make.
//
// TWO CONFIRMS, ONE DIALOG. A destructive act asks in red with its own sentence (`orders.rowActionConfirm.<id>`); a move
// that `confirms` (every plain move — jadikan-dikirim-and-selesaikan-order-confirm-first) asks in the main tone, the sentence naming the order and its statuses from → to as the seller's badges:
//
//   Jadikan Dikirim
//   Order TK-106 yang statusnya [Sudah diserahkan] akan diubah menjadi [Dikirim].
//                                                   [Batal] [Jadikan Dikirim]
//
// FROM A LIST ROW (`order` given) every one of them names its order by its identity card and says what the act does to the
// status (an-act-names-its-record-and-its-status-move) — the destructive ones keep their sentence over it — and on a phone
// it is a drawer from the bottom.

export function useOrderActions({
  teamId,
  orderId,
  stage,
  warehouseId,
  orderRef,
  order,
}: {
  /**
   * The team the actions are SENT AS — the reader's own; from the root team, the order's selling team (`actingTeamFor`,
   * root-manages-every-teams-orders-from-the-root-team), so its side is `selling` there and the warehouse's moves are
   * not offered.
   */
  teamId: bigint | undefined;
  orderId: bigint;
  /** Which status the order is in — the key to the action table. */
  stage: OrderStageId | undefined;
  /** The warehouse fulfilling it. Equal to `teamId` when a crew is reading its own queue. */
  warehouseId: bigint;
  /** The marketplace's Order ID — what a move's confirm names the order by; `#id` without one. */
  orderRef?: string;
  /** The order itself, where the caller holds it (a list's row) — its identity card heads every confirm. */
  order?: Pick<Order, "receiptCode" | "shipmentChannelId" | "status">;
}): { actions: RowAction[]; press: (action: RowAction) => void; dialog: ReactNode } {
  const { t } = useTranslation();
  const cancelMutation = useCancelOrder();
  const moveMutation = useOrderStatusChange();
  const [confirming, setConfirming] = useState<RowAction | null>(null);
  // What it asked last — kept while the dialog fades, so its words and its tone never change as it closes.
  const [asked, setAsked] = useState<RowAction | null>(null);
  if (confirming && confirming !== asked) setAsked(confirming);
  const [editingReceipt, setEditingReceipt] = useState(false);

  // While the admin team monitors the team, an order offers nothing (the-admin-team-monitors-read-only) — absent,
  // like every action the order cannot take.
  const writable = useCanWrite();
  const side = teamId !== undefined && teamId === warehouseId ? "warehouse" : "selling";
  const actions = stage && writable ? rowActionsFor(stage, side) : [];

  async function run(action: RowAction) {
    if (teamId === undefined) {
      return;
    }

    try {
      if (action.id === "cancel") {
        await cancelMutation.mutateAsync({ teamId, orderId });
        toaster.create({ type: "success", title: t("orders.orderCancelled") });
        return;
      }

      if (action.to !== undefined) {
        const [result] = await moveMutation.mutateAsync({ teamId, orderIds: [orderId], to: action.to });

        // A refusal is an answer, not a failure of the call — the server says why in its own words.
        if (!result?.moved) {
          toaster.create({
            type: "error",
            title: t(`orders.rowAction.${action.id}`),
            description: result?.refusedReason,
          });
          return;
        }

        toaster.create({
          type: "success",
          title: t("orders.statusMoved", { status: t(orderStatusLabelKey(action.to)) }),
        });
      }
    } catch (err) {
      toaster.create({ type: "error", title: rpcError(err) });
    }
  }

  function press(action: RowAction) {
    if (action.id === "editReceipt") {
      setEditingReceipt(true);
      return;
    }

    if (action.destructive || action.confirms) {
      setConfirming(action);
      return;
    }

    void run(action);
  }

  // A move's confirm names where the order stands now — the status its stage is.
  const from = stage ? orderStage(stage)?.statuses[0] : undefined;
  const move = asked?.confirms && asked.to !== undefined && from !== undefined ? { from, to: asked.to } : undefined;
  // Where the act leaves the order — a cancel's status is the act's own, never sent.
  const becomes = asked?.id === "cancel" ? OrderStatus.CANCEL : asked?.to;

  const dialog = (
    <>
      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(open) => !open && setConfirming(null)}
        title={asked ? t(`orders.rowAction.${asked.id}`) : ""}
        message={
          asked && !move ? t(`orders.rowActionConfirm.${asked.id}`, { id: orderId.toString() }) : undefined
        }
        confirmLabel={asked ? t(`orders.rowAction.${asked.id}`) : ""}
        destructive={!move}
        sheetOnPhone={order !== undefined}
        onConfirm={async () => {
          if (confirming) {
            await run(confirming);
          }
        }}
      >
        {order && (
          <Stack gap="field" data-testid="order-move-confirm">
            <OrderIdentityCard order={order} testId="order-move-confirm-order" />
            {becomes !== undefined && (
              <ParcelStatusChange
                from={<OrderStatusBadge status={order.status} testId="order-move-confirm-from" />}
                to={<OrderStatusBadge status={becomes} testId="order-move-confirm-to" />}
                testId="order-move-confirm-status"
              />
            )}
          </Stack>
        )}
        {move && !order && (
          <Stack gap="field" data-testid="order-move-confirm">
            <Text lineHeight="tall" data-testid="order-move-confirm-message">
              {withStatusBadges(t("orders.moveConfirm.one", { ref: orderRef || `#${orderId}` }), move, (status, part) => (
                <OrderStatusBadge status={status} testId={`order-move-confirm-${part}`} />
              ))}
            </Text>
          </Stack>
        )}
      </ConfirmDialog>

      {/* Mounted only while open: it reads the order, and the list draws one runner per row. */}
      {teamId !== undefined && editingReceipt && (
        <EditReceiptDialog
          open
          onOpenChange={setEditingReceipt}
          teamId={teamId}
          orderId={orderId}
        />
      )}
    </>
  );

  return { actions, press, dialog };
}
