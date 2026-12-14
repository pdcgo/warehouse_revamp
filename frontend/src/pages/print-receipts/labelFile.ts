import { queryOptions } from "@tanstack/react-query";
import type { PDFDocumentLoadingTask, PDFWorker } from "pdfjs-dist";

import { orderClient } from "../../api/clients";
import { OrderLabelReason } from "../../gen/warehouse/selling/v1/order_pb";

// EACH ORDER'S LABEL, AS A PICTURE THE PAGE CAN DRAW AND PRINT (the-print-page-previews-each-label) — the seller's file,
// read through OrderLabels with that one order (the order's own file, the viewer's read: nothing is recorded), then
// drawn in the browser: a PDF through pdf.js, page by page; a photo as it is. Each page becomes an image at print
// resolution, and the page knows how far down it is inked — what is under that is blank paper, which the print page
// cuts so the SKU list and the warning have a place.
//
// ⚠ ONE READ PER ORDER — there is no read of many orders' files (an-interim-read-is-marked); `pending.ts` marks it.

/** One page of an order's label, drawn. */
export interface LabelPage {
  /** A `data:` URL of the page — a PNG drawn from the PDF, or the photo itself. */
  src: string;
  /** The picture's size in px. */
  width: number;
  height: number;
  /** How far down, in px, the page is inked; the rest is blank. A photo is inked to its foot. */
  content: number;
}

/** Why a label could not be drawn: the server's reason, or the file itself. */
export type LabelTrouble = "notShippedHere" | "noLabel" | "unreadable";

export class LabelError extends Error {
  constructor(readonly trouble: LabelTrouble) {
    super(trouble);
  }
}

// What a label page is drawn at: 10 px a millimetre (254 dpi) — finer than a 203 dpi label printer, so the bars print
// as sharp as the file has them.
const PX_PER_MM = 10;
const MM_PER_PT = 25.4 / 72;
// A pixel darker than this, in any channel, is ink; lighter is the paper (a scan's grey, a JPEG's noise).
const INK = 200;

// pdf.js is loaded the first time a label is read — only this page needs it, and it is large. Its worker's script is a
// file of its own, named by a URL.
let workerSrc: Promise<string> | undefined;
function loadWorkerSrc() {
  workerSrc ??= import("pdfjs-dist/build/pdf.worker.min.mjs?url").then((src) => src.default);
  return workerSrc;
}
let pdfjs: Promise<typeof import("pdfjs-dist")> | undefined;
function loadPdfjs() {
  pdfjs ??= Promise.all([import("pdfjs-dist"), loadWorkerSrc()]).then(([lib, src]) => {
    lib.GlobalWorkerOptions.workerSrc = src;
    return lib;
  });
  return pdfjs;
}

// ONE pdf.js WORKER FOR THE PAGE — pdf.js starts a worker of its own for every document it is given without one, and that
// start (with the document's parse) was 1.4 s of a label's 2.8 s on a quiet PC and 2.8–7.7 s on a busy one, while the
// draw itself took ≤ 0.3 s (#386). So the page's labels share one, kept while the page is open (`holdLabelWorker`) and
// ended once the page is gone AND every PDF it opened is closed — a draw still running when the page closes finishes on
// it, and pdf.js frees a document's fonts only on the worker's answer to its close. Each document is closed after its
// draw, as before.
//
// It starts with the page's first label READ (never earlier — pdf.js stays out of the app's first paint), so its cold
// start runs while the label's file is fetched; and its script starts loading BESIDE pdf.js's own import, as a Web
// Worker handed to pdf.js (its `port`), so the two cold starts — the import on the page, the worker's script on its own
// thread — overlap instead of following each other (#390: on a busy PC the first label waited 2–8 s for the import, THEN
// 3.6–5.5 s for the worker). A page that may not start one itself (its CSP) gets pdf.js's own.
interface PageWorker {
  pdf: PDFWorker;
  /** The Web Worker under it, when this file started it — pdf.js never ends a worker it was handed. */
  web?: Worker;
  /** Rejects when that worker's script cannot start: a document waiting on it is unreadable, not waiting forever. */
  failed: Promise<never>;
}
let worker: Promise<PageWorker> | undefined;
let pagesOpen = 0;
let pdfsOpen = 0;

function pageWorker(): Promise<PageWorker> {
  if (worker) return worker;

  const mine: Promise<PageWorker> = (async () => {
    const src = await loadWorkerSrc();
    let web: Worker | undefined;
    try {
      web = new Worker(src, { type: "module" });
    } catch {
      web = undefined;
    }
    const failed = new Promise<never>((_, reject) => {
      web?.addEventListener(
        "error",
        () => {
          // Its script did not start: the labels waiting on it give up, and the next label starts a worker afresh.
          if (worker === mine) worker = undefined;
          web?.terminate();
          void mine.then((w) => w.pdf.destroy(), () => undefined);
          reject(new LabelError("unreadable"));
        },
        { once: true },
      );
    });
    failed.catch(() => undefined);

    const lib = await loadPdfjs();
    return { pdf: web ? lib.PDFWorker.create({ port: web }) : new lib.PDFWorker(), web, failed };
  })();
  worker = mine;
  return mine;
}

function endWorkerIfIdle() {
  if (pagesOpen > 0 || pdfsOpen > 0 || !worker) return;
  const ending = worker;
  worker = undefined;
  void ending.then(
    (w) => {
      w.pdf.destroy();
      w.web?.terminate();
    },
    () => undefined,
  );
}

/** A label is read on an open page: its worker starts now, while the label's file is fetched. */
function startWorkerEarly() {
  if (pagesOpen > 0) void pageWorker().catch(() => undefined);
}

/** The print page holds the labels' pdf.js worker while it is open: `useEffect(() => holdLabelWorker(), [])`. */
export function holdLabelWorker(): () => void {
  pagesOpen++;
  let held = true;

  return () => {
    if (!held) return;
    held = false;
    pagesOpen--;
    endWorkerIfIdle();
  };
}

/**
 * A drawn (or unreadable) PDF closed — without the label waiting for it; the worker may end once it is. A worker whose
 * script failed never answers the close, so it is not waited for.
 */
async function closePdf(task: PDFDocumentLoadingTask | undefined, failed: Promise<never> | undefined) {
  try {
    await (failed ? Promise.race([task?.destroy(), failed]) : task?.destroy());
  } catch {
    // A document that never opened has nothing more to close.
  } finally {
    pdfsOpen--;
    endWorkerIfIdle();
  }
}

/** A PDF starts `%PDF` — within its first kilobyte, for a file with something before it. */
function isPdf(bytes: Uint8Array): boolean {
  const end = Math.min(bytes.length - 3, 1024);
  for (let i = 0; i < end; i++) {
    if (bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 && bytes[i + 3] === 0x46) return true;
  }
  return false;
}

/** The last inked row, counted from the top — 0 when the page is blank. */
function inkedTo(ctx: CanvasRenderingContext2D, width: number, height: number): number {
  const data = ctx.getImageData(0, 0, width, height).data;
  for (let y = height - 1; y >= 0; y--) {
    const row = y * width * 4;
    for (let x = 0; x < width; x++) {
      const i = row + x * 4;
      if (data[i]! < INK || data[i + 1]! < INK || data[i + 2]! < INK) return y + 1;
    }
  }
  return 0;
}

async function drawPdf(bytes: Uint8Array): Promise<LabelPage[]> {
  pdfsOpen++;
  let task: PDFDocumentLoadingTask | undefined;
  let failed: Promise<never> | undefined;

  try {
    const shared = pageWorker();
    const lib = await loadPdfjs();
    const pageWorkerNow = await shared;
    failed = pageWorkerNow.failed;
    // The page's worker, not one of the document's own — closing the document leaves it running for the next label.
    task = lib.getDocument({ data: bytes, worker: pageWorkerNow.pdf });
    const doc = await Promise.race([task.promise, failed]);

    const pages: LabelPage[] = [];
    for (let n = 1; n <= doc.numPages; n++) {
      const page = await doc.getPage(n);
      const size = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: (size.width * MM_PER_PT * PX_PER_MM) / size.width });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (!ctx) throw new LabelError("unreadable");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, viewport }).promise;

      pages.push({
        src: canvas.toDataURL("image/png"),
        width: canvas.width,
        height: canvas.height,
        content: inkedTo(ctx, canvas.width, canvas.height),
      });
      page.cleanup();
    }
    return pages;
  } finally {
    void closePdf(task, failed);
  }
}

async function drawPhoto(bytes: Uint8Array, type: string): Promise<LabelPage[]> {
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new LabelError("unreadable"));
    reader.readAsDataURL(new Blob([bytes as BlobPart], { type: type || "image/png" }));
  });
  const image = new Image();
  image.src = src;
  await image.decode();

  return [{ src, width: image.naturalWidth, height: image.naturalHeight, content: image.naturalHeight }];
}

/** A label file's bytes, drawn — every page of a PDF, or the one photo. */
export async function drawLabel(bytes: Uint8Array, type = ""): Promise<LabelPage[]> {
  try {
    const pages = isPdf(bytes) ? await drawPdf(bytes) : await drawPhoto(bytes, type);
    if (pages.length === 0) throw new LabelError("unreadable");
    return pages;
  } catch (err) {
    throw err instanceof LabelError ? err : new LabelError("unreadable");
  }
}

// THREE AT A TIME — fifty orders are fifty reads and fifty drawings; all at once they would fight for the page.
const RUNNING_AT_ONCE = 3;
let running = 0;
const waiting: (() => void)[] = [];

async function inTurn<T>(work: () => Promise<T>): Promise<T> {
  if (running >= RUNNING_AT_ONCE) await new Promise<void>((resolve) => waiting.push(resolve));
  running++;
  try {
    return await work();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

const TROUBLE: Partial<Record<OrderLabelReason, LabelTrouble>> = {
  [OrderLabelReason.NOT_SHIPPED_HERE]: "notShippedHere",
  [OrderLabelReason.NO_LABEL]: "noLabel",
  [OrderLabelReason.UNREADABLE]: "unreadable",
};

/**
 * ONE ORDER'S LABEL, drawn — for `useQueries`, one per order on the print; asked only for an order the page knows has a
 * file. `gcTime: 0`: the drawn pages are a few hundred kilobytes each and nothing else reads them, so they go with the
 * page. Not under the orders' key, so a print's re-read of the orders never draws the labels again.
 */
export function labelPagesQuery(teamId: bigint | undefined, orderId: bigint, enabled: boolean) {
  return queryOptions({
    queryKey: ["print-receipts", "label", teamId?.toString() ?? "", orderId.toString()],
    enabled: enabled && teamId !== undefined,
    gcTime: 0,
    retry: false,
    queryFn: ({ signal }) =>
      inTurn(async () => {
        startWorkerEarly();
        const res = await orderClient.orderLabels({ teamId: teamId!, orderIds: [orderId], recordPrint: false }, { signal });
        const result = res.results[0];
        if (!result?.included || !res.url) {
          throw new LabelError((result && TROUBLE[result.reason]) ?? "unreadable");
        }

        let answer: Response;
        try {
          answer = await fetch(res.url, { signal });
        } catch {
          throw new LabelError("unreadable");
        }
        if (!answer.ok) throw new LabelError("unreadable");

        return drawLabel(new Uint8Array(await answer.arrayBuffer()), answer.headers.get("content-type") ?? "");
      }),
  });
}
