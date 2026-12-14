import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

// THE PLAIN UNIT TESTS — pure helpers (`src/**/*.test.ts`) in Node, no browser and no Storybook. The story run
// (vitest.config.ts) is the other layer: a real Chromium rendering stories.
//
//   npm run test:unit
export default defineConfig({
  test: {
    name: "unit",
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  // San Warehouse Extension's tests reach @wargasipil/connectrpc-service-worker and San Remote's background modules
  // (the dev copy's hub link) from their source in the submodules, as vite.extension.config.ts does (the aliases + the
  // package README's `dedupe`, so they share this project's Connect and protobuf).
  resolve: {
    alias: {
      "@wargasipil/connectrpc-service-worker": fileURLToPath(
        new URL("../typescripts/packages/connectrpc-service-worker/src/index.ts", import.meta.url),
      ),
      "@san_remote/extension": fileURLToPath(new URL("../backend/pkgs/san_remote/extension/src", import.meta.url)),
    },
    dedupe: ["@connectrpc/connect", "@connectrpc/connect-web", "@bufbuild/protobuf"],
  },
  cacheDir: fileURLToPath(new URL("./node_modules/.vite-vitest-unit", import.meta.url)),
});
