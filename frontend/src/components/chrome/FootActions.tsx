import { useRef, useState } from "react";
import { Button, CloseButton, Drawer, HStack, Icon, IconButton, Portal, Stack } from "@chakra-ui/react";
import { MoreHorizontal } from "lucide-react";

import type { CompactAction } from "./CompactActions";
import { PhoneFoot } from "./PhoneFoot";
import { handTheFocusToTheDots } from "./RowMenu";

export const description =
  "A phone detail page's actions, at the foot of the screen (a-phone-pages-main-act-is-the-big-button-at-the-foot): " +
  "the MAIN one — the `primary` action, or the only one — a big button across the screen; a second one its icon " +
  "beside it; past two, the others behind a ⋯ that opens a drawer from the bottom. The tab bar is gone while it is " +
  "there (PhoneFoot). A destructive act that is alone there is outlined, not filled; `outlined` draws the big button " +
  "so on a page whose acts are occasional, not its next step. Takes the list a header's " +
  "CompactActions takes.";

// ONE BIG BUTTON, AND THE REST SMALL:
//
//   one            [          ▣ Terima           ]
//   two            [🖨] [       ▣ Terima          ]
//   three or more  [⋯] [       ▣ Terima          ]      ⋯ → a drawer naming each of the others
export function FootActions({
  actions,
  menuLabel,
  menuTestId,
  testId,
  outlined = false,
}: {
  /** In reading order; a falsy entry (an action this person may not take) is left out. */
  actions: (CompactAction | false | null | undefined)[];
  /** The ⋯ button's label, said aloud, and the drawer's title. */
  menuLabel: string;
  menuTestId?: string;
  testId?: string;
  /** The big button bordered in gray, not filled — a page that is read, its act an occasional one (a batch's Sesuaikan). */
  outlined?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const dots = useRef<HTMLButtonElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const shown = actions.filter((action): action is CompactAction => Boolean(action));
  if (shown.length === 0) return null;

  const main = shown.find((action) => action.primary) ?? shown[0]!;
  const others = shown.filter((action) => action !== main);
  const off = (action: CompactAction) => action.disabled || action.loading;

  return (
    <PhoneFoot testId={testId}>
      <HStack gap="2">
        {others.length === 1 && (
          <HStack gap="0.5" flexShrink={0}>
            <IconButton
              size="md"
              variant="outline"
              colorPalette={others[0]!.danger ? "error" : "gray"}
              aria-label={others[0]!.label}
              title={others[0]!.label}
              disabled={off(others[0]!)}
              data-testid={others[0]!.testId}
              onClick={others[0]!.onClick}
            >
              <Icon as={others[0]!.icon} boxSize="5" />
            </IconButton>
            {others[0]!.mark}
          </HStack>
        )}
        {others.length > 1 && (
          <IconButton
            ref={dots}
            size="md"
            variant="outline"
            colorPalette="gray"
            aria-label={menuLabel}
            flexShrink={0}
            data-testid={menuTestId}
            onClick={() => setOpen(true)}
          >
            <Icon as={MoreHorizontal} boxSize="5" />
          </IconButton>
        )}
        <Button
          flex="1"
          minW="0"
          size="md"
          // The page's one act in the main tone even where the list marks none. A DESTRUCTIVE one — a cancel left alone — is
          // outlined, never a full red bar where the thumb rests.
          variant={main.danger || outlined ? "outline" : "solid"}
          colorPalette={main.danger ? "error" : outlined ? "gray" : "brand"}
          disabled={main.disabled}
          loading={main.loading}
          data-testid={main.testId}
          onClick={main.onClick}
        >
          <Icon as={main.icon} boxSize="4" />
          {main.label}
          {main.mark}
        </Button>
      </HStack>

      {/* THE OTHERS, NAMED — a drawer from the bottom (a-phones-dialog-is-a-drawer); a pick closes it, then acts. */}
      <Drawer.Root open={open} onOpenChange={(e) => setOpen(e.open)} placement="bottom" lazyMount unmountOnExit>
        <Portal>
          <Drawer.Backdrop />
          <Drawer.Positioner>
            <Drawer.Content ref={sheet} roundedTop="l3" maxH="90dvh" data-testid={menuTestId ? `${menuTestId}-sheet` : undefined}>
              <Drawer.Header>
                <Drawer.Title>{menuLabel}</Drawer.Title>
              </Drawer.Header>
              <Drawer.CloseTrigger asChild>
                <CloseButton size="sm" />
              </Drawer.CloseTrigger>
              <Drawer.Body pb="calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))">
                <Stack gap="2">
                  {others.map((action) => (
                    <Button
                      key={action.id}
                      size="md"
                      variant="outline"
                      colorPalette={action.danger ? "error" : "gray"}
                      justifyContent="flex-start"
                      disabled={off(action)}
                      data-testid={action.testId}
                      onClick={() => {
                        setOpen(false);
                        // The ⋯ takes the focus before the act's dialog records where it came from.
                        queueMicrotask(() => handTheFocusToTheDots(dots.current, sheet.current));
                        action.onClick?.();
                      }}
                    >
                      <Icon as={action.icon} boxSize="4" />
                      {action.label}
                      {action.mark}
                    </Button>
                  ))}
                </Stack>
              </Drawer.Body>
            </Drawer.Content>
          </Drawer.Positioner>
        </Portal>
      </Drawer.Root>
    </PhoneFoot>
  );
}
