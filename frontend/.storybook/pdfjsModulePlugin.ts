import type { Plugin } from "vite";

// The story run serves pdf.js's OWN MODULE — the dependency pre-bundled from `pdfjs-dist` — without the 4.35 MB
// source map Vitest's browser server would inline into it (#439).
//
// WHY. pdf.js's module has dynamic imports, so Vitest's browser plugin `vitest:browser:esm-injector` rewrites them
// (`import(…)` -> `__vitest_browser_runner__.wrapDynamicImport(() => import(…))`) and hands back a map of its edit: a
// segment at every word boundary of the 1 MB module (431,000) and the whole module again as its source. That map
// points the served code at the pre-bundled file itself — not at pdf.js's sources, which the file's own
// `pdfjs-dist.js.map` names — and Vite re-encodes it as base64 into every answer: 1,039,216 bytes on disk, 5,394,179
// on the wire, in each tab of a run (the print page's worker waits on this module, .storybook/pdfWorkerPlugin.ts).
// Measured with #426's timeline probe, the map kept (this plugin a same-named no-op) and dropped, interleaved run by
// run — the 8 print files beside 5 heavy story files, 6 workers, 8 busy cores, 10 runs each: the module's download
// (first byte to last) p50 71 -> 6 ms, max 1.18 -> 0.27 s; a tab's answer once the module was transformed, p50 43 ->
// 6 ms; the worker's cold start p50 0.30 -> 0.24 s.
//
// NOT the tail: the run's FIRST answer waits on the server's one transform of the module (0.4-1.0 s on a quiet
// machine, the injector's parse and map about half of it), up to 6.8 s (map kept) and 8.9 s (dropped) under that
// load — this plugin leaves that transform as it is.
//
// WHAT. For that one module, the last transform says "no map" (`{ mappings: "" }`, Rollup's word for it), so Vite
// sends the code alone. The code is unchanged — the dynamic imports stay wrapped, the file's own `sourceMappingURL`
// comment stays (a browser's devtools follow it to pdf.js's real sources). A stack frame inside pdf.js reads as a
// position in the pre-bundled file, as it did through the dropped map. Every other module keeps its map.
//
// ONLY the story run: vitest.config.ts lists it. Storybook's own server (.storybook/main.ts) and the app's
// (vite.config.ts) never load it, and a build never runs it — the app's build is unchanged, file for file.
//
// The name stays when a measuring config switches it off: Vite's dependency hash reads the plugin names, so a config
// without it re-optimises every dependency.
const PDFJS_MODULE = /(?:^|\/)pdfjs-dist\.js$/;

export function servePdfjsWithoutInlineMap(): Plugin {
  return {
    name: "warehouse:pdfjs-without-inline-map",
    apply: "serve",
    transform: {
      // After every other transform (the injector's included), so no later map is combined back on.
      order: "post",
      handler(code, id) {
        const optimizer = this.environment.mode === "dev" ? this.environment.depsOptimizer : undefined;
        if (optimizer === undefined || !optimizer.isOptimizedDepFile(id)) return null;
        if (!PDFJS_MODULE.test(id.replace(/[?#].*$/, ""))) return null;

        return { code, map: { mappings: "" } };
      },
    },
  };
}
