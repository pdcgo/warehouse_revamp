import { useState } from "react";
import type { ReactNode } from "react";
import { Button, CloseButton, Dialog, Drawer, HStack, Portal, Stack, Text } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";

import { useIsMobile } from "../../layouts/shell";

interface ConfirmDialogProps {
  // Optional: when this dialog is opened from a menu item, the page controls `open` and there is
  // no inline trigger. Left absent, the dialog triggers itself (products/categories still do).
  trigger?: ReactNode;
  title: string;
  message?: string;
  /**
   * A QUESTION THE CONFIRMATION HAS TO ASK, rendered under the message — "did the money come back?",
   * an optional reason. It lives inside the one dialog rather than in a second one after it, because
   * the answer is part of the act being confirmed: a cancel without it is not the same cancel.
   */
  children?: ReactNode;
  /** The confirm button. *Confirm* / *Konfirmasi* by default (`common.confirm`). */
  confirmLabel?: string;
  /** The dismiss button. *Cancel* / *Batal* by default (`common.cancel`) — rename it where the act itself is a cancel. */
  dismissLabel?: string;
  /** Hold the confirm button until the body's question is answered. */
  confirmDisabled?: boolean;
  /**
   * A THIRD WAY OUT, between the two — the act done the plainer way (the print page's *Hanya Cetak*: print, move nothing).
   * It runs and closes the dialog as Confirm does.
   */
  extraAction?: { label: string; onAction: () => Promise<void>; testId?: string };
  destructive?: boolean;
  /** The dialog's width, for a body that is a table — Chakra's `md` when left out. Not on a sheet. */
  maxW?: string;
  onConfirm: () => Promise<void>;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /**
   * ON A PHONE, A BOTTOM SHEET — Chakra's Drawer from the bottom, the buttons two halves of its width under the thumb, as
   * Koreksi Jumlah Terima's (the-tandai-tiba-dialog-is-a-sheet-on-a-phone: Tandai Tiba first). A desktop keeps the dialog.
   */
  sheetOnPhone?: boolean;
  /**
   * The field that has the focus on opening — for a body that is typed or scanned into. Without it the dismiss button has
   * it, where a scanner gun's Enter would close the dialog. Not on a sheet: a phone's keyboard would cover it.
   */
  initialFocusEl?: () => HTMLElement | null;
}

// Every destructive action goes through this. It is not decoration: delete and suspend are the
// two things in this app that cannot be undone with a click, and both are one menu-item away.
export function ConfirmDialog({
  trigger,
  title,
  message,
  children,
  confirmLabel,
  dismissLabel,
  confirmDisabled = false,
  extraAction,
  destructive = true,
  maxW,
  onConfirm,
  open: openProp,
  onOpenChange,
  sheetOnPhone = false,
  initialFocusEl,
}: ConfirmDialogProps) {
  // The defaults speak the screen's language — a hard-coded English "Cancel" sat on every Indonesian dialog that
  // named no dismiss of its own (the restock accept's confirm among them).
  const { t } = useTranslation();
  // Controlled when `open` is supplied; otherwise the dialog owns its own open state.
  const isControlled = openProp !== undefined;
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const open = isControlled ? openProp : uncontrolledOpen;
  const [busy, setBusy] = useState(false);
  const isMobile = useIsMobile();
  const sheet = sheetOnPhone && isMobile;

  function setOpen(next: boolean) {
    if (isControlled) {
      onOpenChange?.(next);
    } else {
      setUncontrolledOpen(next);
    }
  }

  async function confirm(act: () => Promise<void> = onConfirm) {
    setBusy(true);

    try {
      await act();
      setOpen(false);
    } finally {
      setBusy(false);
    }
  }

  const body = (
    <Stack gap="field">
      {message && <Text>{message}</Text>}
      {children}
    </Stack>
  );
  // On a sheet the buttons share its width; in a dialog they sit at its right, as they size themselves.
  const half = sheet ? "1" : undefined;
  const dismissButton = (
    <Button variant="outline" flex={half} data-testid="confirm-dismiss">
      {dismissLabel ?? t("common.cancel")}
    </Button>
  );
  const others = (
    <>
      {extraAction && (
        <Button
          variant="outline"
          flex={half}
          disabled={busy}
          onClick={() => void confirm(extraAction.onAction)}
          data-testid={extraAction.testId ?? "confirm-extra"}
        >
          {extraAction.label}
        </Button>
      )}

      <Button
        colorPalette={destructive ? "error" : "brand"}
        flex={half}
        loading={busy}
        disabled={confirmDisabled}
        onClick={() => void confirm()}
        data-testid="confirm-action"
      >
        {confirmLabel ?? t("common.confirm")}
      </Button>
    </>
  );

  if (sheet) {
    return (
      <Drawer.Root open={open} onOpenChange={(e) => setOpen(e.open)} placement="bottom" role="alertdialog">
        {trigger && <Drawer.Trigger asChild>{trigger}</Drawer.Trigger>}

        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid="confirm-sheet">
              <Drawer.Header>
                <Drawer.Title>{title}</Drawer.Title>
              </Drawer.Header>

              <Drawer.Body>{body}</Drawer.Body>

              <Drawer.Footer>
                <HStack gap="2" w="full">
                  <Drawer.ActionTrigger asChild>{dismissButton}</Drawer.ActionTrigger>
                  {others}
                </HStack>
              </Drawer.Footer>

              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root open={open} onOpenChange={(e) => setOpen(e.open)} role="alertdialog" initialFocusEl={initialFocusEl}>
      {trigger && <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>}

      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content maxW={maxW}>
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>

            <Dialog.Body>{body}</Dialog.Body>

            <Dialog.Footer>
              <Dialog.ActionTrigger asChild>{dismissButton}</Dialog.ActionTrigger>
              {others}
            </Dialog.Footer>

            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
