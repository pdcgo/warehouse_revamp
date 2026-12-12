import { afterAll, beforeAll } from "vitest";

// THE PRINT PAGE'S STORY FILES START pdf.js BEFORE THEIR FIRST STORY'S CLOCK STARTS (#400) — a setup file of the story
// run (vitest.config.ts), doing nothing for any other story file.
//
// WHY. The print page draws each label through pdf.js (`pages/print-receipts/labelFile.ts`): its module is large and
// imported only when a label is drawn, and its drawing happens in a worker of its own, which the page starts at its
// first label and ends when the page closes. Every story file runs in a new iframe, so each print story file's FIRST
// story paid the import inside its own 15 s — on a busy PC, with the run's module cache on, Print's first story took a
// median 11.5 s and up to the cap (#400's load loop: Print red in 7 runs of 12, Ticks in 2) — and every story paid a
// worker start, since every story opens the page anew: with only the import done beforehand, a label still missed the
// stories' 10 s label wait now and then (4 stories in 20 runs).
//
// WHAT. Once per print story file, before its first story, the page's own `labelFile.ts` draws one label (a synthetic
// file of .storybook/labelFiles) with the worker held (`holdLabelWorker`) until the file's last story has run. So pdf.js
// is imported, its worker is running and has drawn a document, and every story's page draws on that same worker — as a
// page does for all its labels — instead of starting one. The worker's start and end with the page stay pinned by
// `labelFile.test.ts`; the stories pin the screen. Measured on the load loop (#400, 20 runs): the 8 print files green
// in 20 of 20, every print story at most 4.5 s, Print's first a median 3.4 s.
//
// It is a FILE hook (`beforeAll`), not a Storybook loader: a loader runs inside each story's test, on the story's clock.
// It never fails a file: a fault in the warm-up is met again by the story's own draw, which then reports it, and a
// warm-up still running after WARM_UP_LIMIT is left to finish in the background. ⚠ Never name the addon's
// project-annotations call in this file — the addon reads every setup file under .storybook/ for it (vitest.config.ts).

/** The story files that draw PDF labels: the print page's own (pick-queue's print stories draw a PHOTO, never pdf.js). */
const DRAWS_PDF_LABELS = /[\\/]src[\\/]pages[\\/]print-receipts[\\/](?:.+[\\/])?[^\\/]+\.stories\.tsx$/;

// Past this the stories start anyway (the hook's own limit, below, is above it).
const WARM_UP_LIMIT = 45_000;

/** The file's hold on the page's worker — released once its last story has run. */
let release: (() => void) | undefined;

async function warmPdfjs(): Promise<void> {
  try {
    // Imported here, not at the top: only a print story file loads them (its stories import the same modules).
    const [labels, files] = await Promise.all([import("../src/pages/print-receipts/labelFile"), import("./labelFiles")]);
    release = labels.holdLabelWorker();
    const answer = await fetch(files.LABEL_FILES["doc-103"]!);
    await labels.drawLabel(new Uint8Array(await answer.arrayBuffer()), "application/pdf");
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
