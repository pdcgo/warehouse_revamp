import { useEffect, useState, useSyncExternalStore } from "react";

// The fact BOTH shells need, and neither owns: `useIsMobile` decides which one mounts. It lives out here because a copy
// in each shell is a copy that drifts — and the second one drifting is invisible, since you only ever see one shell at a
// time.
//
// ⚠ NO PAGE HAS A CANVAS OF ITS OWN (owner, on the batch page, every-page-is-on-one-canvas). A route-chosen grey canvas
// (`usesGreyCanvas`) painted the batch page
// alone, from the repo's first commit and no decision; every other detail page is white, and the batch page is their
// shape. Both shells leave <main> unpainted, so every page sits on the app's own ground.

// The breakpoint the shell splits on — Chakra's `md` (48em), minus a hair, so this and a `hideFrom`
// /`hideBelow` inside a page can never disagree about which side of it we are on.
const MOBILE_QUERY = "(max-width: 47.9375em)";

/**
 * True on a narrow screen — the one decision that picks DesktopLayout or MobileLayout.
 *
 * ⚠ THIS IS A JS BREAKPOINT, NOT `hideFrom`/`hideBelow`, and that is the whole point of the split.
 * Hiding one shell with CSS mounts BOTH: two `<Outlet/>`s rendering every page twice, two
 * `navigation` landmarks, and two of every `data-testid` the e2e reach for. The mobile shell is a
 * different structure rather than a restyled one, so exactly one of them may exist.
 *
 * The cost is a re-mount when the viewport crosses 768px. That happens when someone drags a desktop
 * window; it does not happen on a phone.
 */
export function useIsMobile(): boolean {
  return useMatches(MOBILE_QUERY);
}

// A PAGE THAT FILLS THE PHONE'S SCREEN (a-phones-tab-button-sits-at-the-foot) — its root carries `FILLS_PHONE` and
// `flex="1"`, and then stands at least as tall as the room over the tab bar, so something in it can sit at the foot
// (`mt="auto"`) while the page is short and follow the content once it is long. Opt-in, by the page's own mark: the
// shell lays out every other page as plain blocks, as before. MobileLayout's gutter reads it, and Storybook's page gutter.
export const FILLS_PHONE = { "data-fills-phone": "" } as const;

/** The gutter's half of it — `minHeight` is the room the frame has: all of <main> in the app, the window in a story. */
export const fillsPhoneCss = (minHeight: string) => ({
  "&:has(> [data-fills-phone])": { display: "flex", flexDirection: "column", minHeight },
});

// A PAGE'S ACT AT THE FOOT TAKES THE TAB BAR'S PLACE (a-foot-button-takes-the-tab-bars-place) — a page that keeps a
// button at the foot of a phone's screen (components/chrome/PhoneFoot) holds the foot while it is mounted, and
// MobileLayout draws no tab bar meanwhile. Counted, so two holders and one leaving still hold it.
let footHolders = 0;
const footListeners = new Set<() => void>();
const footChanged = () => footListeners.forEach((l) => l());

/** Hold the phone's foot; the answer lets go — an effect's body and its cleanup. */
export function holdPhoneFoot(): () => void {
  footHolders += 1;
  footChanged();

  return () => {
    footHolders -= 1;
    footChanged();
  };
}

/**
 * A PAGE WITH NO TAB BAR ON A PHONE, on every one of its tabs (a-phone-detail-page-has-no-tab-bar) — its acts are at the
 * foot on one tab, and the bar must not come and go as the tabs are switched.
 */
export function useHoldsPhoneFoot(active: boolean): void {
  useEffect(() => (active ? holdPhoneFoot() : undefined), [active]);
}

/** True while a page holds the foot of the phone's screen. */
export function usePhoneFootHeld(): boolean {
  return useSyncExternalStore(
    (listener) => {
      footListeners.add(listener);

      return () => footListeners.delete(listener);
    },
    () => footHolders > 0,
  );
}

// A screen 1440px wide or more — 90em (owner, on the warehouse order list, a-rows-button-shows-only-from-1440). Not a
// Chakra breakpoint
// (`xl` is 1280, `2xl` 1536), so it is named here, once.
const WIDE_QUERY = "(min-width: 90em)";

/** True on a screen at least 1440px wide — where a list row has room for its one step button beside its ⋯. */
export function useIsWide(): boolean {
  return useMatches(WIDE_QUERY);
}

/** Whether a media query matches, kept current as the window changes. */
function useMatches(media: string): boolean {
  // Read synchronously on the first render, so the app never paints the wrong side for a frame.
  const [matches, setMatches] = useState(() => window.matchMedia(media).matches);

  useEffect(() => {
    const query = window.matchMedia(media);
    const onChange = (event: MediaQueryListEvent) => setMatches(event.matches);

    // Re-read on mount too: the viewport can have changed between the initial state and the effect.
    setMatches(query.matches);
    query.addEventListener("change", onChange);

    return () => query.removeEventListener("change", onChange);
  }, [media]);

  return matches;
}
