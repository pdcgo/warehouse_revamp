import { useRef } from "react";
import type { MouseEvent, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Button, CloseButton, Dialog, Drawer, Portal, Spacer, chakra } from "@chakra-ui/react";

export const description =
  "A list row's TAG POPUP (ubah-tag-is-in-every-tagged-lists-row-menu): what the row menu's *Ubah Tag* opens, holding the domain's own Tag box. On a desktop a dialog the size and place of the menu's other edits (*Ubah Ongkir*: centred across, from the top, `md` wide) over a backdrop — titled, with × and *Selesai*; Esc, ×, *Selesai* or the backdrop closes it and the focus goes back to the row's ⋯. On a phone a bottom sheet with *Selesai*. A click anywhere in it never reaches the row (which opens the record).";

// ONE ROW-TAG SHELL FOR EVERY TAGGED LIST (backlog #233, ubah-tag-is-in-every-tagged-lists-row-menu). Moved out of the
// custom-shipment lists' CustomShipmentRowTags (#202 → #207 → #230 — the owner: *"edit tag use popup, not like tooltip"*),
// which now draw it unchanged; the order lists (Pesanan, the warehouse's order list) open OrderTagsBox in it, and the
// restock (#234) and product (#235) lists come next. It is only the frame — the box inside (`children`) is the domain's:
//
//   desktop row    ⋯ → Ubah Tag → a DIALOG, as the menu's Ubah Ongkir opens its own: its size and place, a backdrop,
//                  the title, ×, Selesai; Esc or a click on the backdrop closes it too; the focus starts in the box's
//                  first input (the add box) and goes back to the row's ⋯ when it closes
//   phone block    ⋯ → Ubah Tag → a BOTTOM SHEET (the Filter sheet's Drawer — a-phone-edits-the-note-in-a-sheet), the box
//                  at full width, room under it for the add list, Selesai to close
//
// A click anywhere in it (portalled, yet inside the row in React's tree when the row mounts it — its backdrop too) stops
// at the shell's own `display: contents` span, so it never reaches the row's click, which opens the record.

/** The popup's test ids — the dialog / sheet itself, its × and its *Selesai*. */
export interface RowTagsPopupTestIds {
  popup: string;
  close: string;
  done: string;
}

export interface RowTagsPopupProps {
  /** Open — the row's menu opens it (*Ubah Tag*); its ×, *Selesai*, Esc and the backdrop close it. */
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The title, naming the row — *Tag · #802*, *Tag · TK-88120411*. */
  title: ReactNode;
  /** The phone shell: a bottom sheet instead of the desktop's dialog. */
  phone: boolean;
  testIds: RowTagsPopupTestIds;
  /**
   * Where the focus goes once a DESKTOP dialog closes. Default: the ⋯ of the table row the popup is mounted in (the last
   * menu trigger in its `tr` — RowMenuDots), as the menu's other dialogs leave it. A list mounting the popup outside its
   * rows names the ⋯ itself.
   */
  returnFocus?: () => HTMLElement | null;
  /** The domain's Tag box (`compact`), on the row's record. */
  children: ReactNode;
}

const stop = (e: MouseEvent) => e.stopPropagation();

/** The row's ⋯ (RowMenuDots — the last menu trigger in the table row holding `inRow`), where the menu's dialogs give the focus back. */
export const rowDotsOf = (inRow: HTMLElement | null) =>
  [...(inRow?.closest("tr")?.querySelectorAll<HTMLElement>('[data-scope="menu"][data-part="trigger"]') ?? [])].at(-1) ?? null;

export function RowTagsPopup({ open, onOpenChange, title, phone, testIds, returnFocus, children }: RowTagsPopupProps) {
  const holder = useRef<HTMLSpanElement>(null);

  // `display: contents` — no box of its own in the cell or the block (no gap), yet a click in the portalled dialog or
  // sheet (its backdrop too) stops here and never reaches the row.
  return (
    <chakra.span ref={holder} display="contents" onClick={stop}>
      {phone ? (
        <RowTagsSheet open={open} onOpenChange={onOpenChange} title={title} testIds={testIds}>
          {children}
        </RowTagsSheet>
      ) : (
        <RowTagsDialog
          open={open}
          onOpenChange={onOpenChange}
          title={title}
          testIds={testIds}
          returnFocus={returnFocus ?? (() => rowDotsOf(holder.current))}
        >
          {children}
        </RowTagsDialog>
      )}
    </chakra.span>
  );
}

type PartProps = Omit<RowTagsPopupProps, "phone" | "returnFocus">;

/**
 * A DESKTOP ROW: a dialog — the size and place of the row menu's Ubah Ongkir (ConfirmDialog's Chakra Dialog: centred
 * across, from the top, `md` wide) — its focus in the box's first input (the add box). A box's add list is portalled
 * above the dialog, so it opens whole under the add box and is never cut by the dialog. Closing (×, Selesai, Esc, the
 * backdrop) gives the focus back to the row's ⋯, as the menu's Ubah Ongkir does — named, since the menu item that opened
 * it is gone by then.
 */
function RowTagsDialog({ open, onOpenChange, title, testIds, returnFocus, children }: PartProps & { returnFocus: () => HTMLElement | null }) {
  const { t } = useTranslation();
  const content = useRef<HTMLDivElement>(null);

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(e) => onOpenChange(e.open)}
      initialFocusEl={() => content.current?.querySelector<HTMLInputElement>("input") ?? null}
      finalFocusEl={returnFocus}
      lazyMount
      unmountOnExit
    >
      <Portal>
        <Dialog.Backdrop />
        <Dialog.Positioner>
          <Dialog.Content ref={content} data-testid={testIds.popup}>
            <Dialog.Header>
              <Dialog.Title>{title}</Dialog.Title>
            </Dialog.Header>
            <Dialog.Body>{children}</Dialog.Body>
            <Dialog.Footer>
              <Button colorPalette="brand" data-testid={testIds.done} onClick={() => onOpenChange(false)}>
                {t("common.done")}
              </Button>
            </Dialog.Footer>
            <Dialog.CloseTrigger asChild>
              <CloseButton size="sm" data-testid={testIds.close} />
            </Dialog.CloseTrigger>
          </Dialog.Content>
        </Dialog.Positioner>
      </Portal>
    </Dialog.Root>
  );
}

/** A PHONE BLOCK: a bottom sheet, as the list's Filter sheet — the box at full width, Selesai to close. */
function RowTagsSheet({ open, onOpenChange, title, testIds, children }: PartProps) {
  const { t } = useTranslation();

  return (
    <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="bottom" lazyMount unmountOnExit>
      <Portal>
        <Drawer.Backdrop />
        <Drawer.Positioner>
          <Drawer.Content roundedTop="l3" data-testid={testIds.popup}>
            <Drawer.Header>
              <Drawer.Title>{title}</Drawer.Title>
            </Drawer.Header>
            <Drawer.CloseTrigger asChild>
              <CloseButton size="sm" data-testid={testIds.close} />
            </Drawer.CloseTrigger>
            {/* Room under the add box, so its list opens downward instead of over the chips. */}
            <Drawer.Body minH="20rem">{children}</Drawer.Body>
            <Drawer.Footer>
              <Spacer />
              <Button colorPalette="brand" data-testid={testIds.done} onClick={() => onOpenChange(false)}>
                {t("common.done")}
              </Button>
            </Drawer.Footer>
          </Drawer.Content>
        </Drawer.Positioner>
      </Portal>
    </Drawer.Root>
  );
}
