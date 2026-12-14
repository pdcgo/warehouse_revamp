import type { ReactElement } from "react";
import { Portal, Tooltip } from "@chakra-ui/react";

export const description =
  "An icon's words on hover, in Chakra's tooltip — never the browser's own `title` box, which waits a second, looks different in every browser and cannot be styled. Wraps ONE element (the icon) as the trigger; the words are its tooltip, and the icon keeps its own `aria-label` for a screen reader. Portalled, so a row that clips its overflow does not cut it.";

/**
 * AN ICON'S WORDS, IN CHAKRA'S TOOLTIP (owner: *"tooltip icon pakai chakra"*) — the print page's AWB row (the label, the
 * reprint, the printed check) was the first to use it; every icon that says something on hover goes through it. The child
 * is the trigger, as it is: give it its `aria-label` — the tooltip is for the eye, the label for the screen reader.
 */
export function IconHint({ hint, children, testId }: { hint: string; children: ReactElement; testId?: string }) {
  return (
    <Tooltip.Root openDelay={150} closeDelay={80}>
      <Tooltip.Trigger asChild>{children}</Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content maxW="xs" data-testid={testId}>
            {hint}
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}
