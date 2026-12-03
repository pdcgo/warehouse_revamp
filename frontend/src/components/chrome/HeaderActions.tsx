import { Button, HStack, Icon } from "@chakra-ui/react";

import { useIsMobile } from "../../layouts/shell";
import { ActionsMenu, CompactActions, type CompactAction } from "./CompactActions";

export const description =
  "A page header's actions, from ONE list for both shells. On a desktop: labelled buttons, at most three; past three, the two marked `important` stay (the first two when none is marked) and the rest fold behind one ⋯ menu, each with its icon and its name. On a phone it is `CompactActions` — icons, and past two the ⋯. The page's committing action is the brand fill, a destructive one red, a running one spins.";

/** How many labelled buttons a desktop header holds before it folds. */
export const DESKTOP_LIMIT = 3;
/** How many stay labelled once it folds — the ⋯ takes the third place. */
export const DESKTOP_KEPT = 2;

// A DESKTOP HEADER SHOWS AT MOST THREE ACTIONS (owner: *"desktop action di atas maksimal 3, jika lebih buat ellipsis
// untuk buka action lainnya, kalau lebih dari 3 yang ditampilkan adalah 2 yang penting, sisanya di ellipsis"*,
// `a-desktop-header-shows-three-actions`):
//
//   three or fewer                           four or more
//   Pesanan   [Ekspor] [Pindai Resi] [＋]     Pesanan   [Pindai Resi] [Pindai Serah Kurir] [⋯]
//                                                                                         ├ ⬇ Ekspor
//                                                                                         └ ↩ Terima Retur
//
// Two buttons and a ⋯ fill the same three places, so the header never grows past three things whatever the page
// offers. Never three and a menu of one: past three it is two kept, and the menu holds at least two.
export function HeaderActions({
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
  const mobile = useIsMobile();
  if (mobile) return <CompactActions actions={actions} menuLabel={menuLabel} menuTestId={menuTestId} />;

  const shown = actions.filter((action): action is CompactAction => Boolean(action));
  if (shown.length === 0) return null;

  const kept = keptOnDesktop(shown);
  const folded = shown.filter((action) => !kept.includes(action));

  return (
    <HStack gap="2" flexShrink={0}>
      {kept.map((action) => (
        <HStack key={action.id} gap="0.5">
          <Button
            variant={action.primary ? "solid" : "outline"}
            colorPalette={action.primary ? "brand" : action.danger ? "error" : "gray"}
            disabled={action.disabled}
            loading={action.loading}
            loadingText={action.label}
            data-testid={action.testId}
            onClick={action.onClick}
          >
            <Icon as={action.icon} boxSize="4" />
            {action.label}
          </Button>
          {action.mark}
        </HStack>
      ))}
      {folded.length > 0 && <ActionsMenu items={folded} menuLabel={menuLabel} menuTestId={menuTestId} />}
    </HStack>
  );
}

/**
 * Which actions a desktop keeps as buttons — all of them up to three; past three the two marked important (topped up from
 * the front when fewer are marked), in the page's own reading order.
 */
function keptOnDesktop(shown: CompactAction[]): CompactAction[] {
  if (shown.length <= DESKTOP_LIMIT) return shown;

  const important = shown.filter((action) => action.important).slice(0, DESKTOP_KEPT);
  const others = shown.filter((action) => !important.includes(action)).slice(0, DESKTOP_KEPT - important.length);
  return shown.filter((action) => important.includes(action) || others.includes(action));
}
