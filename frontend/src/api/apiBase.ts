// WHERE THE API IS — the one place the app reads it.
//
// The transport sends every RPC here, and the AI-agent screens print it with "/mcp" on the end: the MCP endpoint is
// served by the same server, beside the RPC handlers (our-server-hosts-the-mcp). Two copies of the default would be two
// answers the day one of them changes.
//
// ⚠ A MODULE OF ITS OWN, not an export of `src/transport.ts`: Storybook swaps that file for its stub transport by the
// literal specifier `"../transport"` (stubTransportPlugin.ts), and it keeps exactly one importer so the swap reaches
// every client. A screen reading the base from there would pull the real transport into the stories beside the fake.
//
// `VITE_API_URL=same-origin` is a build the API server serves itself — the stable exe
// (a-stable-build-is-app-development-exe-in-bin, pipeline/stable.yaml): it calls the server that loaded it, on whatever
// port that runs. Unset, it is the dev server; Storybook and vitest leave it unset.
const configured = import.meta.env.VITE_API_URL;

/** The address this BUILD was made for — what `API_BASE_URL` is everywhere but in San Warehouse Extension's Settings. */
export const BUILD_API_URL: string =
  configured === "same-origin" ? window.location.origin : (configured ?? "http://localhost:8080");

// SAN WAREHOUSE EXTENSION ONLY — its settings page can point the extension at another server
// (san_warehouse_extension_decision.md, *The panel's sign-out button becomes Settings*). Its build
// (vite.extension.config.ts) defines `VITE_SWX = "1"`; the web app's build, Storybook and vitest never do, so for them
// nothing below is read and the address is the build's, as always. In the extension, the API address saved in its
// localStorage (shared by the settings page and the panels) wins. src/extension/servers.ts is the only writer and
// checks it first; the KEY lives here so the web app never imports src/extension/.
export const EXTENSION_API_KEY = "san_warehouse_extension.api";

const saved = import.meta.env.VITE_SWX === "1" ? window.localStorage.getItem(EXTENSION_API_KEY) : null;

export const API_BASE_URL: string = saved || BUILD_API_URL;
