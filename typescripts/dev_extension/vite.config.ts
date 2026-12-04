import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const here = (p: string) => fileURLToPath(new URL(p, import.meta.url));

// The extension is a plain static build: `dist/` holds manifest.json (copied from public/) and the popup page, and
// Chrome loads that folder unpacked. No dev server — an extension page is served from chrome-extension://, so the
// loop is `npm run watch` + the reload button on chrome://extensions.
export default defineConfig({
  plugins: [react()],
  // RELATIVE asset paths: the popup is opened as chrome-extension://<id>/index.html, never from a site root.
  base: "./",
  resolve: {
    alias: {
      // THE API CONTRACT IS THE WEB APP'S GENERATED CODE: `@gen/...` is `frontend/src/gen/...` — one `buf generate`,
      // one copy (tsconfig.json `paths` says the same to the type checker).
      "@gen": here("../../frontend/src/gen"),
    },
    // The generated files sit outside this project, so a bare `@bufbuild/protobuf` from them would be looked up in
    // frontend/node_modules — a second copy, or none on a checkout where only this project was installed. One
    // runtime, this project's (tsconfig.json pins the types the same way).
    dedupe: ["@bufbuild/protobuf"],
  },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    // Chrome reads the bundle from disk: a smaller chunk buys nothing, and a warning about it is noise.
    chunkSizeWarningLimit: 2000,
  },
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
