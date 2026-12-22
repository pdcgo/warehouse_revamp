import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

import { shouldWatchExtension } from "./src/extension/devWatch";

// NPM RUN DEV ALSO KEEPS SAN WAREHOUSE EXTENSION'S DEV COPY REBUILT (owner, 2026-12-02 —
// docs/technical/frontend/san_warehouse_extension_decision.md): a `vite build --watch` of vite.extension.config.ts in
// development mode, as a child process beside this dev server, into frontend/dist-extension/ — never the STAGING
// build/extension/san_warehouse_extension/ (`san extension build`). Only on the owner's plain `npm run dev`
// (src/extension/devWatch.ts says when): every e2e dev server sets VITE_API_URL and skips it, and Storybook and vitest,
// which load this file too, skip it. SWX_WATCH=0 turns it off.
function extensionDevWatch(): Plugin {
  return {
    name: "san-warehouse-extension-dev-watch",
    apply: "serve",
    configureServer(server) {
      if (!shouldWatchExtension(process.env)) return;

      const vite = fileURLToPath(new URL("./node_modules/vite/bin/vite.js", import.meta.url));
      // scripts/exit-with-parent.mjs ends the watcher when this dev server is gone, however it went.
      const watchdog = new URL("./scripts/exit-with-parent.mjs", import.meta.url).href;
      const args = ["--import", watchdog, vite, "build", "--config", "vite.extension.config.ts", "--mode", "development", "--watch"];
      const child = spawn(process.execPath, args, {
        cwd: fileURLToPath(new URL(".", import.meta.url)),
        env: { ...process.env, SWX_PARENT_PID: String(process.pid) },
        stdio: ["ignore", "pipe", "pipe"],
      });

      const log = server.config.logger;
      log.info("[extension] watching: the dev copy rebuilds into frontend/dist-extension/ (SWX_WATCH=0 turns it off)");
      // Only the lines a person needs: each rebuild's "built in", and anything that went wrong.
      const relay = (chunk: Buffer) => {
        for (const line of chunk.toString().split(/\r?\n/)) {
          // Rollup's "Error when using sourcemap for reporting an error" is a warning about a dependency's directive,
          // printed on every build with source maps on — noise, not a failure.
          if (/sourcemap for reporting an error/i.test(line)) continue;
          if (/built in|error|warning/i.test(line)) log.info(`[extension] ${line.trim()}`);
        }
      };
      child.stdout?.on("data", relay);
      child.stderr?.on("data", relay);

      const stop = () => {
        if (child.exitCode === null) child.kill();
      };
      server.httpServer?.once("close", stop);
      process.once("exit", stop);
    },
  };
}

export default defineConfig({
  plugins: [react(), extensionDevWatch()],
  // The dependency cache — node_modules/.vite unless VITE_CACHE_DIR names another: each parallel e2e worker
  // (playwright.config.ts, `san test full --workers N`) gives its dev server its own, so they never rewrite one cache.
  cacheDir: process.env.VITE_CACHE_DIR || "node_modules/.vite",
  // PRE-BUNDLE THE CHARTS AT STARTUP. Only the analytic screen draws one, behind a lazy route, so the dev server first
  // met recharts mid-session, re-optimised its dependencies and served the page a stale chunk — the screen never
  // loaded until a restart (the e2e saw it). Named here, they are bundled before the first page is served.
  //
  // ⚠ THE DEP SCAN STARTS AT THE WEB APP'S index.html ONLY (#270). Left to its default, Vite crawls EVERY *.html under
  // frontend/ — the extension's extension/sidepanel.html (whose entry imports @wargasipil/connectrpc-service-worker,
  // which only vite.extension.config.ts resolves), its built dist-extension/*.html, graphify-out/graph.html. One
  // unresolvable import and Vite throws the WHOLE scan away: only `include` below was pre-bundled, every other
  // dependency was met page by page, and each meeting re-optimised and reloaded the open tab — "optimized dependencies
  // changed. reloading" four times on one cold e2e server, once mid-spec with two Reacts loaded ("Cannot read
  // properties of null (reading 'useContext')"). The web app never imports src/extension/, so its scan never needs to.
  // Storybook prepends this list to its own story entries (@storybook/builder-vite); the vitest configs never read it.
  //
  // pdf.js too: the print page loads it only when it draws the first label (pages/print-receipts/labelFile.ts, a
  // dynamic import inside a function), the moment the tester's spec met the reload. Its worker is NOT listed: it is
  // imported as `?url`, a file Vite serves as it is, never a pre-bundled module.
  optimizeDeps: {
    entries: ["index.html"],
    include: ["recharts", "@chakra-ui/charts", "pdfjs-dist", "@ark-ui/react/image-cropper"],
  },
  server: {
    // strictPort: fail loudly on a collision rather than silently drifting to another
    // port (another project on this machine dev-serves on 5173).
    port: 5174,
    strictPort: true,
    // The extension's dev copy (extensionDevWatch above) is rebuilt INSIDE this project: unwatched, or every rebuild
    // would reload the web app's open tab (seen: "page reload dist-extension/sidepanel.html").
    watch: { ignored: ["**/dist-extension/**"] },
  },
  build: {
    rollupOptions: {
      output: {
        // Split the big, rarely-changing vendors into their own long-cached chunks so an app change
        // doesn't re-download React/Chakra, and no single chunk carries the whole world. The pages
        // themselves are code-split at the route (React.lazy in router.tsx).
        //
        // ⚠ THE CHUNKS MUST NOT IMPORT EACH OTHER IN A CIRCLE (#128). Chakra v3 is built on Ark UI, whose package is
        // `@ark-ui/react` — a path holding "/react/". Matched by a loose `/react/` test it landed in the `react` chunk,
        // which then imported @zag-js from `chakra` while `chakra` imported React from `react`: whichever ran first
        // found the other undefined, and the production page drew blank ("reading 'createContext'"). So Ark UI goes
        // with Chakra, and the `react` chunk takes only the packages NAMED react, react-dom, react-router(-dom) and
        // scheduler — matched as whole package directories, never as a substring of another package's path.
        //
        // ⚠ pdf.js IS ITS OWN CHUNK. Only the print page draws a label with it (pages/print-receipts/labelFile.ts, a
        // dynamic import), and it is ~400 kB: left to `vendor`, every page of the app would download it.
        //
        // ⚠ FIREBASE IS ITS OWN CHUNK, for the same reason (#335). Only a build carrying the VITE_FIREBASE_* values
        // loads it (features/notifications/push/pushToken.ts, a dynamic import); left to `vendor`, every page of every
        // build — dev, e2e and the stable one included — would download Firebase's messaging library for nothing. `idb`
        // goes with it: only Firebase uses it.
        //
        // ⚠ OPENTELEMETRY IS ITS OWN CHUNK (#357, the-browser-records-and-exports-its-own-spans): the web SDK (~38 kB,
        // ~12 kB gzipped) is imported only after the page has loaded (src/telemetry/start.ts, a dynamic import of
        // telemetry/sdk.ts). Left to `vendor`, it would ride on the first paint of every page.
        //
        // ⚠ THE EXCEL WRITER IS ITS OWN CHUNK (#377, the-analytic-report-downloads-as-excel): excel-builder-vanilla and
        // its zip, fflate (~51 kB, ~17 kB gzipped), are loaded only when Analytic's Ekspor is pressed (lib/xlsxFile.ts,
        // a dynamic import). Left to `vendor`, every page's first paint would carry them.
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/[\\/]node_modules[\\/]pdfjs-dist[\\/]/.test(id)) return "pdfjs";
          if (/[\\/]node_modules[\\/](firebase|@firebase|idb)[\\/]/.test(id)) return "firebase";
          if (/[\\/]node_modules[\\/]@opentelemetry[\\/]/.test(id)) return "telemetry";
          if (/[\\/]node_modules[\\/](excel-builder-vanilla|fflate)[\\/]/.test(id)) return "xlsx";
          if (/[\\/]node_modules[\\/](@chakra-ui|@ark-ui|@zag-js|@emotion)[\\/]/.test(id)) return "chakra";
          if (/[\\/]node_modules[\\/](@connectrpc|@bufbuild)[\\/]/.test(id)) return "connect";
          if (/[\\/]node_modules[\\/](react|react-dom|react-router|react-router-dom|scheduler)[\\/]/.test(id)) {
            return "react";
          }
          return "vendor";
        },
      },
    },
  },
});
