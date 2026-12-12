import { composeStory } from "storybook/preview-api";
import { beforeAll } from "vitest";
import { page } from "vitest/browser";

// THE ORDER LIST'S STORY FILES DRAW THEIR PAGE ONCE BEFORE THEIR FIRST STORY'S CLOCK STARTS (#404) — a setup file of the
// story run (vitest.config.ts), doing nothing for any other story file.
//
// WHY. Every story file runs in a new iframe, so its FIRST story draws the page for the first time in that iframe: the
// style engine works out every style the page uses (Chakra's style props merged, sorted and hashed — later draws find
// them done) and every component runs for the first time. Measured on the order list (#404, the browser's own
// profiler): `Default`, a story with no play, took ~770 ms alone and ~340 ms once the page had been drawn before it —
// the difference all first-draw work in the story's own frame, no file fetched, nothing awaited. On a busy PC that work
// stretches with the load: `Default` took a median 2.0 s, 7.7 s at the 90th percentile and five times ran past the 15 s
// every story gets (the load loops of #399/#400, 92 runs), never by a fault of its own.
//
// WHAT. Once per file listed below, before its first story, the file's page is drawn as its meta draws it (its own
// providers, team and stubs) at the 1200×900 the story run gives a story with no viewport — the size of every first story
// these files have — then taken off the document; the first story's own start unmounts it, as every story unmounts the
// one before. Measured on the load loop (#404: the 7 order-list story files beside 4 heavy story files, 6 workers, 16
// busy cores): with it, 20 runs of 20 green, `Default` a median 1.0 s and at most 1.7 s, every first story of the 7
// files at most 2.9 s; without it (8 runs interleaved with those), `Default` a median 2.2 s and up to 6.0 s, and a first
// story up to 14.5 s.
//
// It is a FILE hook (`beforeAll`), not a Storybook loader: a loader runs inside each story's test, on the story's clock.
// The page is drawn from a second copy of the story file (a plain import, not the test run's own), which registers no
// tests; its shared modules — the page, the stubs, the fixtures — are the run's own, which is what gets warmed. It never
// fails a file: a fault is met again by the first story's own draw, which then reports it, and a draw still running after
// WARM_UP_LIMIT is left to end off the document while the stories start. ⚠ Never name the addon's project-annotations
// call in this file — the addon reads every setup file under .storybook/ for it (vitest.config.ts).

/** The story files whose first story drew the page near the 15 s cap — the order list's. */
const DRAWS_ITS_PAGE_FIRST = import.meta.glob("../src/pages/orders/SellerOrderList*.stories.tsx");

// addon-vitest's size for a story with no `viewport` (its DEFAULT_VIEWPORT_DIMENSIONS): the first story of every file
// above. Set before the draw — the iframe starts at vitest's own phone-wide default, where the page draws its phone
// layout and leaves the desktop's filter bar undrawn (measured: half the gain).
const STORY_WIDTH = 1200;
const STORY_HEIGHT = 900;

// Past this the stories start anyway (the hook's own limit, below, is above it).
const WARM_UP_LIMIT = 45_000;

type StoryFile = { default: Parameters<typeof composeStory>[1] };

async function drawThePage(load: () => Promise<unknown>, canvasElement: HTMLElement): Promise<void> {
  try {
    const file = (await load()) as StoryFile;
    const projectAnnotations = (globalThis as { globalProjectAnnotations?: Parameters<typeof composeStory>[3] })
      .globalProjectAnnotations;
    const warm = composeStory({}, file.default, undefined, projectAnnotations, "WarmUp");
    await page.viewport(STORY_WIDTH, STORY_HEIGHT);
    await warm.run({ canvasElement });
  } catch {
    // The first story draws through the same modules: it meets the fault and says what it is.
  }
}

// The first argument is vitest's fixtures (none here) — it must be written as a pattern; the file is the second.
beforeAll(async ({}, suite) => {
  const path = ("filepath" in suite ? suite : suite.file).filepath.replace(/\\/g, "/");
  const key = Object.keys(DRAWS_ITS_PAGE_FIRST).find((k) => path.endsWith(k.slice("..".length)));
  if (key === undefined) return;

  const canvasElement = document.createElement("div");
  document.body.appendChild(canvasElement);

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    drawThePage(DRAWS_ITS_PAGE_FIRST[key]!, canvasElement),
    new Promise<void>((resolve) => (timer = setTimeout(resolve, WARM_UP_LIMIT))),
  ]);
  clearTimeout(timer);
  // Off the document, drawn or not: the first story never finds this page beside its own (a draw still running ends on
  // its own). Its unmount waits in Storybook's cleanups, which the next story's start runs first.
  canvasElement.remove();
}, WARM_UP_LIMIT + 15_000);
