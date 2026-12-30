import { Fragment, createContext, useCallback, useContext, useRef, useState } from "react";
import type { ElementType, MouseEvent, ReactElement, ReactNode, Ref, RefObject } from "react";
import { Button, CloseButton, Drawer, Icon, IconButton, Menu, Portal, Separator, Stack, chakra } from "@chakra-ui/react";
import { MoreHorizontal } from "lucide-react";

export const description =
  "A list row's NOT-crucial actions (a-rows-crucial-actions-sit-at-its-right-the-rest-open-on-right-click). On a desktop a ⋯ at the row's right end (`RowMenuDots`, in the row's last cell) opens the menu as a dropdown under it — its first line names the row, each item carries its icon, a risky one comes last, red, after a rule; an item may start a group of its own, a rule over it (`startsGroup`), and a risky one that is part of it stays in it, red (`keepsGroup`); a greyed one may say why, muted, after its label (`hint`). A right-click on the row is the browser's own. On a phone, a ⋯ on the block opens the same items as a bottom sheet. A row with no item draws no ⋯. The row's own click still opens the record; the ⋯ or a menu item never does.";

export interface RowMenuItem {
  /** Stable key — the menu item's value. */
  id: string;
  /** The item's name, Title Case (*Ubah Tag*). */
  label: string;
  /** A lucide icon — every item carries one. */
  icon: ElementType;
  /** The item's test id — the same on the desktop menu and the phone sheet, so a test finds it on both. */
  testId: string;
  /** Risky (Batalkan): red, after the others and a rule. */
  danger?: boolean;
  /** Risky, but one of its group's acts: red where it stands, with no rule of its own. */
  keepsGroup?: boolean;
  /** The first of another kind of act (what changes the status, after what does not): a rule over it. */
  startsGroup?: boolean;
  /** Drawn, but does nothing when picked. */
  disabled?: boolean;
  /**
   * Why a greyed item is greyed, said small and muted on the label's line, after it — *Arsipkan · hanya saat nol*, as the
   * accounts list has always drawn it (acceptance financial_account/account.md #27: *"only at zero" beside it*). Test id
   * `<testId>-hint`, on the desktop menu and the phone sheet alike.
   */
  hint?: string;
  onSelect: () => void;
}

/** The item's label, and its hint after it on the same line, at the item's end — the label alone when there is none. */
function ItemLabel({ item }: { item: RowMenuItem }) {
  if (!item.hint) return <>{item.label}</>;

  return (
    <>
      <chakra.span flex="1" textAlign="start">
        {item.label}
      </chakra.span>
      <chakra.span fontSize="xs" color="fg.muted" fontWeight="normal" data-testid={`${item.testId}-hint`}>
        {item.hint}
      </chakra.span>
    </>
  );
}

type MaybeItem = RowMenuItem | false | null | undefined;

/** The items in the menu's order — the plain ones as given (a risky one that keeps its group among them), then the risky ones (after a rule). */
export function rowMenuParts(items: MaybeItem[]): { plain: RowMenuItem[]; risky: RowMenuItem[] } {
  const shown = items.filter((item): item is RowMenuItem => Boolean(item));

  const last = (item: RowMenuItem) => Boolean(item.danger && !item.keepsGroup);

  return { plain: shown.filter((item) => !last(item)), risky: shown.filter(last) };
}

const stop = (e: MouseEvent) => e.stopPropagation();

/**
 * THE CLOSING SHEET HANDS THE FOCUS TO ITS ⋯ AT ONCE (#245) — so a dialog an item opens gives it back there.
 *
 * A dialog records, as it opens, what holds the focus a frame later (its focus trap starts in a `requestAnimationFrame`)
 * and returns the focus there once it closes. Picked from the sheet, that was the sheet's ITEM: the sheet's own trap gives
 * the focus back to the ⋯ only in a 0 ms timer after it lets go, and the dialog's frame came first (always under load),
 * so the dialog kept the item — unmounted with the sheet by the time the dialog closed, and the focus fell to the page
 * (`<body>`). Waiting for the sheet to hand it back is no cure: a loaded run holds frames and timers back (5 of 8 red).
 * So the moment an item is picked the ⋯ takes the focus itself, in the microtasks right after the pick — before any frame
 * — as soon as the closing sheet's trap and its `inert` over the page have let go (the sheet's machine does that in a
 * microtask too, so a try it bounces is retried in the next one). A focus something else took meanwhile (a dialog's own
 * field) is left where it is, as is a ⋯ that has gone (the item left the page). A phone page's foot (FootActions) does
 * the same for its own ⋯.
 */
export function handTheFocusToTheDots(dots: HTMLElement | null, sheet: HTMLElement | null, tries = 10) {
  if (!dots?.isConnected) return;
  const at = document.activeElement;
  if (at !== null && at !== document.body && !sheet?.contains(at)) return;
  dots.focus({ preventScroll: true });
  if (document.activeElement !== dots && tries > 0) queueMicrotask(() => handTheFocusToTheDots(dots, sheet, tries - 1));
}

/** Set by a RowMenu that has items: its ⋯ may draw. */
const RowMenuDotsContext = createContext(false);

/**
 * A CLOSING MENU NEVER TAKES THE FOCUS BACK (#240) — so a dialog an item opens gives the focus back to the menu's ⋯.
 *
 * A dialog (ConfirmDialog, RowTagsPopup, any Chakra `Dialog`) returns the focus, once it closes, to whatever held it as
 * its focus trap started — a frame after it opened. Picked from a menu, that should be the ⋯: the menu hands the focus
 * there as it closes (zag's `focusTrigger`, a microtask). But the menu also queues a refocus of ITSELF each time the
 * pointer moves over an item (zag's `focusMenu`, a frame later); a pick in the same frame as the last move lets that run
 * AFTER the hand-over, so the focus went back into the closing menu, the dialog recorded the menu, and on close — the
 * menu long gone — the focus fell to the page (`<body>`; the custom-shipment *Ubah Ongkir* probe: ~15 opens of 18).
 * So the moment the menu closes (a pick, Esc, a click outside), its content is made `inert`: the queued refocus then
 * finds nothing to focus, the ⋯ keeps the focus, and every dialog's own return takes it back there — no dialog needs a
 * `finalFocusEl` for it. Reopened before its exit animation ends (the same element), the content is live again. (The
 * phone's sheet, `RowMenuButton`, is another race, closed there: `handTheFocusToTheDots`, #245.)
 *
 * Spread `onOpenChange` on the `Menu.Root` and put `contentRef` on its `Menu.Content` — RowMenu does; a page's own ⋯ menu
 * whose items open a dialog does the same.
 */
export function useClosingMenuLetsGoOfTheFocus(): {
  contentRef: RefObject<HTMLDivElement>;
  onOpenChange: (details: { open: boolean }) => void;
} {
  const contentRef = useRef<HTMLDivElement>(null);
  const onOpenChange = useCallback(({ open }: { open: boolean }) => {
    contentRef.current?.toggleAttribute("inert", !open);
  }, []);

  return { contentRef, onOpenChange };
}

/**
 * `useClosingMenuLetsGoOfTheFocus` for a ⋯ menu drawn in a LOOP — a row's own menu inside a `.map` — where no hook can be
 * called per row: draws `children` with the hook's two props, one set per menu.
 */
export function ClosingMenuLetsGoOfTheFocus({ children }: { children: (letGo: ReturnType<typeof useClosingMenuLetsGoOfTheFocus>) => ReactElement }) {
  return children(useClosingMenuLetsGoOfTheFocus());
}

/**
 * THE DESKTOP: holds ONE row's menu. The row itself is untouched — its own click opens the record and a right-click on it
 * is the browser's own; the menu opens from the ⋯ the caller puts in the row's last cell (`RowMenuDots`), as a dropdown
 * under it. With no item there is no menu and no ⋯. The menu is portalled and mounted beside the row, not inside it, so
 * a click on an item never reaches the row's own click.
 */
export function RowMenu({
  title,
  items,
  testId,
  onOpenChange,
  children,
}: {
  /** The menu's first line, naming the row — *Paket #802*. */
  title: ReactNode;
  /** In reading order; a falsy entry (an act this person may not take) is left out. */
  items: MaybeItem[];
  /** The menu's test id; its first line is `<testId>-title`. */
  testId: string;
  /** Told as the menu opens and closes — for a list that marks the row last acted on. */
  onOpenChange?: (open: boolean) => void;
  /** The row — drawn as it is; its last cell holds a `RowMenuDots`. */
  children: ReactElement;
}) {
  const letGo = useClosingMenuLetsGoOfTheFocus();
  const { plain, risky } = rowMenuParts(items);
  if (plain.length + risky.length === 0) return children;
  const all = [...plain, ...risky];

  const itemOf = (item: RowMenuItem) => (
    <Menu.Item
      key={item.id}
      value={item.id}
      color={item.danger ? "fg.error" : undefined}
      _highlighted={item.danger ? { bg: "bg.error", color: "fg.error" } : undefined}
      disabled={item.disabled}
      data-testid={item.testId}
    >
      <Icon as={item.icon} boxSize="4" />
      <ItemLabel item={item} />
    </Menu.Item>
  );

  return (
    <Menu.Root
      lazyMount
      unmountOnExit
      // Under the ⋯ at the row's right end, the right edges lined up.
      positioning={{ placement: "bottom-end" }}
      // Acted through the menu's own select: a disabled item's DOM click still fires, its select never does.
      onSelect={(e) => all.find((item) => item.id === e.value)?.onSelect()}
      // Closing, it lets go of the focus — a dialog an item opens gives it back to the ⋯ (#240).
      onOpenChange={(e) => {
        letGo.onOpenChange(e);
        onOpenChange?.(e.open);
      }}
    >
      <RowMenuDotsContext.Provider value>{children}</RowMenuDotsContext.Provider>
      <Portal>
        <Menu.Positioner>
          <Menu.Content ref={letGo.contentRef} minW="44" data-testid={testId}>
            <Menu.ItemGroup>
              <Menu.ItemGroupLabel fontSize="xs" color="fg.muted" data-testid={`${testId}-title`}>
                {title}
              </Menu.ItemGroupLabel>
              {plain.map((item, i) => (
                <Fragment key={item.id}>
                  {item.startsGroup && i > 0 && <Menu.Separator data-testid={`${testId}-group-rule`} />}
                  {itemOf(item)}
                </Fragment>
              ))}
            </Menu.ItemGroup>
            {risky.length > 0 && plain.length > 0 && <Menu.Separator data-testid={`${testId}-rule`} />}
            {risky.map(itemOf)}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

/**
 * THE DESKTOP ROW'S ⋯ — put it in the row's last cell, inside its `RowMenu`: it opens the row's menu as a dropdown under
 * itself. Drawn only when the row has an item (outside a RowMenu with items it draws nothing). A click on it never
 * reaches the row.
 */
export function RowMenuDots({
  label,
  testId,
}: {
  /** The ⋯'s name, said aloud — *Order actions*. */
  label: string;
  /** The ⋯'s test id. */
  testId: string;
}) {
  const hasItems = useContext(RowMenuDotsContext);
  if (!hasItems) return null;

  return (
    <chakra.span display="inline-flex" flexShrink={0} onClick={stop}>
      <Menu.Trigger asChild>
        <IconButton size="xs" variant="ghost" aria-label={label} title={label} data-testid={testId}>
          <Icon as={MoreHorizontal} boxSize="4" />
        </IconButton>
      </Menu.Trigger>
    </chakra.span>
  );
}

/**
 * THE PHONE: the block's ⋯, opening the same items as a bottom sheet (the-phone-opens-its-panels-from-the-bottom). Nothing
 * is drawn when there is no item. A tap on the ⋯ or in the sheet never reaches the block's own tap.
 */
export function RowMenuButton({
  title,
  items,
  label,
  testId,
  menuTestId,
}: {
  /** The sheet's title, naming the row — *Paket #802*. */
  title: ReactNode;
  items: MaybeItem[];
  /** The ⋯'s name, said aloud — *Parcel actions*. */
  label: string;
  /** The ⋯'s test id. */
  testId: string;
  /** The sheet's test id (the desktop menu's, so a test reads one name); its title is `<menuTestId>-title`. */
  menuTestId: string;
}) {
  const [open, setOpen] = useState(false);
  const dots = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const { plain, risky } = rowMenuParts(items);
  if (plain.length + risky.length === 0) return null;

  return (
    <chakra.span display="inline-flex" flexShrink={0} onClick={stop}>
      <IconButton ref={dots} size="xs" variant="ghost" aria-label={label} title={label} data-testid={testId} onClick={() => setOpen(true)}>
        <Icon as={MoreHorizontal} boxSize="4" />
      </IconButton>
      <RowMenuSheet
        title={title}
        items={items}
        open={open}
        onOpenChange={setOpen}
        menuTestId={menuTestId}
        sheetRef={sheet}
        // The ⋯ takes the focus before the item's dialog records where it came from (#245) — the item itself acts now.
        onPicked={() => queueMicrotask(() => handTheFocusToTheDots(dots.current, sheet.current))}
      />
    </chakra.span>
  );
}

/**
 * THE SHEET ALONE — a row's items from the bottom, opened by whoever holds `open`: the block's ⋯ (RowMenuButton), or a
 * block that opens it when it is HELD and draws no ⋯. Mount it BESIDE the block, or stop its clicks: it is portalled, and
 * a click in it still bubbles to the block it was written in.
 */
export function RowMenuSheet({
  title,
  items,
  open,
  onOpenChange,
  menuTestId,
  sheetRef,
  onPicked,
}: {
  title: ReactNode;
  items: MaybeItem[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The sheet's test id; its title is `<menuTestId>-title`. */
  menuTestId: string;
  sheetRef?: Ref<HTMLDivElement>;
  /** Right after an item is picked and the sheet told to close, before the item acts. */
  onPicked?: () => void;
}) {
  const { plain, risky } = rowMenuParts(items);
  if (plain.length + risky.length === 0) return null;

  function pick(item: RowMenuItem) {
    if (item.disabled) return;
    onOpenChange(false);
    onPicked?.();
    item.onSelect();
  }

  const itemOf = (item: RowMenuItem) => (
    <Button
      key={item.id}
      variant="ghost"
      colorPalette={item.danger ? "error" : "gray"}
      color={item.danger ? "fg.error" : undefined}
      justifyContent="flex-start"
      w="full"
      h="11"
      px="2"
      disabled={item.disabled}
      data-testid={item.testId}
      onClick={() => pick(item)}
    >
      <Icon as={item.icon} boxSize="4" />
      <ItemLabel item={item} />
    </Button>
  );

  return (
    <chakra.span display="contents" onClick={stop}>
      <Drawer.Root open={open} onOpenChange={(e) => onOpenChange(e.open)} placement="bottom" lazyMount unmountOnExit>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content ref={sheetRef} roundedTop="l3" data-testid={menuTestId}>
              <Drawer.Header>
                <Drawer.Title data-testid={`${menuTestId}-title`}>{title}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body pt="0">
                <Stack gap="0">
                  {plain.map((item, i) => (
                    <Fragment key={item.id}>
                      {item.startsGroup && i > 0 && <Separator my="2" data-testid={`${menuTestId}-group-rule`} />}
                      {itemOf(item)}
                    </Fragment>
                  ))}
                  {risky.length > 0 && plain.length > 0 && <Separator my="2" data-testid={`${menuTestId}-rule`} />}
                  {risky.map(itemOf)}
                </Stack>
              </Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </chakra.span>
  );
}
