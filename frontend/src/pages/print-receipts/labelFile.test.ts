import { beforeEach, describe, expect, it, vi } from "vitest";

// ONE pdf.js WORKER FOR THE PRINT PAGE (#390) — every label's PDF is drawn on the page's one worker, started with the
// page's first label read — its script beside pdf.js's own import, as a Web Worker handed to pdf.js — and ended once the
// page is closed and its last PDF closed; never a worker per label, which pdf.js starts for a document given none (that
// start was most of a label's wait — labelFile.ts). pdf.js stands in here as a fake that counts the workers started: the
// Web Workers this file starts, and the ones pdf.js would start itself (a PDFWorker with no port, or a document given no
// worker). `npm run test:unit` (plain Node — a fake canvas stands in for the page's).

const pdf = vi.hoisted(() => ({
  /** Workers started: a Web Worker of pdf.js's script, or one pdf.js starts itself. */
  started: 0,
  /** Web Workers ended (`terminate`) — pdf.js never ends one it was handed as its port. */
  terminated: 0,
  /** pdf.js's PDFWorkers destroyed. */
  destroyed: 0,
  /** The PDFWorkers handed a Web Worker as their port. */
  ported: 0,
  /** The worker each document was given, in order. */
  given: [] as unknown[],
  closed: 0,
  /** While set, a document opens only once it settles — a draw still running. */
  hold: undefined as Promise<void> | undefined,
  /** While set, pdf.js itself loads only once it settles — its import still running (the file's FIRST import only). */
  importing: undefined as Promise<void> | undefined,
  /** The Web Workers started, to fail one. */
  webs: [] as { fail: () => void }[],
  /** Set: `new Worker` throws, as on a page whose CSP forbids it. */
  noWorkers: false,
}));

vi.mock("pdfjs-dist", async () => {
  await pdf.importing;

  class PDFWorker {
    /** pdf.js's door for a worker it is handed (a port it has not seen: a new PDFWorker). */
    static create(params: { port?: { dead?: boolean } }) {
      return new PDFWorker(params);
    }
    destroyed = false;
    port: { dead?: boolean } | undefined;
    constructor({ port }: { port?: { dead?: boolean } } = {}) {
      this.port = port;
      if (port) pdf.ported++;
      else pdf.started++;
    }
    destroy() {
      this.destroyed = true;
      pdf.destroyed++;
    }
  }
  const page = {
    getViewport: ({ scale }: { scale: number }) => ({ width: 10 * scale, height: 15 * scale }),
    render: () => ({ promise: Promise.resolve() }),
    cleanup: () => undefined,
  };

  return {
    GlobalWorkerOptions: { workerSrc: "" },
    PDFWorker,
    getDocument: ({ data, worker }: { data: Uint8Array; worker?: PDFWorker }) => {
      // What pdf.js does with a document given no worker: starts one of its own, ended with the document.
      const own = worker ? undefined : new PDFWorker();
      pdf.given.push(worker);
      const broken = new TextDecoder().decode(data).includes("BROKEN");

      return {
        promise: (pdf.hold ?? Promise.resolve()).then(() => {
          if (broken) throw new Error("Invalid PDF structure.");
          return { numPages: 1, getPage: async () => page };
        }),
        destroy: async () => {
          pdf.closed++;
          // A worker whose script failed never answers the close.
          if (worker?.port?.dead) await new Promise(() => undefined);
          own?.destroy();
        },
      };
    },
  };
});
vi.mock("pdfjs-dist/build/pdf.worker.min.mjs?url", () => ({ default: "/pdf.worker.min.mjs" }));

const read = vi.hoisted(() => ({ answer: undefined as Promise<void> | undefined }));
vi.mock("../../api/clients", () => ({
  orderClient: {
    orderLabels: async () => {
      await read.answer;
      return { results: [{ included: true, reason: 0 }], url: "https://files.example/label.pdf" };
    },
  },
}));

class FakeWorker {
  #onError: (() => void) | undefined;
  dead = false;
  constructor() {
    if (pdf.noWorkers) throw new Error("SecurityError: the page may not start a worker");
    pdf.started++;
    pdf.webs.push({
      fail: () => {
        this.dead = true;
        this.#onError?.();
      },
    });
  }
  addEventListener(type: string, listener: () => void) {
    if (type === "error") this.#onError = listener;
  }
  terminate() {
    pdf.terminated++;
  }
}
vi.stubGlobal("Worker", FakeWorker);
vi.stubGlobal("document", {
  createElement: () => ({
    width: 0,
    height: 0,
    getContext: () => ({
      fillStyle: "",
      fillRect: () => undefined,
      getImageData: (_x: number, _y: number, width: number, height: number) => ({
        data: new Uint8ClampedArray(width * height * 4).fill(255),
      }),
    }),
    toDataURL: () => "data:image/png;base64,",
  }),
});

const PDF = new TextEncoder().encode("%PDF-1.7 a label");
const BROKEN_PDF = new TextEncoder().encode("%PDF-1.7 BROKEN");
vi.stubGlobal("fetch", async () => ({
  ok: true,
  arrayBuffer: async () => PDF.slice().buffer,
  headers: { get: () => "application/pdf" },
}));

/**
 * Every pending promise settled — a document is closed after its draw, without the label waiting for it. Not for a
 * start: pdf.js's worker URL is a dynamic import, which can take longer than one turn on a busy run — `vi.waitFor` it.
 */
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));
/** A promise and its resolve, for holding a fake's answer. */
function gate(): { promise: Promise<void>; open: () => void } {
  let open!: () => void;
  const promise = new Promise<void>((resolve) => (open = resolve));
  return { promise, open };
}

let label: typeof import("./labelFile");

beforeEach(async () => {
  Object.assign(pdf, {
    started: 0,
    terminated: 0,
    destroyed: 0,
    ported: 0,
    given: [],
    closed: 0,
    hold: undefined,
    importing: undefined,
    webs: [],
    noWorkers: false,
  });
  read.answer = undefined;
  // A fresh labelFile.ts and a fresh pdf.js — the page's worker and the loaded pdf.js are module state. A fresh import is
  // a cold one (the generated order types behind it): on a busy PC, past vitest's 10 s for a hook — 60 s, as #395.
  vi.resetModules();
  label = await import("./labelFile");
}, 60_000);

/** One order's label read and drawn, as the page's query reads it. */
function readLabel(orderId: bigint) {
  const query = label.labelPagesQuery(11n, orderId, true);
  return (query.queryFn as (ctx: { signal: AbortSignal }) => Promise<unknown>)({ signal: new AbortController().signal });
}

describe("the print page's labels share one pdf.js worker", { timeout: 30_000 }, () => {
  // FIRST: pdf.js's mock is built once per file (vi.resetModules keeps it), so `pdf.importing` holds only the first
  // import of it — this one.
  it("the worker's script starts loading BESIDE pdf.js's import, not after it", async () => {
    const importing = gate();
    pdf.importing = importing.promise;
    const release = label.holdLabelWorker();

    const drawing = label.drawLabel(PDF);
    // pdf.js itself is still loading, and the worker is already starting.
    await vi.waitFor(() => expect(pdf.started).toBe(1), { timeout: 10_000 });
    expect(pdf.ported).toBe(0);

    importing.open();
    await expect(drawing).resolves.toHaveLength(1);
    expect(pdf.ported).toBe(1);
    expect(pdf.started).toBe(1);
    release();
  });

  it("three labels drawn at once start ONE worker, handed to pdf.js and given to every document; each document is closed after its draw", async () => {
    const release = label.holdLabelWorker();

    const drawn = await Promise.all([PDF, PDF, PDF].map((bytes) => label.drawLabel(bytes)));
    await settled();

    expect(drawn.map((pages) => pages.length)).toEqual([1, 1, 1]);
    expect(pdf.started).toBe(1);
    expect(pdf.ported).toBe(1);
    expect(pdf.given).toHaveLength(3);
    expect(pdf.given[0]).toBeDefined();
    expect(new Set(pdf.given).size).toBe(1);
    expect(pdf.closed).toBe(3);
    expect(pdf.destroyed).toBe(0);
    expect(pdf.terminated).toBe(0);

    release();
    await settled();
    // pdf.js lets go of its PDFWorker, and the Web Worker under it is ended here — pdf.js never ends one it was handed.
    expect(pdf.destroyed).toBe(1);
    expect(pdf.terminated).toBe(1);
  });

  it("twenty labels drawn one after another, the page open: still ONE worker", async () => {
    const release = label.holdLabelWorker();

    for (let n = 0; n < 20; n++) {
      await label.drawLabel(PDF);
      await settled();
    }

    expect(pdf.started).toBe(1);
    expect(pdf.closed).toBe(20);
    expect(pdf.terminated).toBe(0);
    release();
    await settled();
    expect(pdf.terminated).toBe(1);
  });

  it("no worker until the page reads its first label — opening the page starts none", async () => {
    const release = label.holdLabelWorker();
    await settled();
    expect(pdf.started).toBe(0);

    release();
    await settled();
    expect(pdf.started).toBe(0);
    expect(pdf.terminated).toBe(0);
  });

  it("a label's read starts the worker while its file is still on its way; the draw then uses it", async () => {
    const release = label.holdLabelWorker();
    const answer = gate();
    read.answer = answer.promise;

    const reading = readLabel(110n);
    await vi.waitFor(() => expect(pdf.started).toBe(1), { timeout: 10_000 });
    expect(pdf.given).toHaveLength(0);

    answer.open();
    await expect(reading).resolves.toHaveLength(1);
    expect(pdf.started).toBe(1);
    expect(pdf.given).toHaveLength(1);
    release();
  });

  it("a label read with no page holding the worker starts none ahead — its draw starts it and closing ends it", async () => {
    const answer = gate();
    read.answer = answer.promise;

    const reading = readLabel(110n);
    await settled();
    expect(pdf.started).toBe(0);

    answer.open();
    await expect(reading).resolves.toHaveLength(1);
    await settled();
    expect(pdf.started).toBe(1);
    expect(pdf.terminated).toBe(1);
  });

  it("the page closed: its worker ends, and the next page starts its own", async () => {
    const first = label.holdLabelWorker();
    await label.drawLabel(PDF);
    await settled();
    first();
    await settled();
    expect(pdf.terminated).toBe(1);

    const second = label.holdLabelWorker();
    await label.drawLabel(PDF);
    await settled();

    expect(pdf.started).toBe(2);
    expect(pdf.given[1]).not.toBe(pdf.given[0]);
    expect(pdf.terminated).toBe(1);
    second();
    await settled();
    expect(pdf.terminated).toBe(2);
  });

  it("a draw still running when the page closes finishes on its worker, which ends only after it", async () => {
    const opening = gate();
    pdf.hold = opening.promise;
    const release = label.holdLabelWorker();

    const drawing = label.drawLabel(PDF);
    await settled();
    release();
    await settled();
    expect(pdf.terminated).toBe(0);

    opening.open();
    await expect(drawing).resolves.toHaveLength(1);
    await settled();
    expect(pdf.closed).toBe(1);
    expect(pdf.terminated).toBe(1);
  });

  it("a PDF the worker cannot open is unreadable — closed all the same, and the page's worker draws the next", async () => {
    const release = label.holdLabelWorker();

    await expect(label.drawLabel(BROKEN_PDF)).rejects.toMatchObject({ trouble: "unreadable" });
    await settled();
    expect(pdf.closed).toBe(1);
    expect(pdf.terminated).toBe(0);

    await expect(label.drawLabel(PDF)).resolves.toHaveLength(1);
    expect(pdf.started).toBe(1);
    release();
  });

  it("a worker whose script cannot start leaves its label unreadable, not waiting — and the next label starts afresh", async () => {
    const opening = gate();
    pdf.hold = opening.promise;
    const release = label.holdLabelWorker();

    const waiting = label.drawLabel(PDF);
    await vi.waitFor(() => expect(pdf.webs).toHaveLength(1), { timeout: 10_000 });
    pdf.webs[0]!.fail();
    await expect(waiting).rejects.toMatchObject({ trouble: "unreadable" });
    await settled();
    expect(pdf.terminated).toBe(1);
    expect(pdf.destroyed).toBe(1);

    opening.open();
    await settled();
    await expect(label.drawLabel(PDF)).resolves.toHaveLength(1);
    expect(pdf.started).toBe(2);

    // The dead worker's close was not waited for, so the page's new worker still ends with the page.
    release();
    await settled();
    expect(pdf.terminated).toBe(2);
  });

  it("a page that may not start a worker itself gets pdf.js's own — still one for the page", async () => {
    pdf.noWorkers = true;
    const release = label.holdLabelWorker();

    await Promise.all([PDF, PDF, PDF].map((bytes) => label.drawLabel(bytes)));
    await settled();
    expect(pdf.started).toBe(1);
    expect(pdf.ported).toBe(0);
    expect(new Set(pdf.given).size).toBe(1);

    release();
    await settled();
    expect(pdf.destroyed).toBe(1);
  });
});
