import type { Plugin } from "vite";

// The story run serves its PRE-BUNDLED DEPENDENCIES without the source maps Vitest's browser server would inline into
// them (#439 for pdf.js's module alone, #440 for every one).
//
// WHY. A pre-bundled dependency with a dynamic import — pdf.js, react-router-dom, and the chunks Vite's optimizer
// splits out of several packages — is rewritten by Vitest's browser plugin `vitest:browser:esm-injector` (`import(…)`
// -> `__vitest_browser_runner__.wrapDynamicImport(() => import(…))`), which hands back a map of its edit: a segment at
// every word boundary and the whole module again as its source. That map points the served code at the pre-bundled file
// itself — not at the package's sources, which the file's own `<name>.js.map` names — and Vite re-encodes it as base64
// into every answer, about five times the module: pdf.js's 1.04 MB went out as 5.39 MB, a 1.18 MB shared chunk as
// 6.30 MB, react-router-dom's 0.47 MB as 2.53 MB. A pre-bundled file that names no map of its own gets one from Vite
// instead, made anew for each answer (@storybook/addon-vitest's global setup: 0.22 -> 1.25 MB). A tab's first story
// file fetched 17.3 MB of dependencies, half of it those maps.
//
// Measured with #426's timeline probe and a server probe — the rule over pdf.js's module only (as #439 built it) vs
// over every dependency, interleaved run by run; the 8 print files beside 5 heavy story files, 6 workers, 8 busy cores,
// 10 runs each: a tab's dependencies 17.3 -> 8.5 MB (113 -> 60 MB a run); from its first dependency request to its last
// dependency's end p90 10.9 -> 8.1 s, max 23.5 -> 8.8 s; the two largest mapped answers max 1.6 -> 0.7 s; a file's
// first story p50 1.97 -> 1.80 s, max 5.5 -> 4.9 s; the run (Vitest's Duration) a median 3.5 s shorter, in 6 of 10
// rounds — within a loaded machine's noise. #439, pdf.js's module alone: its download p50 71 -> 6 ms, a tab's answer
// p50 43 -> 6 ms.
//
// WHAT. For a module the dependency optimizer wrote, the last transform says "no map" (`{ mappings: "" }`, Rollup's
// word for it), so Vite sends the code alone. The code is unchanged — the dynamic imports stay wrapped, the file's own
// `sourceMappingURL` comment stays (a browser's devtools follow it to the package's real sources). A stack frame inside
// a dependency reads as a position in the pre-bundled file, as it did through the dropped map. A dependency answered
// without a map before is answered as before, byte for byte. The app's modules and the stories keep their maps.
//
// Every pre-bundled file, not a list of names: the largest mapped modules are the optimizer's shared chunks
// (`chunk-<hash>.js`), named anew at every re-optimisation.
//
// ONLY the story run: vitest.config.ts lists it. Storybook's own server (.storybook/main.ts) and the app's
// (vite.config.ts) never load it, and a build never runs it — the app's build is unchanged, file for file.
//
// The name stays when a measuring config switches it off: Vite's dependency hash reads the plugin names, so a config
// without it re-optimises every dependency.
export function serveDepsWithoutInlineMap(): Plugin {
  return {
    name: "warehouse:deps-without-inline-map",
    apply: "serve",
    transform: {
      // After every other transform (the injector's included), so no later map is combined back on.
      order: "post",
      handler(code, id) {
        const optimizer = this.environment.mode === "dev" ? this.environment.depsOptimizer : undefined;
        if (optimizer === undefined || !optimizer.isOptimizedDepFile(id)) return null;

        return { code, map: { mappings: "" } };
      },
    },
  };
}
