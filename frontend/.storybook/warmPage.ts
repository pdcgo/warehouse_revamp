import { composeStory } from "storybook/preview-api";
import { beforeAll } from "vitest";
import { page } from "vitest/browser";

// THE ORDER LIST'S, THE ORDER FORM'S, TWO ANALYTIC, THE PRODUCTS LIST'S AND THE PRODUCT PAGE'S STORY FILES DRAW THEIR
// PAGE ONCE BEFORE THEIR FIRST STORY'S CLOCK STARTS (#404, #424, #433, #486, #508) — a setup file of the story run
// (vitest.config.ts), doing nothing for any other story file.
//
// WHY. Every story file runs in a new iframe, so its FIRST story draws the page for the first time in that iframe: the
// style engine works out every style the page uses (Chakra's style props merged, sorted and hashed — later draws find
// them done) and every component runs for the first time. Measured on the order list (#404, the browser's own
// profiler): `Default`, a story with no play, took ~770 ms alone and ~340 ms once the page had been drawn before it —
// the difference all first-draw work in the story's own frame, no file fetched, nothing awaited. On a busy PC that work
// stretches with the load: `Default` took a median 2.0 s, 7.7 s at the 90th percentile and five times ran past the 15 s
// every story gets (the load loops of #399/#400, 92 runs), never by a fault of its own. The order form's files (#424)
// are the same shape, bigger: their first stories fill a whole order, and the form's first draw in the iframe, its
// stubbed reads answered, sat in them — alone, FormLock's *Locked while waiting* took a median 7.6 s against its file's
// second story's 4.1 s, and under load it once ran past the 15 s, on a load loop's cold first run (15.06 s, 8.5–9.8 s
// in its other 19 runs — #411).
//
// WHAT. Once per file listed below, before its first story, the file's page is drawn as its meta draws it (its own
// providers, team and stubs) at the 1200×900 the story run gives a story with no viewport — the size of every first
// story these files have — and left until it has stopped changing (its stubbed reads answered and drawn: nothing in it
// changed for QUIET_MS, or SETTLE_LIMIT passed), then taken off the document; the first story's own start unmounts it,
// as every story unmounts the one before. Measured on the load loop (#404: the 7 order-list story files beside 4 heavy
// story files, 6 workers, 16 busy cores): with it, 20 runs of 20 green, `Default` a median 1.0 s and at most 1.7 s,
// every first story of the 7 files at most 2.9 s; without it (8 runs interleaved with those), `Default` a median 2.2 s
// and up to 6.0 s, and a first story up to 14.5 s.
//
// The wait for the page to stop changing is the order form's (#424). Taken off the document as soon as it was drawn, as
// the order list's first was, the form left its first stories their time (alone, FormLock's first a median 7.6 s, as
// with no warm-up); left until it stops changing, 5.2 s, and the 19 files' first stories 43 s → 29 s together. On the
// load loop (#411's, Renders added: 10 order-form story files beside 5 heavy story files, 6 workers, 8 busy cores; the
// first two rounds cold — the story run's deps cache moved aside): with it, 20 runs of 20 green, the 10 files' first
// stories a median 3.1 s and at most 8.4 s (FormLock's, on a cold run); in the 6 rounds run beside the base, their
// first stories a median 3.3 s and at most 8.4 s against 3.8 s and 9.6 s (FormLock's first 8.1 s against 9.0 s), the
// order list's `Default` unchanged at 1.2 s, and the run no longer for it (154 s either side; the form's files, warm-up
// included, 243 s against 250 s). The warm-up itself takes ~1 s a file alone. With it, a first story finds the form
// drawn as its file's later stories do: alone, its Create button there in 0.26–0.66 s, as theirs, against 0.5–1.5 s
// without it.
//
// The Analytic composer's Expense and Inventory metrics files (#433) are the same case: across earlier cards' load
// loops their first story took a median 3.7 s and 2.5 s against ~0.8 s for their second, and each once ran past the
// 15 s (15.4 s, 16.2 s). Each of their stories draws its own routed page (a report's link), and their meta's
// `component` is one of those pages, a filled table (Ads by shop, Restock by product); their first story opens the
// empty composer and fills a table in its play. The meta's page is the one drawn — it holds the composer AND a table.
// Drawing the first story's render instead (composeStory of it, no play — the empty composer) was measured beside it:
// as good alone, less under load. Probe (3 runs a side, 4 workers, the test limit raised to 60 s): the first stories
// 3.8 / 2.5 s with no warm-up, 2.8 / 1.5 s after the meta's page (a warm-up of ~2.1 s a file), 2.6 / 1.7 s after the
// first story's render (~1.0 s). Load loop (#424's 15 files, 6 workers, 8 busy cores, rounds 1–2 cold), 6 rounds a
// side: a median 3.6 / 2.0 s with no warm-up, 2.5 / 1.4 s after the meta's page, 3.1 / 1.6 s after the first story's
// render. With the meta's page, 20 runs of 20 green, the two first stories at most 3.1 s and 1.7 s (3.8 s and 2.7 s
// without it), and the two files' own time, warm-up included, unchanged: 60 s a run either side.
//
// The product's page (#508): its index file's FIRST story, `Default`, ran past the 15 s once in a full run (19.0 s;
// a median 1.1 s over 49 runs) while `Mobile` after it took 1.2 s. The CPU-throttle probe (the file alone, Chrome at
// 10× slower, the warm-up throttled too, 4 rounds a side) put the time in the page's cold first draw: `Default` a median
// 9.2 s (7.8–10.2) with no warm-up, 5.0 s (4.8–5.8) after it, `Mobile` 3.5 s either way; the warm-up itself 7.2–9.7 s
// there. With it, 10 runs of 10 green at 10× under the real 15 s (`Default` 4.7–5.8 s). Unthrottled: `Default` 555 →
// 320 ms, the warm-up ~0.7 s, the file 0.86 → 1.3 s. Only the index file is listed: the page's other files' first
// stories peaked at 4.4 s across 110 full runs.
//
// It is a FILE hook (`beforeAll`), not a Storybook loader: a loader runs inside each story's test, on the story's clock.
// The page is drawn from a second copy of the story file (a plain import, not the test run's own), which registers no
// tests; its shared modules — the page, the stubs, the fixtures — are the run's own, which is what gets warmed. It never
// fails a file: a fault is met again by the first story's own draw, which then reports it, and a draw still running after
// WARM_UP_LIMIT is left to end off the document while the stories start. ⚠ Never name the addon's project-annotations
// call in this file — the addon reads every setup file under .storybook/ for it (vitest.config.ts).

/** Story files whose first story drew the page near the 15 s cap: #404 order list, #424 order form, #433 Analytic, #486
 * the products list, #508 the product's page. */
const DRAWS_ITS_PAGE_FIRST = import.meta.glob([
  "../src/pages/orders/index.stories.tsx",
  "../src/pages/orders/stories/*.stories.tsx",
  "../src/pages/order-create/**/*.stories.tsx",
  "../src/pages/analytic/expense.stories.tsx",
  "../src/pages/analytic/inventoryMetrics.stories.tsx",
  "../src/pages/products/stories/{Actions,Filters,Rows,TagEdit,Tags}.stories.tsx",
  "../src/pages/product-detail/index.stories.tsx",
]);

// addon-vitest's size for a story with no `viewport` (its DEFAULT_VIEWPORT_DIMENSIONS): the first story of every file
// above. Set before the draw — the iframe starts at vitest's own phone-wide default, where the page draws its phone
// layout and leaves the desktop's filter bar undrawn (measured: half the gain).
const STORY_WIDTH = 1200;
const STORY_HEIGHT = 900;

// Past this the stories start anyway (the hook's own limit, below, is above it).
const WARM_UP_LIMIT = 45_000;

type StoryFile = { default: Parameters<typeof composeStory>[1] };

/** Until nothing in `element` has changed for QUIET_MS (its stubbed reads answered and drawn), or SETTLE_LIMIT. */
const QUIET_MS = 150;
const SETTLE_LIMIT = 5_000;

function stopsChanging(element: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    let quiet: ReturnType<typeof setTimeout>;
    const done = () => {
      observer.disconnect();
      clearTimeout(quiet);
      clearTimeout(limit);
      resolve();
    };
    const observer = new MutationObserver(() => {
      clearTimeout(quiet);
      quiet = setTimeout(done, QUIET_MS);
    });
    observer.observe(element, { childList: true, subtree: true, attributes: true, characterData: true });
    quiet = setTimeout(done, QUIET_MS);
    const limit = setTimeout(done, SETTLE_LIMIT);
  });
}

async function drawThePage(load: () => Promise<unknown>, canvasElement: HTMLElement): Promise<void> {
  try {
    const file = (await load()) as StoryFile;
    const projectAnnotations = (globalThis as { globalProjectAnnotations?: Parameters<typeof composeStory>[3] })
      .globalProjectAnnotations;
    const warm = composeStory({}, file.default, undefined, projectAnnotations, "WarmUp");
    await page.viewport(STORY_WIDTH, STORY_HEIGHT);
    await warm.run({ canvasElement });
    await stopsChanging(canvasElement);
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
