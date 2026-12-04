// WHEN `npm run dev` ALSO KEEPS THE EXTENSION REBUILT
// (docs/technical/frontend/san_warehouse_extension_decision.md — the 🔄 line "npm run dev watches the extension").
//
// The web app's dev server (vite.config.ts) starts the extension's watch build beside itself — the DEV copy, into
// frontend/dist-extension/ — only on the owner's plain development run:
//   - started as `npm run dev` (also what `san dev run` starts) — never Storybook, vitest or a bare `npx vite`,
//     which load the same vite.config.ts;
//   - with VITE_API_URL UNSET — every e2e dev server (playwright.config.ts, one per worker, local or remote) sets it to
//     its own test API, and N watchers rebuilding one folder at once would only slow the run down;
//   - and not switched off with SWX_WATCH=0.
// build/extension/san_warehouse_extension/ is the STAGING copy (`san extension build`): a watch never writes it.
export function shouldWatchExtension(env: Record<string, string | undefined>): boolean {
  if (env.npm_lifecycle_event !== "dev") return false;
  if ((env.VITE_API_URL ?? "") !== "") return false;
  if (env.SWX_WATCH === "0") return false;
  return true;
}
