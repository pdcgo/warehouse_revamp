import { useCallback, useEffect, useRef, useState } from "react";

// WHICH SECTION YOU ARE READING — and a way to jump to one. Shared by the detail pages that are one page of sections
// with a SectionNav beside them (the order detail, the product's page).
//
// ⚠ `keys`, `domId` AND `candidates` MUST BE STABLE — module constants, or memoised — because the listener is
// re-attached whenever one of them changes identity.
//
// THE RULE: the active section is the last one whose top has passed the READING LINE, a little below
// the sticky header — the line your eye is on when the header is out of the way. When the page can
// scroll no further, the LAST section is active instead, because a short final section may never reach
// the line before the page runs out.
//
// ⚠ "AT THE END" MEANS THE SCROLLER IS AT ITS END — not "the bottom of the page is visible". An earlier
// version used a sentinel after the last section and lit Withdrawal the moment it came into view, which
// on a normal screen is while you are still reading Shipping: a wheel scroll went Items → Withdrawal and
// skipped three sections.
//
// ⚠ IT FINDS ITS OWN SCROLLER. The desktop shell and Storybook scroll the window; the phone shell scrolls `<main>`.
// The listener is captured on `window` — scroll does not bubble, but it CAN be captured, so one listener hears
// whichever ancestor is moving — and the end test walks up from the sections to the
// nearest ancestor that actually scrolls. Nested scrollers BELOW the page (a table's own box, the phone's
// chip strip) are not ancestors and so can never be mistaken for it.
//
// ⚠ A CLICK LOCKS IT while the smooth scroll runs. Otherwise the highlight walks through every section in
// between on the way down, which reads as the nav arguing with the click.
//
// ⚠ WITH REDUCED MOTION THE LOCK LASTS UNTIL THE JUMP HAS LANDED, COUNTED IN FRAMES — never a fixed time (#491). It was
// 100 ms: on a slow or busy computer the click's own redraw took 200–260 ms, so the spy's first decision after the jump
// came unlocked and lit by position: a side card, which scrolling never lights, lost the light at once to the first
// section (#485). The smooth scroll keeps its 1 s lock.

/** How far below the header's bottom edge the reading line sits. */
const LINE_OFFSET = 24;

/** How long a click's smooth scroll is allowed before position takes over again. */
const LOCK_MS = 1000;

/** How long the landed section blinks — the `section-flash` keyframes in theme.ts run this long. */
const FLASH_MS = 1200;

/**
 * THE SECTION A NAV CLICK LANDS ON BLINKS (owner: *"kalau navigate lewat navigasi di kiri, yang di klik kasih blink
 * highlight"*, `a-nav-jump-blinks-where-it-lands`) — so the eye finds which card it was taken to, which matters most
 * when the page could not scroll far enough to put it at the top. A data attribute the section's card animates on
 * (DetailSection), removed again when the blink is over; removing and re-adding it restarts the blink on a second click.
 */
function flash(el: HTMLElement) {
  el.removeAttribute("data-flash");
  void el.offsetWidth; // a reflow, so the same animation starts again
  el.setAttribute("data-flash", "");
  window.setTimeout(() => el.removeAttribute("data-flash"), FLASH_MS);
}

/**
 * Blink once the smooth scroll has landed: on `scrollend` where the browser sends it; at once when nothing scrolled
 * (the section was already in place); and after the lock at the latest, for a browser with no `scrollend`.
 */
function flashWhenLanded(el: HTMLElement) {
  let moved = false;
  let done = false;

  const onScroll = () => {
    moved = true;
  };
  const land = () => {
    if (done) return;
    done = true;
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("scrollend", land, { capture: true });
    flash(el);
  };

  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("scrollend", land, { capture: true });
  window.setTimeout(() => {
    if (!moved) land();
  }, 120);
  window.setTimeout(land, LOCK_MS + 200);
}

/** The latest a reduced-motion jump holds the light, for a browser that never sends `scrollend` after a scroll. */
const HOLD_CAP_MS = 3000;

/**
 * Calls `done` once a jump made WITHOUT smooth scrolling has LANDED and the frame deciding on its last scroll has run:
 * on `scrollend`, or two frames on when nothing scrolled (the section was in place already), then two frames more — the
 * spy asks for its decision in the frame of each scroll event. Counted in frames, never in milliseconds: a slow computer
 * draws its frames late too, so the count holds however long the click's redraw takes. `HOLD_CAP_MS` at the latest.
 */
function afterTheJumpLands(done: () => void) {
  let moved = false;
  let finished = false;

  const onScroll = () => {
    moved = true;
  };
  const finish = () => {
    if (finished) return;
    finished = true;
    window.removeEventListener("scroll", onScroll, { capture: true });
    window.removeEventListener("scrollend", finish, { capture: true });
    requestAnimationFrame(() => requestAnimationFrame(done));
  };

  window.addEventListener("scroll", onScroll, { capture: true, passive: true });
  window.addEventListener("scrollend", finish, { capture: true });
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (!moved) finish();
    }),
  );
  window.setTimeout(finish, HOLD_CAP_MS);
}

/** The style a jump's target needs to blink — `section-flash` (theme.ts) while `data-flash` is on it. */
export const FLASH_ON_LANDING = {
  "&[data-flash]": { animationName: "section-flash", animationDuration: "1.2s", animationTimingFunction: "ease-out" },
} as const;

/**
 * Scroll to `el` and blink it once it lands — the nav's jump, for any page that sends somebody to a part of itself
 * (a-nav-jump-blinks-where-it-lands): Terima's ready line jumping to the line it names. `el` carries its own
 * `scrollMarginTop` to clear a sticky header, and animates `section-flash` on `data-flash`.
 */
export function jumpTo(el: HTMLElement) {
  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

  el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
  flashWhenLanded(el);
}

/** The element whose scrolling moves `el` — the nearest scrollable ancestor, else the document. */
export function scrollerOf(el: Element): Element {
  for (let node = el.parentElement; node; node = node.parentElement) {
    const { overflowY } = getComputedStyle(node);

    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }

  return document.scrollingElement ?? document.documentElement;
}

export function useScrollSpy<K extends string>(
  ready: boolean,
  headerRef: { current: HTMLElement | null },
  /** Every section, in the page's order. */
  keys: readonly K[],
  /** The DOM id a section carries — what a click scrolls to. */
  domId: (key: K) => string,
  /**
   * The sections scrolling may light. Omitted = all of them.
   *
   * ⚠ WITH A SIDE COLUMN, ONLY THE MAIN ONE. The side cards are short reference facts sitting BESIDE
   * the main column, so their tops pass the reading line early and one of them would win while the
   * reader is halfway down the items. They light when clicked; scrolling tracks the column being read.
   */
  candidates?: readonly K[],
): {
  active: K;
  scrollTo: (key: K) => void;
} {
  const first = keys[0]!;
  const last = keys[keys.length - 1]!;

  const [active, setActive] = useState<K>(first);
  const lockedUntil = useRef(0);
  // Which click holds the light now: a reduced-motion jump's hold ends only if no later click has taken it over.
  const jumps = useRef(0);

  useEffect(() => {
    // The sections only exist once the order has loaded.
    if (!ready) {
      return;
    }

    let frame = 0;

    const decide = () => {
      if (Date.now() < lockedUntil.current) {
        return;
      }

      const firstEl = document.getElementById(domId(first));

      if (!firstEl) {
        return;
      }

      const scroller = scrollerOf(firstEl);
      const atEnd =
        scroller.scrollTop > 0 &&
        scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 2;

      if (atEnd) {
        setActive(candidates?.[candidates.length - 1] ?? last);
        return;
      }

      const line = (headerRef.current?.getBoundingClientRect().bottom ?? 0) + LINE_OFFSET;

      // ⚠ THE CLOSEST SECTION ABOVE THE LINE, not the last one in list order. With the side column the
      // page is no longer one stack: Penerima (side) can sit higher on screen than Timeline (main) while
      // coming later in the list, so "last in the list whose top has passed" lit a side card while the
      // reader was in the middle of the main column.
      let current: K = first;
      let best = -Infinity;

      for (const key of keys) {
        if (candidates && !candidates.includes(key)) {
          continue;
        }

        const top = document.getElementById(domId(key))?.getBoundingClientRect().top;

        if (top !== undefined && top <= line && top > best) {
          best = top;
          current = key;
        }
      }

      setActive(current);
    };

    // One decision per frame, however many scroll events the frame produced.
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(decide);
    };

    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    decide();

    return () => {
      window.removeEventListener("scroll", onScroll, { capture: true });
      cancelAnimationFrame(frame);
    };
  }, [ready, first, last, headerRef, candidates, keys, domId]);

  const scrollTo = useCallback((key: K) => {
    const el = document.getElementById(domId(key));

    if (!el) {
      return;
    }

    // Reduced motion means no smooth scroll — a jump, the light held until it has landed (afterTheJumpLands).
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const jump = ++jumps.current;

    setActive(key);
    lockedUntil.current = reduce ? Number.POSITIVE_INFINITY : Date.now() + LOCK_MS;

    // `scrollMarginTop` on the section keeps its title clear of the sticky header.
    el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    flashWhenLanded(el);

    if (reduce) {
      afterTheJumpLands(() => {
        if (jumps.current === jump) {
          lockedUntil.current = 0;
        }
      });
    }
  }, [domId]);

  return { active, scrollTo };
}
