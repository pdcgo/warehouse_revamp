import { expect, screen, waitFor } from "storybook/test";

import { nextFrame } from "../chrome/rowMenuStory";

// STORY-ONLY — reading a toast the page put up (Toaster.tsx). Imported by `*.stories.tsx` only.
//
// zag SHOWS a toast in frames: it is in the page the moment it is created, but it mounts in a requestAnimationFrame
// (`data-mounted` turns its opacity on), and its time (2 s for a success) is counted from its creation and checked on
// frames (`setRafTimeout`). When the browser draws no frame for longer than that — a starved compositor on a loaded PC,
// held 3.5 s on purpose by the held-frame probe — zag shuts the toast in the first frame that comes: it was never seen,
// or seen for a frame, and it leaves the page 200 ms later. A story reading it after the wait (5 s of clock from before
// the frame stopped, or a wait for something else that left in that same late frame) went red with *Unable to find*
// (#437, found by #428's probe). So the kit watches the frames while a toast is up and notes each toast zag shut after a
// frame came that late — its words. At a normal speed none is noted, and the toast must show.

const ROOT = '[data-scope="toast"][data-part="root"]';
/** A frame later than this after the one before, and the browser was not drawing — one comes every ~17 ms. */
const STARVED_MS = 1000;

/** The toasts zag shut after a frame that came `STARVED_MS` late: their words (title, description) and when. */
const shutStarved: { words: string[]; at: number }[] = [];
/** Each toast up: the longest wait for a frame in its life. */
const longestGap = new WeakMap<Element, number>();
/** Toasts already shut (noted or not). */
const shut = new WeakSet<Element>();
let lastFrame = 0;
let ticking = false;

/** One frame while a toast is up: the wait since the last, onto every toast up; stops when none is. */
function tick(): void {
  const now = performance.now();
  const gap = now - lastFrame;
  lastFrame = now;
  const roots = document.querySelectorAll(ROOT);
  for (const root of roots) longestGap.set(root, Math.max(longestGap.get(root) ?? 0, gap));
  if (roots.length === 0) {
    ticking = false;
    return;
  }
  requestAnimationFrame(tick);
}

const wordsOf = (root: Element) =>
  [...root.querySelectorAll('[data-part="title"], [data-part="description"]')].map((el) => (el.textContent ?? "").replace(/\s+/g, " ").trim());

new MutationObserver((records) => {
  for (const { type, target, addedNodes } of records) {
    if (type === "childList") {
      if (!ticking && [...addedNodes].some((n) => n instanceof Element && n.matches(ROOT))) {
        ticking = true;
        lastFrame = performance.now();
        requestAnimationFrame(tick);
      }
      continue;
    }
    const root = target as Element;
    if (shut.has(root) || !root.matches(ROOT) || root.getAttribute("data-state") !== "closed") continue;
    shut.add(root);
    const gap = Math.max(longestGap.get(root) ?? 0, performance.now() - lastFrame);
    if (gap >= STARVED_MS) shutStarved.push({ words: wordsOf(root), at: performance.now() });
  }
}).observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ["data-state"] });

/** A toast saying `text` was shut after a starved frame since `since`. */
const saidStarved = (text: string | RegExp, since: number) =>
  shutStarved.some((s) => s.at >= since && s.words.some((w) => (typeof text === "string" ? w === text : text.test(w))));

/**
 * A TOAST SAYS `text` — the page put up a toast with those words (its title or description), and it shows: waited for
 * by its frame first while it does not show yet, then by the clock (as the layer kits since #428). Taken as said, too,
 * when zag shut it in the last 10 s after a frame came over a second late — its time ran out while the browser drew
 * nothing; at a normal speed it must show. Several toasts with those words (an earlier story's may still be up): one of
 * them shows (#441 — the stories' `findAllByText(…).length > 0` reads).
 */
export async function toastSays(text: string | RegExp): Promise<void> {
  const since = performance.now() - 10_000;
  const shows = (el: HTMLElement) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (!screen.queryAllByText(text).some(shows) && !saidStarved(text, since)) await nextFrame();
  await waitFor(
    () => {
      if (saidStarved(text, since)) return;
      const said = screen.getAllByText(text);
      expect(said.find(shows) ?? said[0]).toBeVisible();
    },
    { timeout: 5000 },
  );
}
