import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Alert, Button, Field, Flex, Stack, Text, Textarea } from "@chakra-ui/react";

import { DialogSheet } from "../../../components/chrome/DialogSheet";
import { ParcelStatusChange } from "../../../features/customShipment/ParcelStatusChange";
import { OrderConfirmList, confirmableOf } from "../../../features/orders/OrderConfirmList";
import { OrderIdentityCard } from "../../../features/orders/OrderIdentityCard";
import { WarehouseStatusBadge } from "../../../features/picking/WarehouseStatusBadge";
import type { Order } from "../../../gen/warehouse/selling/v1/order_pb";
import { OrderStatus } from "../../../gen/warehouse/selling/v1/order_pb";
import { useIsMobile } from "../../../layouts/shell";

// SENDING AN ORDER BACK TO THE QUEUE — a warning, because the progress on the order is undone, and a short reason, so the
// timeline says WHY the job came back ("not on the shelf", "damaged") rather than only that it did. The reason is required:
// an empty one is the same as no reason, and the next person to pick the order needs it.
//
// One order is named by its identity card; several, sent back from the bulk bar, are listed
// (a-move-confirms-first-and-a-bulk-one-lists-its-orders). They may come from more than one step, so *Status berubah* names
// each step they leave. A dialog on a desktop, a drawer from the bottom on a phone.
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
  onConfirm: (reason: string) => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const [reason, setReason] = useState("");
  // What it asked last — kept while it closes, so it never empties as it leaves.
  const [shown, setShown] = useState(orders);
  if (orders && orders !== shown) setShown(orders);

  const list = shown ?? [];
  const only = list.length === 1 ? list[0] : undefined;
  const leaving = [...new Set(list.map((order) => order.status))].sort((a, b) => a - b);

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
      contentTestId="step-back-dialog"
      body={
        <Stack gap="field">
          {only && (
            <OrderIdentityCard order={only} status={<WarehouseStatusBadge status={only.status} />} testId="step-back-order" />
          )}
          <ParcelStatusChange
            from={
              <Flex gap="1.5" wrap="wrap">
                {leaving.map((status) => (
                  <WarehouseStatusBadge key={status} status={status} />
                ))}
              </Flex>
            }
            to={<WarehouseStatusBadge status={OrderStatus.PENDING} />}
            testId="step-back-status"
          />
          {list.length > 1 && (
            <Stack gap="0">
              <Text fontSize="sm" fontWeight="bold" data-testid="step-back-count">
                {t("warehouseOrders.moveConfirm.count", { count: list.length })}
              </Text>
              <OrderConfirmList orders={list.map(confirmableOf)} testId="step-back" />
            </Stack>
          )}

          <Alert.Root status="warning">
            <Alert.Indicator />
            <Alert.Description>{t("warehouseOrders.back.warning")}</Alert.Description>
          </Alert.Root>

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
            disabled={reason.trim() === ""}
            data-testid="step-back-confirm"
            onClick={() => {
              onConfirm(reason.trim());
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
