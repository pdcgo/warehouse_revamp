import { useEffect, useRef, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { Badge, Box, Button, Flex, Icon, Stack } from "@chakra-ui/react";

export const description =
  "The left navigation of a detail page — one item per section, the one being read lit by a rule on its left edge; a click scrolls to it. On a phone it is a strip of chips under the sticky header instead (`compact`), the lit chip kept in view. With `wrap` the chips take as many rows as they need instead of scrolling sideways, a size up for the thumb — a phone's tabs. The page passes its sections, in order, and the active key from `useScrollSpy`. With `select` the items SWITCH what the page shows instead (the team page's ledger cuts and payment lists): a `tablist` of `tab`s, `aria-selected` on the chosen one, the arrow keys moving between them. An item may carry a `count` — what waits there.";

/** One item: the section's key, its SHORT label (already translated), and the icon its card shows. */
export interface NavSection<K extends string> {
  key: K;
  label: string;
  icon: LucideIcon;
  /** What waits behind the item (a team page's payments to accept) — drawn at its end; none when absent or 0. */
  count?: number;
}

// THE LEFT NAVIGATION — one item per section, and the one you are reading lit (owner).
//
// ⚠ TWO SHAPES, EXACTLY ONE MOUNTED. A column on a desktop; a strip of chips under the header on a
// phone, where there is no left to put it in. The caller picks with `useIsMobile` — a JS branch, never
// `hideBelow`, for the same reason the app shell is split that way: CSS-hiding one would put two
// `navigation` landmarks and two of every item in the page.
//
// ⚠ THE ITEMS ARE BUTTONS, NOT LINKS. They scroll within the page and change no URL; an `<a href="#…">`
// would add a history entry per click and fight the data router over the hash.
//
// ⚠ `select` — THE SAME NAV, SWITCHING RATHER THAN SCROLLING (the-team-page-tabs-are-a-left-nav: the team page's five
// tabs laid out as the other details' nav). Its items are cuts of one ledger and two payment lists, one shown at a time,
// so they are TABS to a screen reader and to the e2e (`aria-selected`), not places on the page (`aria-current`): the
// list is a `tablist`, each item a `tab` whose id is its test id (the page's `tabpanel` names it), and only the chosen
// one takes Tab — the arrow keys move between them, choosing as they go, as the Chakra tabs they replace did.

export function SectionNav<K extends string>({
  sections,
  active,
  onSelect,
  ariaLabel,
  compact = false,
  wrap = false,
  select = false,
  testIdOf = (key) => `section-nav-${key}`,
}: {
  /** The sections, in the page's order — the one list the nav and the page both read. */
  sections: NavSection<K>[];
  active: K;
  onSelect: (key: K) => void;
  /** The landmark's spoken name — "Bagian pesanan", "Bagian produk". */
  ariaLabel: string;
  /** The phone's horizontal strip rather than the desktop column. */
  compact?: boolean;
  /**
   * The strip's chips take as many rows as they need, every one in sight and a size up (36px) — a phone's tabs
   * (the-phones-warehouse-restock-is-in-tabs). With `compact`.
   */
  wrap?: boolean;
  /** The items switch the page's one view (tabs) rather than scroll to a section. */
  select?: boolean;
  /** Each item's test id — `section-nav-<key>` unless the page keeps the ids its tests already read. */
  testIdOf?: (key: K) => string;
}) {
  const strip = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // ⚠ ON A PHONE THE ACTIVE CHIP IS KEPT IN VIEW, by scrolling the STRIP rather than the chip. A chip's
  // own `scrollIntoView` would also scroll every ancestor — and in Chrome that cancels the page's smooth
  // scroll halfway, so tapping "Withdrawal" would stop somewhere in Timeline.
  useEffect(() => {
    if (!compact || wrap || !strip.current) {
      return;
    }

    const chip = strip.current.querySelector<HTMLElement>(`[data-section="${active}"]`);

    if (chip) {
      strip.current.scrollTo({ left: chip.offsetLeft - 16, behavior: "smooth" });
    }
  }, [active, compact, wrap]);

  // THE ARROW KEYS (select only) — the next or previous tab, wrapping; Home and End the first and last. The tab is
  // chosen and focused together.
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step: Record<string, number> = compact
      ? { ArrowRight: 1, ArrowLeft: -1 }
      : { ArrowDown: 1, ArrowUp: -1 };
    const at = sections.findIndex((section) => section.key === active);
    let next = -1;

    if (event.key in step) {
      next = (at + step[event.key] + sections.length) % sections.length;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = sections.length - 1;
    }

    if (next < 0) {
      return;
    }

    event.preventDefault();
    onSelect(sections[next].key);
    (compact ? strip : list).current?.querySelector<HTMLElement>(`[data-section="${sections[next].key}"]`)?.focus();
  };

  // What an item says it is: a place on the page (scroll), or a tab (select).
  const itemRole = (on: boolean, key: K) =>
    select
      ? { role: "tab", id: testIdOf(key), "aria-selected": on, tabIndex: on ? 0 : -1 }
      : { "aria-current": on ? ("location" as const) : undefined };
  const listRole = select
    ? { role: "tablist", "aria-orientation": compact ? ("horizontal" as const) : ("vertical" as const), onKeyDown }
    : {};
  // ⚠ A LONG LABEL WRAPS IN THE COLUMN (select only): the team page's *Riwayat pembayaran tim* and its count are wider
  // than the 13rem column, and a button keeps its one line — it ran past the column's edge. Two lines, the count still
  // at the end; a short label keeps the one-line height (`minH`).
  const wrapLabel = select ? { h: "auto", minH: "9", py: "1.5", whiteSpace: "normal" as const, textAlign: "start" as const } : {};

  // The count, at the item's end — the Pembayaran page's tab badge. ⚠ On the LIT CHIP it is the light pill: the chip is
  // solid in the main tone itself, and a solid badge on it drew the bare number.
  const count = (section: NavSection<K>, on: boolean) =>
    section.count !== undefined && section.count > 0 ? (
      <Badge
        size="sm"
        variant={compact && on ? "surface" : "solid"}
        rounded="full"
        colorPalette="brand"
        ms={compact ? undefined : "auto"}
        data-testid={`${testIdOf(section.key)}-count`}
      >
        {section.count}
      </Badge>
    ) : null;

  if (compact) {
    return (
      <Box as="nav" aria-label={ariaLabel} data-testid="section-nav-strip">
        <Flex
          ref={strip}
          gap="2"
          {...(wrap ? { wrap: "wrap" as const } : { overflowX: "auto" as const, pb: "1", css: { scrollbarWidth: "none" } })}
          {...listRole}
        >
          {sections.map((section) => {
            const on = section.key === active;

            return (
              <Button
                key={section.key}
                size={wrap ? "sm" : "xs"}
                rounded="full"
                flexShrink="0"
                variant={on ? "solid" : "outline"}
                colorPalette={on ? "brand" : "gray"}
                {...itemRole(on, section.key)}
                data-section={section.key}
                data-testid={testIdOf(section.key)}
                onClick={() => onSelect(section.key)}
              >
                <Icon as={section.icon} boxSize={wrap ? "4" : "3.5"} />
                {section.label}
                {count(section, on)}
              </Button>
            );
          })}
        </Flex>
      </Box>
    );
  }

  return (
    <Box as="nav" aria-label={ariaLabel} data-testid="section-nav">
      <Stack ref={list} gap="0.5" {...listRole}>
        {sections.map((section) => {
          const on = section.key === active;

          return (
            <Button
              key={section.key}
              variant="ghost"
              justifyContent="flex-start"
              w="full"
              // The rule on the left edge is the marker — and ONLY that edge: the Button recipe borders
              // every side 1px, so colouring `borderColor` drew a box round the lit item
              // (a-lit-section-nav-item-is-a-left-line-only). The tint alone is too quiet to find at a
              // glance, and bold alone shifts the width of the label.
              borderStartWidth="2px"
              borderColor="transparent"
              borderStartColor={on ? "brand.solid" : "transparent"}
              roundedStart="0"
              bg={on ? "bg.muted" : undefined}
              color={on ? "fg" : "fg.muted"}
              fontWeight={on ? "bold" : undefined}
              {...wrapLabel}
              {...itemRole(on, section.key)}
              data-section={section.key}
              data-testid={testIdOf(section.key)}
              onClick={() => onSelect(section.key)}
            >
              <Icon as={section.icon} boxSize="4" color={on ? "brand.fg" : "fg.subtle"} />
              {section.label}
              {count(section, on)}
            </Button>
          );
        })}
      </Stack>
    </Box>
  );
}
