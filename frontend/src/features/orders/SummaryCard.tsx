import { Children } from "react";
import type { ReactNode } from "react";
import { Box, Flex, Text, useBreakpointValue } from "@chakra-ui/react";

// ONE SUMMARY CARD, AND ONE STRIP OF THEM — shared by the order list's summary and the drafts page's, so
// every tab of the screen draws the same card (owner: *"gunakan referensi statistik
// dari list secara bentuk dan ukuran, biar kelihatan seragam"*).
//
// ⚠ A CARD IS NOT A CONTROL (owner). It does not navigate, filter or select, and every card draws the
// same — a highlight on something that cannot be pressed reads as a control that is broken.

/**
 * THE WIDEST A CARD MAY BE, as a share of the strip — 1/5 on a large screen (owner: *"di layar 2k
 * maksimal widthnya 1/5, dan untuk ukuran di bawahnya kamu sesuaikan"*), a larger share as the screen
 * narrows so a card never gets too thin to hold its figure.
 */
const MAX_SHARE = { base: 2, md: 3, lg: 4, "2xl": 5 } as const;

/**
 * THE STRIP — the cards fill the row, but no card is wider than its share.
 *
 * ⚠ TWO LAYOUTS, CHOSEN BY COUNT, because CSS grid alone cannot say "fill the row, but at most 1/5":
 *
 *   more cards than the share allows  →  `auto-fit` of 8.5rem — they fill the row and are already
 *                                         narrower than the cap (nine order cards, seven measures)
 *   as many or fewer                  →  exactly `cap` equal columns — each card IS the cap, and the
 *                                         rest of the row stays empty (three draft cards)
 *
 * History: `auto-fit` alone stretched three draft cards across the screen; `auto-fill` alone shrank
 * nine order cards on a large screen. The count is what separates the two cases.
 */
export function SummaryStrip({ children, testId }: { children: ReactNode; testId?: string }) {
  const cap = useBreakpointValue(MAX_SHARE) ?? MAX_SHARE.base;
  const count = Children.toArray(children).length;

  const crowded = count > cap;

  return (
    <Box
      display="grid"
      gap="3"
      gridTemplateColumns={crowded ? "repeat(auto-fit, minmax(8.5rem, 1fr))" : `repeat(${cap}, minmax(0, 1fr))`}
      // A crowded strip's cards are as narrow as 8.5rem: a card marked `double` takes two of them, so its figure — the
      // lead one, a size up — is never cut (a nine-digit Rp at 1440, the-finance-prototype-is-accepted). A strip with
      // room gives every card its full share already.
      css={crowded ? { "& > [data-double]": { gridColumn: "span 2" } } : undefined}
      data-testid={testId}
    >
      {children}
    </Box>
  );
}

export function SummaryCard({
  label,
  badge,
  mark,
  value,
  line,
  note,
  keepNote = false,
  noteLines = 1,
  muted = false,
  emphasis = false,
  wide = false,
  double = false,
  extra,
  tone,
  testId,
}: {
  /** The card's name. Given instead of a badge — for a pile that is not a status. */
  label?: string;
  /** A status badge naming the pile, in place of a label. */
  badge?: ReactNode;
  /** A ⚠ beside the label, for a figure that is not fully real. */
  mark?: ReactNode;
  /** The headline figure, one line. */
  value: ReactNode;
  /** The quiet line under it. */
  line?: ReactNode;
  /**
   * A second quiet line, under `line` — how the figure is made, where it is not obvious. NOT DRAWN ON A PHONE
   * (a-phone-card-shows-no-note): two cards share a row there and a note was always cut mid-word. A figure's own data
   * belongs in `line`, which a phone keeps.
   */
  note?: ReactNode;
  /** The note is DATA, not how the figure is made — a date a phone splits off its count — so a phone keeps it. */
  keepNote?: boolean;
  /**
   * How many lines the note may take before it is cut — 1 by default. 2 for a strip whose notes are a sentence the owner
   * wrote out, cut on one line at a fifth of the row (a batch's lifecycle, ready-leads-and-each-figure-says-what-it-counts).
   */
  noteLines?: 1 | 2;
  /** Grey the figure — a pile the contract cannot count. */
  muted?: boolean;
  /**
   * The ONE figure a strip leads with — a little louder, never a different shape: a full fill in pale
   * blue (the `lead.*` tokens) and its figure one size up. Use it once per strip, or it
   * means nothing.
   */
  emphasis?: boolean;
  /**
   * Span the whole strip — for the lead card on a phone, where two columns would leave it alone in half
   * a row as an afterthought.
   */
  wide?: boolean;
  /** Take two columns of a crowded strip, so a long figure is never cut — the lead card of a wide table's headline. */
  double?: boolean;
  /**
   * A BLOCK UNDER THE QUIET LINES, for a figure that needs more than words — the team page's limit card draws its thin
   * bar, its usage and its badges there (the-team-page-links-its-payments-to-pembayaran: *the credit limit is a stat
   * card*). Nothing by default; a phone keeps it.
   */
  extra?: ReactNode;
  /**
   * A STATUS TONE, for a figure that IS a status — found is success, still missing warning (Cari di Tumpukan,
   * find-in-the-pile-is-a-list-of-resi): the card's ground, line, label and figure in that tone. Still not a control.
   */
  tone?: "success" | "warning" | "info" | "error";
  testId?: string;
}) {
  // A phone drops the note — a JS breakpoint, as the shells read it.
  const phone = useBreakpointValue({ base: true, md: false }) ?? false;

  return (
    // A GREY GROUND AND A THIN LINE (owner: *"background subtle / border tipis"*). `bg.subtle` is white in
    // this theme — the same as the page and the card it sits on — so the card read as an outline only.
    <Box
      borderWidth="1px"
      colorPalette={tone}
      borderColor={tone ? "colorPalette.muted" : emphasis ? "lead.border" : "border"}
      bg={tone ? "colorPalette.subtle" : emphasis ? "lead.bg" : "bg.muted"}
      gridColumn={wide ? "1 / -1" : undefined}
      borderRadius="l2"
      px="3"
      py="2.5"
      minW="0"
      data-testid={testId}
      data-emphasis={emphasis || undefined}
      data-double={double || undefined}
      data-tone={tone}
    >
      {label ? (
        <Flex gap="1" align="center">
          <Text fontSize="xs" fontWeight="bold" color={tone ? "colorPalette.fg" : "fg.label"}>
            {label}
          </Text>
          {mark}
        </Flex>
      ) : (
        badge
      )}

      <Text
        fontSize={emphasis ? "lg" : "md"}
        fontWeight="bold"
        mt="1.5"
        lineClamp={1}
        color={muted ? "fg.subtle" : tone ? "colorPalette.fg" : emphasis ? "lead.fg" : undefined}
        data-testid={testId ? `${testId}-value` : undefined}
      >
        {value}
      </Text>

      {line !== undefined && (
        <Text fontSize="xs" color="fg.muted" lineClamp={1}>
          {line}
        </Text>
      )}

      {note !== undefined && (keepNote || !phone) && (
        <Text
          fontSize="xs"
          color="fg.subtle"
          lineClamp={noteLines}
          // Whole on hover, wherever a narrow row still cuts it.
          title={typeof note === "string" ? note : undefined}
          data-testid={testId ? `${testId}-note` : undefined}
        >
          {note}
        </Text>
      )}

      {extra}
    </Box>
  );
}
