import { Dialog, Drawer, type HTMLChakraProps } from "@chakra-ui/react";

import { useIsMobile } from "../../layouts/shell";

/**
 * A DIALOG'S PARTS, A DRAWER'S ON A PHONE (a-phones-dialog-is-a-drawer) — for a dialog DialogSheet cannot hold: something
 * between its title and its body, a foot that belongs to a body of its own. Anything plainer is DialogSheet's.
 *
 *   const { Frame, sheet, content, footer } = useSheetFrame();
 *
 *   <Frame.Root placement={sheet ? "bottom" : "center"} size={sheet ? undefined : "xl"} …>
 *     … <Frame.Content {...(sheet ? content : { … })}> … <Frame.Footer {...footer}>
 *
 * `content` and `footer` are the drawer's look — nothing on a desktop: round at the top, never over 90% of the screen, and
 * the foot's buttons sharing its width over the home bar. `full` makes it the whole screen, for a list worked through —
 * one scanned into, one to pick.
 */
export function useSheetFrame({ full = false }: { full?: boolean } = {}) {
  const sheet = useIsMobile();
  const content: HTMLChakraProps<"div"> = !sheet
    ? {}
    : full
      ? { rounded: "0", h: "100dvh", maxH: "100dvh", pt: "env(safe-area-inset-top)" }
      : { roundedTop: "l3", maxH: "90dvh" };
  const footer: HTMLChakraProps<"div"> = sheet
    ? { pb: "calc(env(safe-area-inset-bottom) + var(--chakra-spacing-4))", css: { "& > button": { flex: "1", minWidth: "0" } } }
    : {};

  // Chakra builds both on the same dialog, part for part; only their recipes differ.
  return { sheet, Frame: (sheet ? Drawer : Dialog) as unknown as typeof Dialog, content, footer };
}
