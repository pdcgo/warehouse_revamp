import { Children, isValidElement } from "react";
import type { ElementType, ReactNode } from "react";
import { Box, Flex, Icon, Text, useBreakpointValue } from "@chakra-ui/react";
import type { OrderStatusHue } from "../../components/badges/OrderStatusBadge";
import { CopyText } from "../../components/chrome/CopyText";
import { LIFTS } from "../../lib/motion";

// ONE SUMMARY CARD, AND ONE STRIP OF THEM — shared by the order list's summary and the drafts page's, so
// every tab of the screen draws the same card (owner).
//
// ⚠ A CARD DOES NOT NAVIGATE, FILTER OR SELECT (owner), and every card draws the same — a highlight on something that
// cannot be pressed reads as a control that is broken. The one thing it may do is OPEN its own figures (`onOpen`, the
// order list's piles): such a card is a button and lifts under the pointer.
//
// EVERY CARD AN ICON AND THE LARGE FIGURE (owner, 2026-12-16,
// a-summary-card-carries-an-icon-and-a-bold-figure) — give each card of a strip `icon` and `large`. They stay props so a
// strip drawn before the rule is unchanged until its screen is reworked; a new strip sets both from the start.

/**
 * THE WIDEST A CARD MAY BE, as a share of the strip — 1/5 on a large screen (owner), a larger share as the screen
 * narrows so a card never gets too thin to hold its figure.
 */
const MAX_SHARE = { base: 2, md: 3, lg: 4, "2xl": 5 } as const;

/** Under 600px three cards do not fit a row with their names on one line; five do not fit one on any phone. */
const NARROW = "@media (max-width: 37.4375em)";
const WIDE_PHONE = "@media (min-width: 37.5em) and (max-width: 47.9375em)";

/** How wide a character of a figure is at most, in its own em — Lato Black's digits and its *Rp* (measured). */
const CHAR_EM = 0.58;
/** *Rp 128.450.000* — the characters a figure is given when it is drawn by a component and cannot be read. */
const LONG_FIGURE = 14;

/**
 * A STRIP WITH A CARD MARKED `tall`, on a phone — that card at its side over two rows, the others two rows beside it and
 * on under it. Three cards stand in one row from 600px; five keep the tall card there, over three columns.
 */
function tallCss(count: number) {
  const over = (columns: number) => ({
    "&:has(> [data-tall])": { gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` },
    "& > [data-tall=left]": { gridColumn: "1" },
    "& > [data-tall=right]": { gridColumn: `${columns}` },
    // Twice the height, so its words and icon are larger too, or the card stands half empty. A mark goes under the name
    // when the two do not fit beside the icon.
    "& > [data-tall] [data-part=head]": { flexWrap: "wrap" },
    "& > [data-tall] [data-part=icon]": { boxSize: "7" },
    "& > [data-tall] [data-part=label]": { fontSize: "sm" },
    // As large as the card's width takes, up to 2.25rem: a short count fills it, a rupiah amount is smaller and never cut.
    "& > [data-tall]": { gridRow: "1 / span 2", containerType: "inline-size" },
    "& > [data-tall] [data-part=figure]": {
      fontSize: `min(2.25rem, calc(100cqi / (var(--figure-chars, 1) * ${CHAR_EM})))`,
      lineHeight: "1.2",
      mt: "1",
    },
  });

  return { [NARROW]: over(2), ...(count > 3 ? { [WIDE_PHONE]: over(3) } : {}) };
}

/**
 * A PHONE'S STRIP WITH AN ODD NUMBER OF CARDS AND ONE THAT LEADS stands the lead at the left over two rows, so no card is
 * left alone in half a row — the lead's `tall`. An even number pairs up by itself.
 */
export function tallWhenOdd(count: number, phone: boolean): "left" | undefined {
  return phone && count > 1 && count % 2 === 1 ? "left" : undefined;
}

/** How many characters a figure draws, through the `Span`s that colour it; 0 where they cannot be read. */
function charsOf(node: ReactNode): number {
  if (typeof node === "string" || typeof node === "number" || typeof node === "bigint") return String(node).length;
  if (Array.isArray(node)) return node.reduce<number>((sum, child: ReactNode) => sum + charsOf(child), 0);

  return isValidElement<{ children?: ReactNode }>(node) ? charsOf(node.props.children) : 0;
}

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
  const double = crowded ? { "& > [data-double]": { gridColumn: "span 2" } } : {};

  return (
    <Box
      display="grid"
      gap="3"
      gridTemplateColumns={crowded ? "repeat(auto-fit, minmax(8.5rem, 1fr))" : `repeat(${cap}, minmax(0, 1fr))`}
      // A crowded strip's cards are as narrow as 8.5rem: a card marked `double` takes two of them, so its figure — the
      // lead one, a size up — is never cut (a nine-digit Rp at 1440, the-finance-prototype-is-accepted). A strip with
      // room gives every card its full share already.
      css={{ ...double, ...tallCss(count) }}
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
  copy,
  unit,
  line,
  note,
  keepNote = false,
  noteLines = 1,
  muted = false,
  emphasis = false,
  wide = false,
  double = false,
  tall,
  extra,
  tone,
  valueTone,
  icon,
  large = false,
  compact = false,
  small = false,
  onOpen,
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
  /** Makes the figure copyable, as this bare number — *1625000* under "Rp 1.625.000". Not on a card that opens (`onOpen`). */
  copy?: string;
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
   * Stand at the strip's left or right over two rows on a phone, its words larger, the others beside it — for the card a phone is
   * read for first. In one row with the rest, at their size, once there is room (`tallCss`).
   */
  tall?: "left" | "right";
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
   * a-box-cards-figure-is-coloured-when-there-is-one). `tone` colours the whole card; this, only the number. A card that
   * counts one order status takes that status's own hue, its badge's.
   */
  valueTone?: "success" | "warning" | "info" | "error" | OrderStatusHue;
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
  /** Opens this card's own figures in a dialog — the card is then a button. */
  onOpen?: () => void;
  testId?: string;
}) {
  // A phone drops the note — a JS breakpoint, as the shells read it.
  const phone = useBreakpointValue({ base: true, md: false }) ?? false;
  const figureSize = small ? "1rem" : large ? (compact ? "lg" : "xl") : emphasis ? "lg" : "md";
  const wordsSize = small ? "0.75rem" : "xs";
  // A compact card on a phone carries its icon on the figure's line, so the name has the card's width.
  const iconLow = compact && phone && icon !== undefined;
  const head = label ? (
    <Flex gap="1" align="center" minW="0" data-part="head">
      <Text fontSize={wordsSize} fontWeight="bold" color={tone ? "colorPalette.fg" : "fg.label"} data-part="label">
        {label}
      </Text>
      {mark}
    </Flex>
  ) : (
    badge && <Box minW="0">{badge}</Box>
  );

  // A tall card's figure is sized to its characters (`tallCss`); a unit after it is about two fifths as wide each. One
  // drawn by a component of its own cannot be read: it gets the room of a nine-digit rupiah amount.
  const chars = tall ? (charsOf(value) || LONG_FIGURE) + (unit === undefined ? 0 : (charsOf(unit) + 1) * 0.4) + (copy === undefined ? 0 : 1) : 0;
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
      data-part="figure"
      css={chars > 0 ? { "--figure-chars": chars } : undefined}
    >
      {copy === undefined ? value : <CopyText value={copy} display={value} maxW="full" testId={testId ? `${testId}-copy` : undefined} />}
    </Text>
  );

  const iconOf = icon ? (
    <Icon
      as={icon}
      boxSize="4"
      flexShrink={0}
      color={tone ? "colorPalette.fg" : emphasis ? "lead.fg" : "fg.subtle"}
      data-testid={testId ? `${testId}-icon` : undefined}
      data-part="icon"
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
      data-tall={tall}
      data-tone={tone}
      {...(onOpen && {
        as: "button",
        type: "button",
        textAlign: "start",
        // A button centres what it holds; a card's words start at its top.
        display: "flex",
        flexDirection: "column",
        justifyContent: "flex-start",
        "aria-haspopup": "dialog",
        focusVisibleRing: "outside",
        focusRingColor: "brand.focusRing",
        onClick: onOpen,
        ...LIFTS,
      })}
    >
      {icon && !iconLow ? (
        // A small card is a phone's: the name keeps all the width it can beside the icon.
        <Flex gap={small ? "1" : "2"} align="start" justify="space-between">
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
        // The lead card shares a phone's row now, so its line may take two — how a total is made is read whole.
        <Text fontSize={wordsSize} color="fg.muted" lineClamp={emphasis && phone ? 2 : 1}>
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
