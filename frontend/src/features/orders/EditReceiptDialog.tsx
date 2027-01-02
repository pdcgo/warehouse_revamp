import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Drawer, Field, HStack, Input, Portal, Spinner, Stack, Text } from "@chakra-ui/react";

import { rpcError } from "../../api/clients";
import { ReceiptDropField, emptyReceipt } from "../../components/orders/ReceiptUpload";
import type { ReceiptValue } from "../../components/orders/ReceiptUpload";
import { toaster } from "../../components/feedback/Toaster";
import { useIsMobile } from "../../layouts/shell";
import { OrderIdentityCard } from "./OrderIdentityCard";
import { useOrder, useUpdateOrderReceipt } from "./queries";
// CETAK ULANG LABEL (a-changed-label-asks-the-warehouse-to-reprint): one line when the warehouse already printed it.
import { ReprintLabelSellerHint } from "./ReprintLabel";

export const description =
  "Edit Resi: the selling team replaces an order's tracking number, its label file, or both, while the parcel is still in the warehouse. Only what changed is sent, and each change becomes a note on the order. The order's identity card heads it; on a phone it is a drawer from the bottom.";

// EDIT RESI (the-seller-edits-the-resi-until-handover) — opened from the list's kebab and the detail page's buttons
// alike, through `useOrderActions`.
//
// ⚠ THE TWO ARE EDITED ON THEIR OWN (owner: *"we can edit receipt text or receipt file only"*). Only what differs from
// the order is sent, so replacing the label never rewrites the number, and the server's note names only what moved.
//
// It reads the order itself, fresh each time it opens, rather than taking the values from the row: the list's row
// may be a refetch behind, and an edit built on a stale number would note the wrong "old".
//
// ⚠ MOUNT IT ONLY WHILE OPEN — `useOrderActions` does. Mounted, it reads the order's detail, and a list mounting
// one per row would read every row's.
export function EditReceiptDialog({
  open,
  onOpenChange,
  teamId,
  orderId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The selling team — the order's own. */
  teamId: bigint;
  orderId: bigint;
  /**
   * After a save the server answered — beside the order domain's own refresh. San Warehouse Extension's order card
   * (the-panel-uploads-the-label-file) re-reads its marks here; the web app's callers pass none.
   */
  onSaved?: () => void;
}) {
  const { t } = useTranslation();
  const phone = useIsMobile();
  const closeButton = useRef<HTMLButtonElement>(null);
  const order = useOrder({ teamId, orderId });
  const update = useUpdateOrderReceipt();

  const [code, setCode] = useState("");
  const [receipt, setReceipt] = useState<ReceiptValue>(emptyReceipt);
  const [error, setError] = useState<string | null>(null);

  const current = order.data;
  const currentCode = current?.receiptCode ?? "";
  const currentDocumentId = current?.receipt?.documentId ?? "";

  // Reset from the order every time it opens, so a cancelled edit never leaks into the next one.
  useEffect(() => {
    if (!open || !current) return;

    setError(null);
    setCode(current.receiptCode);
    setReceipt({
      documentId: current.receipt?.documentId ?? "",
      filename: current.receipt?.filename ?? "",
      mimeType: current.receipt?.mimeType ?? "",
    });
  }, [open, current]);

  const codeChanged = code.trim() !== currentCode;
  const fileChanged = receipt.documentId !== currentDocumentId;
  const busy = update.isPending;

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    try {
      await update.mutateAsync({
        teamId,
        orderId,
        receiptCode: codeChanged ? code.trim() : undefined,
        receipt: fileChanged ? receipt : undefined,
      });
      toaster.create({ type: "success", title: t("orders.editReceipt.saved") });
      onSaved?.();
      onOpenChange(false);
    } catch (err) {
      setError(rpcError(err));
    }
  }

  const title = t("orders.rowAction.editReceipt");
  const body = !current ? (
    <Spinner size="sm" />
  ) : (
    <Stack gap="field">
      {/* WHICH ORDER it is about, first (an-act-names-its-record-and-its-status-move). */}
      <OrderIdentityCard order={current} testId="edit-receipt-order" />
      <Text fontSize="sm" color="fg.muted">
        {t("orders.editReceipt.intro")}
      </Text>
      {/* Printed already: saving asks the warehouse to print it again — the server stamps the change. */}
      <ReprintLabelSellerHint printedAtUnix={current.labelPrintedAtUnix} />

      <Field.Root>
        <Field.Label>{t("orders.receiptCode")}</Field.Label>
        <Input
          value={code}
          placeholder={t("orders.receiptCodePlaceholder")}
          maxLength={64}
          data-testid="edit-receipt-code"
          onChange={(e) => setCode(e.target.value)}
        />
      </Field.Root>

      <Field.Root>
        <Field.Label>{t("orders.editReceipt.file")}</Field.Label>
        {/* The resi as a field, as on the restock form and the order form. */}
        <ReceiptDropField teamId={teamId} value={receipt} onChange={setReceipt} disabled={busy} testId="edit-receipt-file" />
        <Field.HelperText>{t("orders.receiptHelp")}</Field.HelperText>
      </Field.Root>

      {error && (
        <Text color="fg.error" fontSize="sm" data-testid="edit-receipt-error">
          {error}
        </Text>
      )}
    </Stack>
  );
  // On a phone the two buttons share the drawer's width; in a dialog they sit at its right.
  const half = phone ? "1" : undefined;
  const dismiss = (
    <Button variant="outline" flex={half} disabled={busy}>
      {t("common.cancel")}
    </Button>
  );
  const save = (
    <Button
      type="submit"
      colorPalette="brand"
      flex={half}
      loading={busy}
      disabled={!current || (!codeChanged && !fileChanged)}
      data-testid="edit-receipt-save"
    >
      {t("orders.editReceipt.save")}
    </Button>
  );

  // ON A PHONE, A DRAWER FROM THE BOTTOM — its focus starts on the ×, so the keyboard does not rise over it.
  if (phone) {
    return (
      <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="bottom" initialFocusEl={() => closeButton.current}>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="edit-receipt-dialog" asChild>
              <form onSubmit={submit}>
                <Drawer.Header>
                  <Drawer.Title>{title}</Drawer.Title>
                </Drawer.Header>
                <Drawer.Body>{body}</Drawer.Body>
                <Drawer.Footer>
                  <HStack gap="2" w="full">
                    <Drawer.ActionTrigger asChild>{dismiss}</Drawer.ActionTrigger>
                    {save}
                  </HStack>
                </Drawer.Footer>
                <Drawer.CloseTrigger asChild>
                  <CloseButton ref={closeButton} size="sm" />
                </Drawer.CloseTrigger>
              </form>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="center">
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid="edit-receipt-dialog">
            <form onSubmit={submit}>
              <Dialog.Header>
                <Dialog.Title>{title}</Dialog.Title>
              </Dialog.Header>
              <Dialog.Body>{body}</Dialog.Body>
              <Dialog.Footer>
                <Dialog.ActionTrigger asChild>{dismiss}</Dialog.ActionTrigger>
                {save}
              </Dialog.Footer>
              <Dialog.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Dialog.CloseTrigger>
            </form>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
