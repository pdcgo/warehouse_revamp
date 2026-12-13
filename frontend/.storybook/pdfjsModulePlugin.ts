import { isAbsolute, posix } from "node:path";

import type { Plugin } from "vite";

// The story run TRANSFORMS pdf.js's own module — the dependency pre-bundled from `pdfjs-dist` — as soon as its server
// listens, before any print story file asks for it (#440).
//
// WHY. The server transforms a module once a run, at its first request, and every tab asking meanwhile waits on that
// transform. pdf.js's is 1 MB with dynamic imports, which Vitest's injector parses and maps
// (.storybook/depsMapPlugin.ts): 0.4-1.0 s on a quiet machine, seconds under load — and the print page's worker
// (.storybook/pdfWorkerPlugin.ts) starts only after it, so in #434's and #439's slowest print-file runs the worker's
// cold start WAS that first answer.
//
// Measured with #426's timeline probe and a server probe — this plugin as a same-named no-op vs on, interleaved run by
// run; the 8 print files beside 5 heavy story files, 6 workers, 8 busy cores, 10 runs each: the module transformed
// 1.4 s (p50; max 2.9 s) after the server listened and always 6.8 s or more before the run's first request for it
// (no-op: done 1.3 s p50, up to 3.4 s, AFTER that request); its first byte, server answers, p90 1,282 -> 85 ms, max
// 3.8 -> 0.8 s; the worker's cold start p90 1.16 -> 0.73 s; the print warm-up (.storybook/warmPdfjs.ts) p90
// 1.39 -> 1.12 s. Not the max: the slowest cold start stayed ~4.5 s, with pdf.js's module already in the tab — a loaded
// machine, not this module.
//
// WHAT. Once the server listens (the dependency optimizer has read its cache by then), the module's URL as a page
// imports it — `/<path under the root>?v=<browser hash>`, or `/@fs/<file>` outside it — goes to Vite's own warm-up
// (`warmupRequest`): the transform runs in the background, and every tab's request gets its result (or joins it while
// it runs). Not Vite's `server.warmup`: it takes FILES and requests them without the `?v=` — a module of its own, never
// the one a page imports. Nothing when the dependency cache is cold (the first run after a dependency change): that
// run's first request transforms it, as before. A warm-up that fails is Vite's to log; the page's request meets the
// same fault and its story says so.
//
// ONLY the story run: vitest.config.ts lists it. Storybook's own server (.storybook/main.ts) and the app's
// (vite.config.ts) never load it, and a build never runs it — the app's build is unchanged, file for file.
//
// The name stays when a measuring config switches it off: Vite's dependency hash reads the plugin names, so a config
// without it re-optimises every dependency.
const PDFJS_DEP = "pdfjs-dist";

export function warmPdfjsModule(): Plugin {
  return {
    name: "warehouse:warm-pdfjs-module",
    apply: "serve",
    configureServer(server) {
      server.httpServer?.once("listening", () => {
        const environment = server.environments.client;
        const dep = environment.depsOptimizer?.metadata.optimized[PDFJS_DEP];
        if (dep === undefined || dep.browserHash === undefined) return;

        void environment.warmupRequest(depUrl(server.config.root, dep.file, dep.browserHash));
      });
    },
  };
}

// depUrl is the URL a page imports a pre-bundled dependency by, as Vite's import analysis writes it: the file's path
// under the root (or `/@fs/<file>` outside it) with the dependency's browser hash.
function depUrl(root: string, file: string, browserHash: string): string {
  const rel = posix.relative(root, file);
  const path = rel.startsWith("../") || isAbsolute(rel) ? `/@fs/${file}` : `/${rel}`;

  return `${path}?v=${browserHash}`;
}
