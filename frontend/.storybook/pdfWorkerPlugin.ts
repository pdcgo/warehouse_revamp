import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { Plugin } from "vite";

// The story run serves pdf.js's WORKER SCRIPT as the file it is — as the app's build does — not as a module Vite
// transformed (#434).
//
// WHY. The print page starts pdf.js's worker from `pdfjs-dist/build/pdf.worker.min.mjs?url`
// (pages/print-receipts/labelFile.ts). A build copies that file as it is; a dev server only names its path, and when the
// worker asks for it Vite answers it like any other module of the page: import analysis prepends an import of
// `/@vite/client` (for the worker's two dynamic imports) and inlines a source map — 5.6 MB of it: a segment at every
// word boundary of the minified code (574,000) and the whole 1.27 MB file again as its source. The worker got 6.85 MB
// instead of 1.27 MB, never from the test browser's cache (every print story file of a tab fetched it again), and
// Vite's client before its own first line. Measured with #426's timeline probe — the 8 print files beside 5 heavy story
// files, 6 workers, 8 busy cores, 10 runs of each serving interleaved: the worker's cold start (`new Worker` to its
// first message) p50 0.66 -> 0.27 s and max 29.2 -> 12.7 s, the print warm-up (.storybook/warmPdfjs.ts) max 29.5 ->
// 16.4 s. What still sets that max is pdf.js's OWN module at a run's start: the worker's request leaves only after it.
//
// WHAT. The worker's request for that file — its BARE path, under the project's node_modules, or `/@fs/…` when
// node_modules is outside the root — is answered with the file's bytes, before Vite's transform sees it. Only the bare
// path: the page's own `…?url` import is the module that NAMES the path, and stays Vite's (answered with the worker's
// bytes, the page ran the worker's code itself and started a worker on `undefined` — every label stayed a skeleton).
// Any other query is left to Vite as well. The answer says `Cache-Control: no-cache`, as every module the server
// answers does, so the run's cache (runCachePlugin.ts, listed BEFORE this plugin so its writeHead hook wraps this answer
// too) makes it `private, max-age=3600` for one `vitest run` and leaves it alone in watch mode.
//
// ONLY the story run: vitest.config.ts lists it. Storybook's own server (.storybook/main.ts) and the app's
// (vite.config.ts) never load it, and a build never runs a dev server's middleware — the app's build is unchanged.
const WORKER = /\/node_modules\/pdfjs-dist\/build\/pdf\.worker\.min\.mjs$/;
const FS_PREFIX = "/@fs/";

export function servePdfWorkerAsIs(): Plugin {
  return {
    name: "warehouse:pdf-worker-as-is",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const [raw, query] = (req.url ?? "").split("?", 2);
        if ((req.method !== "GET" && req.method !== "HEAD") || query !== undefined || !WORKER.test(raw)) {
          next();

          return;
        }

        void Promise.resolve()
          .then(() => readFile(workerFile(server.config.root, decodeURIComponent(raw))))
          .then(
            (bytes) => {
              res.statusCode = 200;
              res.setHeader("Content-Type", "text/javascript");
              res.setHeader("Cache-Control", "no-cache");
              res.setHeader("Content-Length", bytes.length);
              res.end(req.method === "HEAD" ? undefined : bytes);
            },
            // Not where it was looked for (or a path that does not decode): Vite answers the request as before.
            () => next(),
          );
      });
    },
  };
}

// workerFile is the file a worker URL names: `/@fs/<absolute path>`, or a path under the project's root.
function workerFile(root: string, path: string): string {
  if (!path.startsWith(FS_PREFIX)) return join(root, path);

  const file = path.slice(FS_PREFIX.length);

  return /^[A-Za-z]:/.test(file) ? file : `/${file}`;
}
