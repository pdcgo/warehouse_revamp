import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { build, defineConfig, type Plugin, type Rollup } from "vite";
import react from "@vitejs/plugin-react";

import { backgroundEntry, builtManifestText, contentScriptsOf, isDevCopy } from "./src/extension/buildManifest";

// SAN WAREHOUSE EXTENSION — the frontend's SECOND build
// (docs/technical/frontend/san_warehouse_extension_decision.md#the-san-warehouse-extension-is-a-second-build-of-the-frontend).
//
// The same project, theme, components, query hooks, i18n, login and generated code as the web app; its own entries:
//   extension/sidepanel.html  Chrome's side panel — the working surface (the Shopee order, Send as Draft); the toolbar
//       icon opens it on its tab (no popup — the-icon-opens-the-panel-and-settings-is-the-extensions-page)
//   extension/options.html    the extension's settings page (manifest `options_ui`, in a tab) — who is signed in and Sign
//       Out, the team, the server addresses; Chrome's right-click ▸ Opsi on the icon, and the panel's ⚙
//   src/extension/entries/background  the service worker, under a FIXED name the manifest names — the CS build's
//       main.ts; the DEV copy's dev.ts = main.ts + San Remote's attach loop (the-dev-copy-carries-san-remote)
//   src/extension/entries/content     the content scripts: in BOTH copies the wallet page's pair (Penyelesaian follows
//       the page's filter — penyelesaian-lists-shopees-income): wallet-filter-main.js + wallet-filter-bridge.js; in the
//       DEV copy also the page clients (`window.<service>Client`, `window.shopeeOrderServiceClient`) on Seller Centre and
//       localhost pages (the-dev-copy-puts-serviceclient-in-the-page): service-clients-main.js + service-clients-bridge.js
//
//   go run ./tools/san extension build san_warehouse_extension   → build/extension/san_warehouse_extension/ + its .zip
//       the STAGING copy (owner: "build/extension/san_warehouse_extension/ is for staging") — a watch never writes it
//   npm run dev   → ALSO rebuilds the DEV copy on every save (`--mode development --watch`, started by vite.config.ts)
//       into frontend/dist-extension/, named "San Warehouse Extension (dev)" — load that folder unpacked once, then
//       reopen the panel/settings page after a rebuild (↻ on chrome://extensions only for manifest/background changes)
//
// ⚠ The web app's vite.config.ts and its dist/ are untouched: this file is the whole difference. Plain Vite, no
// extension plugin (the recorded ⚠ my spec). A content script needs its own one-file IIFE build — Chrome cannot load a
// content script's `import`s, and the shared chunks below are ES modules: `contentScriptsPlugin`.
const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// THE BUILT MANIFEST (src/extension/buildManifest.ts), rewritten after each (re)build because the public folder is
// copied as it is: the dev copy's names suffixed " (dev)" and San Remote's permissions added; a non-local API (`san
// extension build --api …` → VITE_API_URL) added to host_permissions.
function manifestPlugin(dev: boolean): Plugin {
  return {
    name: "san-warehouse-extension-manifest",
    apply: "build",
    writeBundle(options) {
      const path = join(options.dir ?? here("./dist-extension"), "manifest.json");
      writeFileSync(path, builtManifestText(readFileSync(path, "utf8"), { dev, apiUrl: process.env.VITE_API_URL }));
    },
  };
}

// THE CONTENT SCRIPTS (buildManifest.ts `contentScriptsOf` — the wallet page's pair in both copies, `WALLET_CONTENT_SCRIPTS`;
// the dev copy's page clients too, `DEV_CONTENT_SCRIPTS`): each built on its own, before this build, as ONE
// self-contained classic script (an IIFE, everything it imports inlined; in the dev copy its source map beside it and
// not minified, in the CS build minified with no map — as the rest of each build), then emitted into this build under its
// FIXED name — so it lands in whatever folder the build writes (`--outDir` too). `target: "esnext"`
// keeps esbuild from lowering class fields into helpers declared OUTSIDE the IIFE (in the MAIN world they would land on
// the page's own `window`). Every module it read is watched: `npm run dev`'s watch rebuilds it on a save. The CS build
// gets only the wallet pair, so the page clients stay out of its files and manifest.
function contentScriptsPlugin(mode: string, dev: boolean, scripts: readonly { file: string; entry: string }[]): Plugin {
  const files = new Map<string, string>();

  return {
    name: "san-warehouse-extension-content-scripts",
    apply: "build",
    async buildStart() {
      files.clear();

      for (const script of scripts) {
        const result = await build({
          configFile: false,
          mode,
          root: here("."),
          logLevel: "warn",
          publicDir: false,
          cacheDir: here("./node_modules/.vite-extension"),
          resolve: extensionResolve,
          build: {
            write: false,
            emptyOutDir: false,
            copyPublicDir: false,
            reportCompressedSize: false,
            target: "esnext",
            minify: !dev,
            sourcemap: dev,
            rollupOptions: {
              input: here(`./${script.entry}`),
              output: { format: "iife", entryFileNames: script.file, inlineDynamicImports: true },
            },
          },
        });
        const [chunk] = (Array.isArray(result) ? result[0] : (result as Rollup.RollupOutput))!.output;

        files.set(script.file, chunk.code);
        if (chunk.map) files.set(`${script.file}.map`, chunk.map.toString());

        for (const id of chunk.moduleIds) {
          if (!id.startsWith("\0") && !id.includes("node_modules")) this.addWatchFile(id);
        }
      }
    },
    generateBundle() {
      for (const [fileName, source] of files) this.emitFile({ type: "asset", fileName, source });
    },
  };
}

// How the extension's modules resolve — the reasons are at `resolve:` below; the content scripts resolve the same way.
const extensionResolve = {
  alias: {
    "@wargasipil/connectrpc-service-worker": here("../typescripts/packages/connectrpc-service-worker/src/index.ts"),
    "@san_remote/extension": here("../backend/pkgs/san_remote/extension/src"),
  },
  dedupe: ["@connectrpc/connect", "@connectrpc/connect-web", "@bufbuild/protobuf"],
};

export default defineConfig(({ mode }) => {
  // `--mode development` is the dev copy (npm run dev's watch); any other mode is the staging build (isDevCopy).
  const dev = isDevCopy(mode);

  return {
    plugins: [react(), manifestPlugin(dev), contentScriptsPlugin(mode, dev, contentScriptsOf(dev))],
    // THE OWNER'S @wargasipil/connectrpc-service-worker, from its SOURCE in the submodule — no build step, no second
    // node_modules (its-parts-talk-through-connectrpc-service-worker). Only src/extension/ imports it (the service
    // worker serves through it, the side panel's entry calls through it); the web app's build never sees this alias.
    // `dedupe` is the package README's rule for a linked copy: its own imports of Connect and protobuf resolve to THIS
    // project's node_modules, so the worker, the panel and the generated code share one Connect (tsconfig.json's
    // `paths` say the same to tsc).
    // THE OWNER'S SAN REMOTE, from its SOURCE in the submodule backend/pkgs/san_remote (the-dev-copy-carries-san-remote):
    // its background modules — attach, commands, tunnel, status, target, settings — and its generated code, which its
    // own relative `../gen/…` imports reach inside the submodule. Only the DEV copy's service worker imports it
    // (sanRemote/hubLink.ts, from entries/background/dev.ts). `dedupe` again: its bare imports of Connect and protobuf
    // resolve here, never to a node_modules inside the submodule.
    resolve: extensionResolve,
    // THE EXTENSION'S SWITCH in the app's shared code — src/api/apiBase.ts lets the API address saved on the settings
    // page win only when this is "1". The web app's build, Storybook and vitest never define it.
    define: { "import.meta.env.VITE_SWX": JSON.stringify("1") },
    // The HTML pages live in frontend/extension/, so that is the build's root: their output paths are then
    // `options.html` and `sidepanel.html` at the top of the folder, as the manifest names them.
    root: here("./extension"),
    // RELATIVE asset paths — a page opens as chrome-extension://<id>/options.html, so an absolute `/assets/…` would
    // resolve against the extension's root by luck at best.
    base: "./",
    // Its OWN public folder: manifest.json and the icon. Never the web app's public/.
    publicDir: here("./extension/public"),
    // Its own dependency cache, so a running web-app dev server's cache is never rewritten by this build.
    cacheDir: here("./node_modules/.vite-extension"),
    build: {
      // OUTSIDE frontend/dist (the web app's). Staging: the repo root's build/ (gitignored). Dev: frontend/dist-extension/
      // (gitignored) — never the staging folder.
      outDir: dev ? here("./dist-extension") : here("../build/extension/san_warehouse_extension"),
      emptyOutDir: true,
      // Staging: no source maps, minified. Dev: source maps for the Inspect window, and no minify — a faster rebuild.
      sourcemap: dev,
      minify: !dev,
      // The shared chunk carries the app's whole design system (~1.7 MB). Read from disk by Chrome, never downloaded, so
      // Vite's download-size warning does not apply here.
      chunkSizeWarningLimit: 2500,
      rollupOptions: {
        input: {
          options: here("./extension/options.html"),
          sidepanel: here("./extension/sidepanel.html"),
          // The CS build's main.ts, or the dev copy's dev.ts (backgroundEntry) — one service worker either way.
          background: here(`./${backgroundEntry(dev)}`),
        },
        output: {
          // The service worker keeps a FIXED name (manifest.json → background.service_worker); everything else is
          // hashed under assets/ as usual.
          entryFileNames: (chunk) => (chunk.name === "background" ? "background.js" : "assets/[name]-[hash].js"),
        },
      },
    },
  };
});
