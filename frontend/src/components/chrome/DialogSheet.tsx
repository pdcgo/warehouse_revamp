import type { ReactNode } from "react";
import { CloseButton, Dialog, Drawer, Portal, type HTMLChakraProps } from "@chakra-ui/react";

export const description =
  "A picker's frame — a dialog in the middle on a desktop, a drawer from the bottom on a phone (a-phones-dialog-is-a-drawer). " +
  "One body and one foot, framed either way: the same title, the same × at the top, a fixed height on both so a search or " +
  "a page turn never moves the foot. The drawer's foot clears the phone's home bar.";

export interface DialogSheetProps {
  /** A drawer from the bottom — on a phone. A dialog otherwise. */
  sheet: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** What opens it — omit for one opened by state alone. */
  trigger?: ReactNode;
  triggerTestId?: string;
  title: ReactNode;
  /** The dialog's width. */
  size?: "sm" | "md" | "lg" | "xl";
  /** A width between Chakra's sizes. */
  maxW?: string;
  /** The dialog's height — `min(88dvh, 48rem)` for a picker; omit to fit its content. */
  height?: string;
  /** The drawer's height — 88% of the screen for a picker; omit to fit its content (up to 90%). */
  sheetHeight?: string;
  body: ReactNode;
  bodyProps?: HTMLChakraProps<"div">;
  bodyTestId?: string;
  footer?: ReactNode;
  footerProps?: HTMLChakraProps<"div">;
  /** Anything else inside its content — a second window it opens. */
  children?: ReactNode;
  contentTestId?: string;
  /** The field that has the focus on opening — for a body that is scanned into. */
  initialFocusEl?: () => HTMLElement | null;
  /** `false` where typing would be thrown away by a stray click outside. */
  closeOnInteractOutside?: boolean;
}

// A DIALOG ON A DESKTOP, A DRAWER ON A PHONE (owner, 2026-12-22, on the restock form's pickers):
//
//   desktop                          phone
//   ┌ Title ─────────────── × ┐
//   │ body                    │      ─────────────────────────
//   │                         │      Title                   ×
//   └──────────── foot ───────┘      body
//                                    foot
//                                    ▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔▔  the screen's foot
export function DialogSheet({
  sheet,
  open,
  onOpenChange,
  trigger,
  triggerTestId,
  title,
  size,
  maxW,
  height,
  sheetHeight,
  body,
  bodyProps,
  bodyTestId,
  footer,
  footerProps,
  children,
  contentTestId,
  initialFocusEl,
  closeOnInteractOutside,
}: DialogSheetProps) {
  if (sheet) {
    return (
      <Drawer.Root
        open={open}
        onOpenChange={(e) => onOpenChange(e.open)}
        placement="bottom"
        initialFocusEl={initialFocusEl}
        closeOnInteractOutside={closeOnInteractOutside}
      >
        {trigger && (
          <Drawer.Trigger asChild data-testid={triggerTestId}>
            {trigger}
          </Drawer.Trigger>
        )}
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content roundedTop="l3" h={sheetHeight} maxH="90dvh" data-testid={contentTestId}>
              <Drawer.Header>
                <Drawer.Title>{title}</Drawer.Title>
              </Drawer.Header>
              <Drawer.Body {...bodyProps} data-testid={bodyTestId}>
                {body}
              </Drawer.Body>
              {footer && (
                <Drawer.Footer pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))" {...footerProps}>
                  {footer}
                </Drawer.Footer>
              )}
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              {children}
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
      initialFocusEl={initialFocusEl}
      closeOnInteractOutside={closeOnInteractOutside}
    >
      {trigger && (
        <Dialog.Trigger asChild data-testid={triggerTestId}>
          {trigger}
        </Dialog.Trigger>
      )}
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content h={height} maxW={maxW} data-testid={contentTestId}>
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body {...bodyProps} data-testid={bodyTestId}>
              {body}
            </Dialog.Body>
            {footer && <Dialog.Footer {...footerProps}>{footer}</Dialog.Footer>}
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" />
            </Dialog.CloseTrigger>
            {children}
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}
