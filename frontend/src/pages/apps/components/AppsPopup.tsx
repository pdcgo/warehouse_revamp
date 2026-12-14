import type { ReactNode } from "react";
import { CloseButton, Dialog, Drawer, Portal } from "@chakra-ui/react";

// THE APPS SCREEN'S POPUP — every dialog the page opens (Tambah / Ubah Aplikasi, Unggah Versi, Riwayat Versi) in ONE
// shape: on a desktop a centred dialog the size and place of the row menu's other edits (RowTagsPopup's, ConfirmDialog's
// Chakra Dialog), on a phone a bottom sheet (the-phone-opens-its-panels-from-the-bottom). Mounted beside the rows, never
// inside one. The header keeps clear of the × (`pe`), so a long title — Riwayat Versi · <app> — wraps before it.
//
// ⚠ IT NEVER GROWS PAST THE WINDOW (the-app-dialog-scrolls-inside-its-box). Tambah / Ubah Aplikasi carries the icon
// picker and the Cara pakai editor — about 964 px — so on a 1366 × 768 laptop it started at the top edge and its button
// sat below the window. `scrollBehavior="inside"`: the box is the window less the dialog's margins, the header (title + ×)
// and the footer (ready line · the save) stay in view, only the body scrolls. A dialog shorter than the window — Unggah
// Versi — looks as before. The phone's bottom sheet already scrolls inside (`maxH 90dvh`).
//
// Test ids: <testId> (-close), <testId>-body (the part that scrolls), <testId>-footer.

export function AppsPopup({
  open,
  onOpenChange,
  title,
  phone,
  testId,
  size = "md",
  footer,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  /** The phone shell: a bottom sheet. */
  phone: boolean;
  /** The dialog / sheet; its × is `<testId>-close`. */
  testId: string;
  size?: "md" | "lg";
  footer?: ReactNode;
  children: ReactNode;
}) {
  if (phone) {
    return (
      <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="bottom" lazyMount unmountOnExit>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" maxH="90dvh" data-testid={testId}>
              <Drawer.Header pe="12">
                <Drawer.Title>{title}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" data-testid={`${testId}-close`} />
              </Drawer.CloseTrigger>
              <Drawer.Body data-testid={`${testId}-body`}>{children}</Drawer.Body>
              {footer && <Drawer.Footer data-testid={`${testId}-footer`}>{footer}</Drawer.Footer>}
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    );
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => onOpenChange(e.open)}
      size={size}
      scrollBehavior="inside"
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content data-testid={testId}>
            <Dialog.Header pe="12">
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body data-testid={`${testId}-body`}>{children}</Dialog.Body>
            {footer && <Dialog.Footer data-testid={`${testId}-footer`}>{footer}</Dialog.Footer>}
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" data-testid={`${testId}-close`} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
