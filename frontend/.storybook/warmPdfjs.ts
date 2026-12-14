import { afterAll, beforeAll } from "vitest";

// THE PRINT PAGE'S STORY FILES START pdf.js AND READ EVERY LABEL FILE BEFORE THEIR FIRST STORY'S CLOCK STARTS (#400,
// #426) — a setup file of the story run (vitest.config.ts), doing nothing for any other story file.
//
// WHY. The print page draws each label through pdf.js (`pages/print-receipts/labelFile.ts`): its module is large and
// imported only when a label is drawn, and its drawing happens in a worker of its own, which the page starts at its
// first label and ends when the page closes. Every story file runs in a new iframe, so each print story file's FIRST
// story paid the import inside its own 15 s — on a busy PC, with the run's module cache on, Print's first story took a
// median 11.5 s and up to the cap (#400's load loop: Print red in 7 runs of 12, Ticks in 2) — and every story paid a
// worker start, since every story opens the page anew: with only the import done beforehand, a label still missed the
// stories' 10 s label wait now and then (4 stories in 20 runs).
// Two more waits reached a first story under load (#426's load loops: the print files beside 12 other story files,
// 6 workers, 8–16 busy cores and other cards' story loops, a timeline of every worker, label read and drawn page):
//   - the warm-up itself: the worker's cold start (`new Worker` to its first message) took a median 0.8 s but up to
//     50 s, behind pdf.js's own import (its first byte up to 9.8 s), and twice in 149 file runs the warm-up ran past its
//     old 45 s limit (46.4 s, 50.8 s) — the stories started on a worker still starting, and #418's Settings' first
//     story drew its labels only at 6.0 s of its 10 s wait;
//   - a label file's FIRST read in the iframe: the warm-up read only the label it draws, so the others were first read
//     by a story, from the server — up to 8.3 s under load, while the warm-up's label came back from the tab's cache:
//     one first story drew its labels at 8.6 s of its 10 s wait, and #418's loop had a file's first two stories miss it
//     (the second story reads the same files again: the first one's reads were cut off with its page).
//
// WHAT. Once per print story file, before its first story: every label file of .storybook/labelFiles is read to its
// end — the run keeps each in the tab's cache (runCachePlugin.ts), so no story's label read waits on the server — and
// the page's own `labelFile.ts` draws one of them with the worker held (`holdLabelWorker`) until the file's last story
// has run. So pdf.js is imported, its worker is running and has drawn a document, and every story's page draws on that
// same worker — as a page does for all its labels — instead of starting one. The worker's start and end with the page
// stay pinned by `labelFile.test.ts`; the stories pin the screen. Measured on #400's load loop (20 runs): the 8 print
// files green in 20 of 20, every print story at most 4.5 s, Print's first a median 3.4 s.
//
// It is a FILE hook (`beforeAll`), not a Storybook loader: a loader runs inside each story's test, on the story's clock.
// It never fails a file: a fault in the warm-up is met again by the story's own draw, which then reports it (a label
// file that could not be read is read again by its story), and a warm-up still running after WARM_UP_LIMIT is left to
// finish in the background. ⚠ Never name the addon's project-annotations call in this file — the addon reads every
// setup file under .storybook/ for it (vitest.config.ts).

/** The story files that draw PDF labels: the print page's own (pick-queue's print stories draw a PHOTO, never pdf.js). */
const DRAWS_PDF_LABELS = /[\\/]src[\\/]pages[\\/]print-receipts[\\/](?:.+[\\/])?[^\\/]+\.stories\.tsx$/;

// Past this the stories start anyway (the hook's own limit, below, is above it): more than twice the longest warm-up
// measured under load (50.8 s, #426) — most files' warm-up takes 1–8 s, and the wait costs only a file whose pdf.js is
// slow to start, which would otherwise spend it inside its first stories' 15 s.
const WARM_UP_LIMIT = 120_000;

/** The label the warm-up draws — the others are only read. */
const DRAWN = "doc-103";

/** The file's hold on the page's worker — released once its last story has run. */
let release: (() => void) | undefined;

async function warmPdfjs(): Promise<void> {
  try {
    // Imported here, not at the top: only a print story file loads them (its stories import the same modules).
    const [labels, files] = await Promise.all([import("../src/pages/print-receipts/labelFile"), import("./labelFiles")]);
    release = labels.holdLabelWorker();
    // Every label file at once, each read to its end — a story's read of it is then the tab's cache, not the server.
    const read = new Map(
      Object.entries(files.LABEL_FILES).map(([doc, url]) => [doc, fetch(url).then((answer) => answer.arrayBuffer())]),
    );
    await Promise.allSettled([
      read.get(DRAWN)!.then((bytes) => labels.drawLabel(new Uint8Array(bytes), "application/pdf")),
      ...read.values(),
    ]);
  } catch {
    // The page draws through the same modules: its story meets the fault and says what it is.
  }
}

// The first argument is vitest's fixtures (none here) — it must be written as a pattern; the file is the second.
beforeAll(async ({}, suite) => {
  const file = "filepath" in suite ? suite : suite.file;
  if (!DRAWS_PDF_LABELS.test(file.filepath)) return;

  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([warmPdfjs(), new Promise<void>((resolve) => (timer = setTimeout(resolve, WARM_UP_LIMIT)))]);
  clearTimeout(timer);
}, WARM_UP_LIMIT + 15_000);

afterAll(() => {
  release?.();
  release = undefined;
});
