import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, Stack, Textarea } from "@chakra-ui/react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { ParcelStatusChange } from "../../../features/customShipment/ParcelStatusChange";
import { OrderIdentityCard } from "../../../features/orders/OrderIdentityCard";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";
import { MOVE_DIALOG_W, MoveTable, useMoveOrders } from "./MoveTable";

// SENDING AN ORDER BACK TO THE QUEUE — a warning, because the progress on the order is undone, and a short reason, so the
// timeline says WHY the job came back ("not on the shelf", "damaged") rather than only that it did. The reason is required:
// an empty one is the same as no reason, and the next person to pick the order needs it.
//
// One order is named by its identity card; several, sent back from the bulk bar, are listed in a wider dialog, each with
// its box (a-move-confirms-first-and-a-bulk-one-lists-its-orders, MoveTable) — between the warning and the reason. A
// dialog on a desktop, a drawer from the bottom on a phone.
export function StepBackDialog({
  open,
  orders,
  onClose,
  onConfirm,
}: {
  open: boolean;
  /** The orders going back — one on its identity card, several listed. */
  orders?: Order[];
  onClose: () => void;
  /** Yes — the reason, and the orders still ticked. */
  onConfirm: (reason: string, list: Order[]) => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const [reason, setReason] = useState("");
  const content = useRef<HTMLDivElement>(null);
  const { list, taken, left, setLeft } = useMoveOrders(orders);
  const only = list.length === 1 ? list[0] : undefined;

  function close() {
    setReason("");
    onClose();
  }

  return (
    <DialogSheet
      sheet={phone}
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t("warehouseOrders.back.title")}
      maxW={only ? undefined : MOVE_DIALOG_W}
      contentTestId="step-back-dialog"
      // Never the reason: it is last, so a long list would open scrolled past its warning, and a phone's keyboard over it.
      initialFocusEl={() => content.current}
      body={
        <Stack ref={content} tabIndex={-1} outline="none" gap="field">
          {only && (
            <>
              <OrderIdentityCard order={only} status={<WarehouseStatusBadge status={only.status} />} testId="step-back-order" />
              <ParcelStatusChange
                from={<WarehouseStatusBadge status={only.status} />}
                to={<WarehouseStatusBadge status={OrderStatus.PENDING} />}
                testId="step-back-status"
              />
            </>
          )}
          <Alert.Root status="warning">
            <Alert.Indicator />
            <Alert.Description>{t("warehouseOrders.back.warning")}</Alert.Description>
          </Alert.Root>

          {list.length > 1 && (
            <MoveTable list={list} left={left} setLeft={setLeft} to={OrderStatus.PENDING} testId="step-back" />
          )}

          <Field.Root required>
            <Field.Label>
              {t("warehouseOrders.back.reason")}
              <Field.RequiredIndicator />
            </Field.Label>
            <Textarea
              rows={2}
              value={reason}
              placeholder={t("warehouseOrders.back.reasonPlaceholder")}
              data-testid="step-back-reason"
              onChange={(e) => setReason(e.target.value)}
            />
          </Field.Root>
        </Stack>
      }
      footer={
        <>
          <Button variant="outline" flex={phone ? "1" : undefined} onClick={close}>
            {t("common.cancel")}
          </Button>
          <Button
            colorPalette="warning"
            flex={phone ? "1" : undefined}
            disabled={reason.trim() === "" || taken.length === 0}
            data-testid="step-back-confirm"
            onClick={() => {
              onConfirm(reason.trim(), taken);
              setReason("");
            }}
          >
            {t("warehouseOrders.back.confirm")}
          </Button>
        </>
      }
    />
  );
}
