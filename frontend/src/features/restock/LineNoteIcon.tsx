import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon, Popover, Portal, Text, Tooltip, chakra } from "@chakra-ui/react";
import { MessageSquareText } from "lucide-react";

// A LINE'S NOTE, AS AN ICON — at the end of the product, its words in the tooltip and in its name, so the product cell
// stays two lines (one-context-per-column-and-never-three-lines). A note is rare (a line added after arrival carries one),
// so a line without one shows nothing. Both restock pages draw it (the-restock-detail-follows-the-screen-rules,
// the-warehouse-restock-detail-follows-the-screen-rules).
//
// A CLICK OPENS IT, THE HOVER STILL SAYS IT (owner, 2026-12-16: *"catatan di produk klik popover, tooltipsnya tetap ada"*,
// a-line-notes-icon-opens-a-popover): the tooltip for a glance, a popover that stays — to read a long note through, to
// select it, and on a touch screen, which has no hover. One button is both triggers: the two share its id (Chakra's way of
// putting a tooltip on a popover's trigger), and the tooltip stays shut while the popover is open, so the words are never
// drawn twice.
//
//   💬 ← hover: [Catatan: tambah stok untuk promo]
//   💬 ← click: ┌ Catatan ─────────────────────┐
//               │ tambah stok untuk promo      │
//               └──────────────────────────────┘
export function LineNoteIcon({ note, productId }: { note: string; productId: bigint }) {
  const { t } = useTranslation();
  const text = t("restock.detail.lineNote", { note });
  const triggerId = useId();
  const [open, setOpen] = useState(false);
  const testId = `restock-detail-line-note-${productId}`;

  return (
    <Popover.Root
      ids={{ trigger: triggerId }}
      open={open}
      onOpenChange={(e) => setOpen(e.open)}
      positioning={{ placement: "bottom-end" }}
      lazyMount
      unmountOnExit
    >
      <Tooltip.Root ids={{ trigger: triggerId }} openDelay={150} closeDelay={80} disabled={open}>
        <Tooltip.Trigger asChild>
          <Popover.Trigger asChild>
            <chakra.button
              type="button"
              display="inline-flex"
              alignItems="center"
              flexShrink={0}
              color={open ? "brand.fg" : "fg.muted"}
              cursor="pointer"
              rounded="sm"
              _hover={{ color: "brand.fg" }}
              _focusVisible={{ outline: "2px solid", outlineColor: "brand.focusRing", outlineOffset: "2px" }}
              aria-label={text}
              data-testid={testId}
              // A row may open something of its own on a click; the note's popover is all this click means.
              onClick={(e) => e.stopPropagation()}
            >
              <Icon as={MessageSquareText} boxSize="4" />
            </chakra.button>
          </Popover.Trigger>
        </Tooltip.Trigger>
        <Portal>
          <Tooltip.Positioner>
            <Tooltip.Content maxW="xs" data-testid={`${testId}-text`}>
              {text}
            </Tooltip.Content>
          </Tooltip.Positioner>
        </Portal>
      </Tooltip.Root>

      <Portal>
        <Popover.Positioner>
          <Popover.Content maxW="xs" data-testid={`${testId}-popover`}>
            <Popover.Arrow />
            <Popover.Body p="3">
              <Text fontSize="xs" fontWeight="bold" color="fg.label" mb="1">
                {t("restock.detail.note")}
              </Text>
              <Text fontSize="sm" whiteSpace="pre-wrap" wordBreak="break-word" data-testid={`${testId}-popover-text`}>
                {note}
              </Text>
            </Popover.Body>
          </Popover.Content>
        </Popover.Positioner>
      </Portal>
    </Popover.Root>
  );
}
