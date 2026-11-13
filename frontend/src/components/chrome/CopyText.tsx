import { useEffect, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import { Highlight, Icon, Portal, Tooltip, chakra } from "@chakra-ui/react";
import { useTranslation } from "react-i18next";
import { Check, Copy, TriangleAlert } from "lucide-react";

import { writeClipboard } from "../../lib/clipboard";

// A VALUE SOMEBODY HAS TO PASTE SOMEWHERE ELSE (owner: *"resi dan orderid copyable"*).
//
// The two references on an order row are not read, they are CARRIED: the marketplace order id goes into
// the platform's own dashboard, and the resi goes into a courier's tracking page or a WhatsApp reply to
// a buyer. Both are long, both are alphanumeric, and retyping either is how the wrong parcel gets
// chased. Our `#id` is not one of these — it is quoted across a room, not pasted into another system.
//
// ⚠ IT STOPS THE ROW'S NAVIGATE. The row opens the order on click, so without `stopPropagation` copying
// a number would also leave the page — the copy would succeed and nobody would see it happen.
//
// ⚠ THE CONFIRMATION IS ON THE CONTROL, NOT A TOAST — and it only says "copied" when something WAS.
// This used Chakra's `Clipboard`, whose ✓ appears whether or not the browser accepted the write; inside
// Storybook's iframe the write was refused, the clipboard stayed empty, and the tick said otherwise
// (owner: *"copyable tidak copy?"*). `writeClipboard` waits for the outcome and falls back when the
// async API refuses, so the icon now shows ✓ on success and ⚠ on a real failure — and a failure leaves
// the text selectable, so it can still be copied by hand.
//
// ⚠ DESIGN-SYSTEM FURNITURE NOW — the order list, the order detail and the drafts screen all copy
// with it, so it moved out of `pages/orders/` and carries a story.
//
// A CAP FOR A VALUE THAT CAN RUN LONG (owner, on the restock list: *"resi kemungkinan bisa sangat panjang, jadi harus
// ada pembatasan tapi juga harus ada cara lihat fullnya"*). `maxW` cuts the shown text with an ellipsis, and a tooltip
// says the WHOLE value — only while it is cut, measured when the pointer or the focus arrives. The copy is always the
// whole value.
//
// THE SEARCHED PIECE IS MARKED (owner, on the restock list: *"huruf2 nya ada di kolom pencarian dia ter highlight"*).
// `highlight` marks every place the term sits in the shown value, case-blind — the same contains-match the list searched —
// in yellow and bold (owner: *"buat highlight nya bold"*).
export const description =
  "A value somebody has to paste somewhere else — a marketplace order id, a tracking number, an amount. Click copies it, and the icon says ✓ only when the browser accepted the write (⚠ when it refused, leaving the text selectable). It stops the click from reaching a clickable row, so copying never also navigates. With `maxW`, a long value is cut with an ellipsis and a tooltip shows it whole; the copy is always the whole value. With `highlight`, the searched piece is marked.";

export function CopyText({
  value,
  display,
  mono = false,
  fontSize,
  maxW,
  highlight,
  testId,
}: {
  /** What lands on the clipboard. */
  value: string;
  /**
   * What is SHOWN, when it differs from what is copied — an amount displays as "Rp 245.000" and
   * copies as "245000", because the paste goes into a sheet or a marketplace form that wants a number.
   */
  display?: ReactNode;
  /** A tracking number is read character by character, so it gets a monospace face. */
  mono?: boolean;
  /** Overrides the default size — a table cell keeps a mono value small, a headline reference does not. */
  fontSize?: string;
  /** The widest the shown text may be — longer is cut with an ellipsis, and a tooltip shows it whole. */
  maxW?: string;
  /** The list's search term — every place it sits in the value is marked, case-blind. Ignored when `display` is set. */
  highlight?: string;
  testId?: string;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const timer = useRef<number | undefined>(undefined);
  // Whether the capped text is cut right now — measured when the pointer or the focus arrives, so a value that fits
  // gets no tooltip repeating it.
  const shown = useRef<HTMLSpanElement | null>(null);
  const [cut, setCut] = useState(false);
  const measure = () => {
    const el = shown.current;
    setCut(el !== null && el.scrollWidth > el.clientWidth);
  };

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy(event: MouseEvent) {
    // A row opens its order on click; copying must not also leave the page.
    event.stopPropagation();

    const ok = await writeClipboard(value);

    setState(ok ? "copied" : "failed");
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setState("idle"), ok ? 1500 : 3000);
  }

  // A marker pen, not a status — Chakra's own yellow, so it never reads as "warning".
  const text =
    display ??
    (highlight ? (
      <Highlight
        query={highlight}
        ignoreCase
        matchAll
        styles={{ bg: "yellow.subtle", color: "inherit", fontWeight: "bold", rounded: "xs" }}
      >
        {value}
      </Highlight>
    ) : (
      value
    ));

  const label =
    state === "copied" ? t("common.copied") : state === "failed" ? t("common.copyFailed") : t("common.copy");

  const button = (
    <chakra.button
      type="button"
      display="inline-flex"
      alignItems="center"
      gap="1"
      cursor="pointer"
      maxW="full"
      textAlign="start"
      whiteSpace="nowrap"
      // Selectable, so a refused copy can still be done by hand.
      userSelect="text"
      fontFamily={mono ? "mono" : undefined}
      fontSize={fontSize ?? (mono ? "xs" : undefined)}
      fontWeight="inherit"
      color="inherit"
      _hover={{ color: "brand.fg" }}
      _focusVisible={{ outline: "2px solid", outlineColor: "brand.focusRing", outlineOffset: "2px", rounded: "sm" }}
      aria-label={`${label}: ${value}`}
      // A cut value's tooltip says it whole; the browser's own title would stack a second box on it.
      title={maxW && cut ? undefined : label}
      data-testid={testId}
      data-copied={state === "copied" ? "" : undefined}
      data-copy-failed={state === "failed" ? "" : undefined}
      onClick={copy}
      onPointerEnter={maxW ? measure : undefined}
      onFocus={maxW ? measure : undefined}
    >
      {maxW ? (
        <chakra.span ref={shown} truncate minW="0" maxW={maxW} data-testid={testId ? `${testId}-shown` : undefined}>
          {text}
        </chakra.span>
      ) : (
        text
      )}
      {state === "copied" ? (
        <Icon as={Check} boxSize="3" color="success.fg" />
      ) : state === "failed" ? (
        <Icon as={TriangleAlert} boxSize="3" color="error.fg" />
      ) : (
        <Icon as={Copy} boxSize="3" color="fg.subtle" />
      )}
    </chakra.button>
  );

  if (!maxW) return button;

  return (
    <Tooltip.Root openDelay={150} closeDelay={80} disabled={!cut}>
      <Tooltip.Trigger asChild>{button}</Tooltip.Trigger>
      <Portal>
        <Tooltip.Positioner>
          <Tooltip.Content fontFamily={mono ? "mono" : undefined} data-testid={testId ? `${testId}-whole` : undefined}>
            {value}
          </Tooltip.Content>
        </Tooltip.Positioner>
      </Portal>
    </Tooltip.Root>
  );
}
