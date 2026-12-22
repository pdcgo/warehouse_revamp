import { Children } from "react";
import type { ElementType, ReactNode } from "react";
import { Box, Flex, Icon, Text, useBreakpointValue } from "@chakra-ui/react";

// ONE SUMMARY CARD, AND ONE STRIP OF THEM — shared by the order list's summary and the drafts page's, so
// every tab of the screen draws the same card (owner).
//
// ⚠ A CARD IS NOT A CONTROL (owner). It does not navigate, filter or select, and every card draws the
// same — a highlight on something that cannot be pressed reads as a control that is broken.
//
// EVERY CARD AN ICON AND THE LARGE FIGURE (owner, 2026-12-16,
// a-summary-card-carries-an-icon-and-a-bold-figure) — give each card of a strip `icon` and `large`. They stay props so a
// strip drawn before the rule is unchanged until its screen is reworked; a new strip sets both from the start.

/**
 * THE WIDEST A CARD MAY BE, as a share of the strip — 1/5 on a large screen (owner), a larger share as the screen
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
  unit,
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
  valueTone,
  icon,
  large = false,
  compact = false,
  small = false,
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
  /**
   * WHAT THE FIGURE COUNTS IN, after it and smaller — *48 pcs* (owner, on the warehouse's restock list,
   * the-warehouse-restock-cards-say-not-finished). Outside `-value`, which stays the bare figure; `-unit` is its own
   * test id.
   */
  unit?: ReactNode;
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
  /**
   * THE FIGURE ALONE IN A STATUS TONE — the card keeps its grey ground, line and icon (owner, on a restock's five box
   * cards,
   * a-box-cards-figure-is-coloured-when-there-is-one). `tone` colours the whole card; this, only the number.
   */
  valueTone?: "success" | "warning" | "info" | "error";
  /**
   * A SMALL ICON IN THE CARD'S TOP-RIGHT CORNER — what the figure is about, at a glance (owner, on the warehouse's restock
   * list, the-warehouse-restock-cards-carry-an-icon-and-a-large-figure). A
   * lucide icon; quiet, in the card's own tone.
   */
  icon?: ElementType;
  /**
   * THE FIGURE TWO SIZES UP — `xl` — AND HEAVIER, Lato Black (900) over the app's one bold, to be read from further off
   * (same decision). Set on every card of a strip, or the strip reads uneven. THE LEAD CARD IS NOT A SIZE UP HERE — its
   * pale blue
   * says it leads, and a figure larger beside it read as a mistake (owner, a-large-strips-figures-are-one-size).
   */
  large?: boolean;
  /**
   * A LITTLE SMALLER, FOR A STRIP INSIDE A DIALOG — the large figure one step down (18px, still Lato Black) and the card a
   * little shorter (owner, on Koreksi Jumlah Terima's summary). With `large`; set
   * on every card of the strip. ON A PHONE THE ICON MOVES TO THE FIGURE'S LINE, at its right: three compact cards share a
   * sheet's width, and beside the icon the name wrapped — the card is two lines, the name and the figure
   * (the-received-count-summary-is-two-lines-on-a-phone).
   */
  compact?: boolean;
  /**
   * SMALL, FOR A PHONE'S TAB (a-phones-text-is-a-size-up) — the figure 16px, still Lato Black, its name and line 12px,
   * the card shorter: a strip that heads a list there takes less of the screen than the list. With `large`; set on every
   * card of the strip.
   */
  small?: boolean;
  testId?: string;
}) {
  // A phone drops the note — a JS breakpoint, as the shells read it.
  const phone = useBreakpointValue({ base: true, md: false }) ?? false;
  const figureSize = small ? "1rem" : large ? (compact ? "lg" : "xl") : emphasis ? "lg" : "md";
  const wordsSize = small ? "0.75rem" : "xs";
  // A compact card on a phone carries its icon on the figure's line, so the name has the card's width.
  const iconLow = compact && phone && icon !== undefined;
  const head = label ? (
    <Flex gap="1" align="center" minW="0">
      <Text fontSize={wordsSize} fontWeight="bold" color={tone ? "colorPalette.fg" : "fg.label"}>
        {label}
      </Text>
      {mark}
    </Flex>
  ) : (
    badge
  );

  const figure = (
    <Text
      fontSize={figureSize}
      fontWeight={large ? "black" : "bold"}
      mt={unit !== undefined ? undefined : small ? "0.5" : "1.5"}
      lineClamp={1}
      minW="0"
      color={muted ? "fg.subtle" : tone ? "colorPalette.fg" : valueTone ? `${valueTone}.fg` : emphasis ? "lead.fg" : undefined}
      data-testid={testId ? `${testId}-value` : undefined}
      data-tone={valueTone}
    >
      {value}
    </Text>
  );

  const iconOf = icon ? (
    <Icon
      as={icon}
      boxSize="4"
      flexShrink={0}
      color={tone ? "colorPalette.fg" : emphasis ? "lead.fg" : "fg.subtle"}
      data-testid={testId ? `${testId}-icon` : undefined}
    />
  ) : null;

  return (
    // A GREY GROUND AND A THIN LINE (owner). `bg.subtle` is white in
    // this theme — the same as the page and the card it sits on — so the card read as an outline only.
    <Box
      borderWidth="1px"
      colorPalette={tone}
      borderColor={tone ? "colorPalette.muted" : emphasis ? "lead.border" : "border"}
      bg={tone ? "colorPalette.subtle" : emphasis ? "lead.bg" : "bg.muted"}
      gridColumn={wide ? "1 / -1" : undefined}
      borderRadius="l2"
      px="3"
      py={compact || small ? "2" : "2.5"}
      minW="0"
      data-testid={testId}
      data-compact={compact || undefined}
      data-emphasis={emphasis || undefined}
      data-double={double || undefined}
      data-tone={tone}
    >
      {icon && !iconLow ? (
        <Flex gap="2" align="start" justify="space-between">
          {head}
          {iconOf}
        </Flex>
      ) : (
        head
      )}

      {unit === undefined && !iconLow ? (
        figure
      ) : (
        <Flex align="baseline" gap="1" mt={small ? "0.5" : compact ? "1" : "1.5"} minW="0">
          {figure}
          {unit !== undefined && (
            <Text
              fontSize="sm"
              fontWeight="bold"
              flexShrink={0}
              color={tone ? "colorPalette.fg" : "fg.muted"}
              data-testid={testId ? `${testId}-unit` : undefined}
            >
              {unit}
            </Text>
          )}
          {iconLow && (
            <Box ms="auto" alignSelf="center" display="flex">
              {iconOf}
            </Box>
          )}
        </Flex>
      )}

      {line !== undefined && (
        <Text fontSize={wordsSize} color="fg.muted" lineClamp={1}>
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
