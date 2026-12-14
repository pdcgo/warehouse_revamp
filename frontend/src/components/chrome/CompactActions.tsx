import type { ElementType, ReactNode } from "react";
import { HStack, Icon, IconButton, Menu, Portal } from "@chakra-ui/react";
import { MoreHorizontal } from "lucide-react";

import { useClosingMenuLetsGoOfTheFocus } from "./RowMenu";

export const description =
  "A page header's actions on a phone: each one an ICON (its name the button's label), and past two, one ⋯ menu holding all of them with their names. The page's committing action is the brand fill, a destructive one red; a ⚠ mark sits beside its icon, or at the end of its menu line. The desktop keeps its labelled buttons, at most three (`HeaderActions` draws both from one list) — this is the phone's drawing of the same actions.";

/** How many icons a phone header holds before the actions fold into ⋯. */
export const COMPACT_LIMIT = 2;

export interface CompactAction {
  /** Stable key, and the menu item's value. */
  id: string;
  /** The action's name — the icon's label (spoken, and shown on a long press), the menu line's text. */
  label: string;
  icon: ElementType;
  onClick?: () => void;
  /** The page's one committing action ("New Order") — the brand fill. */
  primary?: boolean;
  /** Destructive ("Delete") — red. */
  danger?: boolean;
  /** A ⚠ mark (`NotImplemented`) — beside the icon, or at the end of the menu line. */
  mark?: ReactNode;
  /** The test id the desktop button carries, so a test finds the action on both. */
  testId?: string;
  disabled?: boolean;
  /** Running (an export under way) — the desktop button spins with its label; an icon or a menu line is off meanwhile. */
  loading?: boolean;
  /**
   * ALWAYS ITS OWN ICON, even past two: the rest fold behind ⋯ beside it. An exception a page's decision grants to the
   * action its people take on almost every visit (the warehouse list's Scan Label, `scan-label-stays-an-icon-on-a-phone`).
   */
  pinned?: boolean;
  /**
   * One of the TWO a desktop header keeps as labelled buttons when it has more than three (`HeaderActions`,
   * `a-desktop-header-shows-three-actions`). The page says which two; with none said, the first two are kept.
   */
  important?: boolean;
}

/**
 * THE ⋯ MENU — the folded actions, each its icon and its name, a destructive one red, a ⚠ mark at the end of its line.
 * Shared by both drawings of a header: the phone's (past two) and the desktop's (past three). Closing, it lets go of the
 * focus, so a dialog an action opens gives it back to the ⋯ (`useClosingMenuLetsGoOfTheFocus`, #246).
 */
export function ActionsMenu({
  items,
  menuLabel,
  menuTestId,
}: {
  items: CompactAction[];
  menuLabel: string;
  menuTestId?: string;
}) {
  const letGo = useClosingMenuLetsGoOfTheFocus();

  return (
    <Menu.Root positioning={{ placement: "bottom-end" }} onOpenChange={letGo.onOpenChange}>
      <Menu.Trigger asChild>
        <IconButton size="sm" variant="outline" colorPalette="gray" aria-label={menuLabel} flexShrink={0} data-testid={menuTestId}>
          <Icon as={MoreHorizontal} boxSize="4" />
        </IconButton>
      </Menu.Trigger>
      <Portal>
        <Menu.Positioner>
          <Menu.Content ref={letGo.contentRef}>
            {items.map((action) => {
              const off = action.disabled || action.loading;
              return (
                <Menu.Item
                  key={action.id}
                  value={action.id}
                  color={action.danger ? "fg.error" : undefined}
                  disabled={off}
                  data-testid={action.testId}
                  // A disabled item's DOM click still fires — the menu only skips SELECTING it — so it gets no handler.
                  onClick={off ? undefined : action.onClick}
                >
                  <Icon as={action.icon} boxSize="4" />
                  {action.label}
                  {action.mark}
                </Menu.Item>
              );
            })}
          </Menu.Content>
        </Menu.Positioner>
      </Portal>
    </Menu.Root>
  );
}

// A PHONE'S HEADER ACTIONS ARE ICONS, AND PAST TWO THEY FOLD (owner: *"di mobile, action di atas itu sangat memakan
// tempat … munculkan icon saja sesuai actionnya dan jika lebih dari dua di situ pakai elipsis"*,
// `a-phone-header-action-is-an-icon`):
//
//   one or two                         three or more
//   Akun Keuangan        [⬇] [＋]      Pesanan                     [⋯]
//                                                                   ├ ⬇  Ekspor ⚠1
//                                                                   ├ ⬆  Impor ⚠2
//                                                                   └ ＋ Pesanan Baru
//
// A labelled button was what wrapped a phone header onto rows of its own. Two icons stay on the title's row and are
// still one tap; a third would crowd the title, so all of them go behind ⋯ with their names — never two icons and a
// menu of one. A PINNED action is the one exception: past two it stays its icon and only the others fold.
export function CompactActions({
  actions,
  menuLabel,
  menuTestId,
}: {
  /** In reading order; a falsy entry (an action this person may not take) is left out. */
  actions: (CompactAction | false | null | undefined)[];
  /** The ⋯ button's label, said aloud — "Actions". */
  menuLabel: string;
  menuTestId?: string;
}) {
  const shown = actions.filter((action): action is CompactAction => Boolean(action));
  if (shown.length === 0) return null;

  const iconOf = (action: CompactAction) => (
    <HStack key={action.id} gap="0.5">
      <IconButton
        size="sm"
        variant={action.primary ? "solid" : "outline"}
        colorPalette={action.primary ? "brand" : action.danger ? "error" : "gray"}
        aria-label={action.label}
        title={action.label}
        disabled={action.disabled || action.loading}
        data-testid={action.testId}
        onClick={action.onClick}
      >
        <Icon as={action.icon} boxSize="4" />
      </IconButton>
      {action.mark}
    </HStack>
  );

  const menuOf = (items: CompactAction[]) => <ActionsMenu items={items} menuLabel={menuLabel} menuTestId={menuTestId} />;

  if (shown.length <= COMPACT_LIMIT) {
    return (
      <HStack gap="1.5" flexShrink={0}>
        {shown.map(iconOf)}
      </HStack>
    );
  }

  // Past two: a pinned action keeps its icon and only the others fold; with none pinned, all of them fold.
  const pinned = shown.filter((action) => action.pinned);
  const folded = shown.filter((action) => !action.pinned);
  if (pinned.length === 0) return menuOf(folded);
  return (
    <HStack gap="1.5" flexShrink={0}>
      {pinned.map(iconOf)}
      {folded.length > 0 && menuOf(folded)}
    </HStack>
  );
}
