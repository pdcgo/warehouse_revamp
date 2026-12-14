import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Box, Card, Collapsible, Heading, Icon, Spacer, Span } from "@chakra-ui/react";

export const description =
  "One section of a page laid out as Settings is (Settings, Profile): a card that folds from its title. The whole title bar — the section's icon (16px, muted, 8px before the title, as a detail page's `Section`), the title, a chevron at the right end — is one button with `aria-expanded`; folded, the card is that bar alone. Every section starts open, and a fold is remembered in this browser under the PAGE's own key (a JSON list of the folded sections' keys), so one page's fold never folds another page's section of the same name. The fold slides (180ms) with nothing spilling while it moves, and the content stays mounted, so what was typed survives a fold. `READABLE_FIELD_MAX_W` keeps a single field readable at full width (about 560px); `SAVE_AT_THE_RIGHT` puts Simpan at its own width at the card's right end.";

// ONE SECTION OF A PAGE LAID OUT AS SETTINGS, AS A CARD THAT FOLDS FROM ITS TITLE (settings-is-full-width-sections-that-fold,
// and on Profile profile-is-laid-out-as-settings). The page is the canvas's full width, and a long one is shortened by
// FOLDING, not by a menu or tabs: every card's title bar is the switch — its icon (a-settings-section-carries-its-icon,
// drawn as `DetailSection.tsx` `Section` draws its own: 16px, muted, 8px before the title), the title, a chevron at the
// right end. Folded, the card is that bar alone.
//
// It STARTS OPEN and a fold is REMEMBERED IN THIS BROWSER, per section (settings-sections-start-open-and-remember-a-fold) —
// as the sidebar's own collapse is (`layouts/desktop/Sidebar.tsx`, `wh-sidebar-collapsed`): one key PER PAGE holding that
// page's folded sections, the same whichever team is current. The page passes its key (`wh-settings-folded`,
// `wh-profile-folded`), so two pages' sections of the same name fold apart. Storage refused (a private window) → every
// section open, and a fold lasts until the page is left. The content stays MOUNTED while folded, so what somebody typed
// survives a fold.
//
// The fold slides as a category branch does (a-branch-slides-open-and-shut: 180ms, easing out opening and in shutting —
// motion-is-small-quick-and-shared), with Chakra's `Collapsible` as the restock summary folds its products
// (the-summary-folds-its-products). Nothing scrolls or spills while it moves (the-summary-folds-without-a-scrollbar): the
// content's overflow is hidden from the click until the animation ends — or 400ms at most, since with reduced motion
// none plays and there is no end to wait for — and visible at rest, so a focus ring at the card's edge is never cut.

/** A single field in a fold section stays readable at full width — about 560px at most, never stretched across the card. */
export const READABLE_FIELD_MAX_W = "35rem";

/** Simpan at its own width at the card's right end — not a bar across the card. */
export const SAVE_AT_THE_RIGHT = { alignSelf: "flex-end", minW: "28" } as const;

/** The sections folded in this browser under a page's key. A missing, blocked or malformed entry reads as none folded. */
function readFolded(storageKey: string): string[] {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) {
      return [];
    }

    const parsed: unknown = JSON.parse(raw);

    return Array.isArray(parsed) ? parsed.filter((key): key is string => typeof key === "string") : [];
  } catch {
    return [];
  }
}

/** Stores one section's fold beside the others' — read fresh, since another section may have changed it meanwhile. */
function writeFolded(storageKey: string, sectionKey: string, folded: boolean) {
  try {
    const others = readFolded(storageKey).filter((k) => k !== sectionKey);
    localStorage.setItem(storageKey, JSON.stringify(folded ? [...others, sectionKey] : others));
  } catch {
    // Storage refused (a private window) — the fold lasts until the page is left.
  }
}

/** The test id of a section's title bar — `<page>-fold-<section, kebab-case>`, e.g. `settings-fold-team-code`. */
export function foldTestId(page: string, sectionKey: string): string {
  return `${page}-fold-${sectionKey.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
}

export function FoldSection({
  storageKey,
  sectionKey,
  foldTestId: toggleTestId,
  icon,
  title,
  testId,
  children,
}: {
  /** The PAGE's browser key holding its folded sections — one per page, so pages fold apart. */
  storageKey: string;
  /** The section's key, stored in the browser — so it never changes with the language, the team or a test id. */
  sectionKey: string;
  /** The title bar's test id — the switch (`foldTestId(page, sectionKey)`). */
  foldTestId: string;
  /** The section's icon, before its title. */
  icon: LucideIcon;
  title: string;
  /** The card's own test id. */
  testId: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(() => !readFolded(storageKey).includes(sectionKey));

  const [moving, setMoving] = useState(false);
  useEffect(() => {
    if (!moving) {
      return;
    }

    const done = setTimeout(() => setMoving(false), 400);

    return () => clearTimeout(done);
  }, [moving]);

  return (
    <Card.Root data-testid={testId} data-section={sectionKey} data-state={open ? "open" : "closed"}>
      <Card.Body>
        <Collapsible.Root
          open={open}
          onOpenChange={(e) => {
            setMoving(true);
            setOpen(e.open);
            writeFolded(storageKey, sectionKey, !e.open);
          }}
        >
          {/* The title bar is the switch: a real button (aria-expanded, Enter and Space), inside the heading — so the
              title still reads as the card's heading, and the whole bar, icon to chevron, answers a click. */}
          <Heading size="sm">
            <Collapsible.Trigger
              display="flex"
              alignItems="center"
              gap="2"
              w="full"
              textAlign="start"
              cursor="pointer"
              rounded="l1"
              focusVisibleRing="outside"
              data-testid={toggleTestId}
            >
              <Icon as={icon} boxSize="4" color="fg.muted" />
              <Span>{title}</Span>
              <Spacer />
              <Icon
                as={ChevronDown}
                boxSize="4"
                color="fg.muted"
                flexShrink={0}
                transform={open ? "rotate(180deg)" : undefined}
                transitionProperty="transform"
                transitionDuration="enter"
              />
            </Collapsible.Trigger>
          </Heading>

          <Collapsible.Content
            overflow={moving ? "hidden" : "visible"}
            _open={{ animationDuration: "enter", animationTimingFunction: "ease-out" }}
            _closed={{ animationDuration: "enter", animationTimingFunction: "ease-in" }}
            // Only the content's own slide ends the move — a child's animation ending inside it does not.
            onAnimationEnd={(e) => {
              if (e.target === e.currentTarget) setMoving(false);
            }}
            data-moving={moving || undefined}
          >
            <Box pt="card">{children}</Box>
          </Collapsible.Content>
        </Collapsible.Root>
      </Card.Body>
    </Card.Root>
  );
}
