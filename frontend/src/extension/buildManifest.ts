// THE BUILT MANIFEST — extension/public/manifest.json as each copy carries it. The public folder is copied as it is, so
// vite.extension.config.ts rewrites the written file through these (after every build and watch rebuild).

import { TIKTOK_SELLER_HOST } from "./marketplace";

// The dev copy's name in Chrome: both copies can be loaded unpacked at once (two folders → two extensions), and the
// suffix tells them apart on the toolbar and on chrome://extensions.
export const DEV_NAME_SUFFIX = " (dev)";

// What the dev copy adds for SAN REMOTE (the-dev-copy-carries-san-remote — the dev copy only, never the CS build):
//   userScripts  its `exec` command runs JavaScript in a tab (the person turns on "Allow User Scripts" on the card)
//   alarms       the "reattach" alarm wakes a stopped worker to attach to the hub again
//   storage      San Remote's settings (the hub address), link and log — the CS manifest has it already
//   <all_urls>   its tab commands and JavaScript reach every site, as San Remote's own manifest has
export const DEV_PERMISSIONS: readonly string[] = ["userScripts", "alarms", "storage"];
export const DEV_HOST_PERMISSIONS: readonly string[] = ["<all_urls>"];

// The pages where the dev copy puts its page clients — `window.shopeeOrderServiceClient`, one per served service
// (the-dev-copy-puts-serviceclient-in-the-page — owner, A: Seller Centre and this computer's pages, any port; never
// another site, never the CS build). TikTok Shop's confirmed Seller Center joins Shopee's (the-panel-also-reads-tiktok-shop,
// #307 — `window.tiktokOrderServiceClient` there); its unconfirmed hosts do not.
export const SERVICE_CLIENT_MATCHES: readonly string[] = [
  "https://seller.shopee.co.id/*",
  `https://${TIKTOK_SELLER_HOST}/*`,
  "http://localhost/*",
  "http://127.0.0.1/*",
];

// THE DEV COPY'S CONTENT SCRIPTS — the page clients: one in the page's MAIN world (defines them), one in the
// extension's ISOLATED world (the bridge to the service worker), both at document_start on SERVICE_CLIENT_MATCHES. Each is
// ONE self-contained classic script (an IIFE — Chrome cannot load a content script's `import`s) under a FIXED `file`,
// which vite.extension.config.ts builds from `entry` in development mode only.
export const DEV_CONTENT_SCRIPTS = [
  { file: "service-clients-main.js", entry: "src/extension/entries/content/serviceClientsMain.ts", world: "MAIN" },
  { file: "service-clients-bridge.js", entry: "src/extension/entries/content/serviceClientsBridge.ts", world: "ISOLATED" },
] as const;

// THE WALLET PAGE'S CONTENT SCRIPTS — in BOTH builds, on Seller Centre's wallet page only (`WALLET_PAGE_MATCHES`), both at
// document_start (penyelesaian-lists-shopees-income, its 🔄 *On the wallet page, Penyelesaian follows the page's filter*
// — not a debugging aid, unlike the page clients): one in the page's MAIN world reads the page's own wallet-list request
// (walletFilter/pageHook.ts), one in the extension's ISOLATED world keeps its last filter and tells the side panel
// (walletFilter/bridge.ts). Built as the page clients are (vite.extension.config.ts `contentScriptsPlugin`), in every mode.
export const WALLET_CONTENT_SCRIPTS = [
  { file: "wallet-filter-main.js", entry: "src/extension/entries/content/walletFilterMain.ts", world: "MAIN" },
  { file: "wallet-filter-bridge.js", entry: "src/extension/entries/content/walletFilterBridge.ts", world: "ISOLATED" },
] as const;

/** The pages the wallet's content scripts run on — the side panel follows a tab on them (walletFilter/protocol.ts). */
export const WALLET_PAGE_MATCHES: readonly string[] = ["https://seller.shopee.co.id/portal/finance/wallet/*"];

/** Every content script a build carries, each built from its `entry` under its fixed `file`: the wallet page's in both
 *  copies; the page clients' too in the dev copy. */
export function contentScriptsOf(dev: boolean): readonly { file: string; entry: string; world: string }[] {
  return dev ? [...WALLET_CONTENT_SCRIPTS, ...DEV_CONTENT_SCRIPTS] : [...WALLET_CONTENT_SCRIPTS];
}

type ContentScript = { matches: string[]; js: string[]; run_at?: string; world?: string };

type Manifest = {
  name: string;
  short_name?: string;
  action?: { default_title?: string };
  permissions?: string[];
  host_permissions?: string[];
  optional_host_permissions?: string[];
  content_scripts?: ContentScript[];
};

// `list` with each of `more` it lacks appended, in order.
function withAll(list: string[] | undefined, more: readonly string[]): string[] {
  const out = [...(list ?? [])];
  for (const item of more) if (!out.includes(item)) out.push(item);
  return out;
}

// `scripts` with each of `more` it lacks (by file) appended, on `matches`, at document_start in its own world.
function withContentScripts(
  scripts: ContentScript[] | undefined,
  more: readonly { file: string; world: string }[],
  matches: readonly string[],
): ContentScript[] {
  const out = [...(scripts ?? [])];
  for (const script of more) {
    if (out.some((listed) => listed.js.includes(script.file))) continue;
    out.push({ matches: [...matches], js: [script.file], run_at: "document_start", world: script.world });
  }
  return out;
}

// `scripts` with each of the dev copy's content scripts it lacks (by file) appended.
function withDevContentScripts(scripts: ContentScript[] | undefined): ContentScript[] {
  return withContentScripts(scripts, DEV_CONTENT_SCRIPTS, SERVICE_CLIENT_MATCHES);
}

// The manifest with the wallet page's two content scripts (both copies) — never added twice (a watch rebuild rewrites
// the file it wrote). Every other key as it was.
export function withWalletContentScripts<T extends Manifest>(manifest: T): T {
  return { ...manifest, content_scripts: withContentScripts(manifest.content_scripts, WALLET_CONTENT_SCRIPTS, WALLET_PAGE_MATCHES) };
}

// `manifest` without its optional hosts when the required `hosts` hold <all_urls>: every optional host is granted
// already, and Chrome says so on load ("Optional permission 'https://*/*' is redundant with the required permissions;
// this permission will be omitted"). Leaving them out changes nothing in Chrome — it omits them itself — and keeps the
// warning off chrome://extensions. A non-local server saved in the panel's Settings is then covered by <all_urls>.
function withoutCoveredOptionalHosts<T extends Manifest>(manifest: T, hosts: readonly string[]): T {
  if (!hosts.includes("<all_urls>") || manifest.optional_host_permissions === undefined) return manifest;
  const { optional_host_permissions: covered, ...rest } = manifest;
  void covered;
  return rest as unknown as T;
}

// The manifest as the dev copy carries it: the same file, its names suffixed, San Remote's permissions and the
// page clients' content scripts added, the optional hosts <all_urls> covers left out. Never suffixes or adds twice (a
// watch rebuild rewrites the same file).
export function devManifest<T extends Manifest>(manifest: T): T {
  const suffix = (s: string) => (s.endsWith(DEV_NAME_SUFFIX) ? s : s + DEV_NAME_SUFFIX);
  const hosts = withAll(manifest.host_permissions, DEV_HOST_PERMISSIONS);
  return {
    ...withoutCoveredOptionalHosts(manifest, hosts),
    permissions: withAll(manifest.permissions, DEV_PERMISSIONS),
    host_permissions: hosts,
    content_scripts: withDevContentScripts(manifest.content_scripts),
    name: suffix(manifest.name),
    ...(manifest.short_name === undefined ? {} : { short_name: suffix(manifest.short_name) }),
    ...(manifest.action === undefined
      ? {}
      : {
          action: {
            ...manifest.action,
            ...(manifest.action.default_title === undefined
              ? {}
              : { default_title: suffix(manifest.action.default_title) }),
          },
        }),
  };
}

type WithHosts = { host_permissions?: string[] };

// LOCAL hosts the manifest already grants on any port (`http://localhost/*` matches every port).
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

// The host pattern a NON-local API needs in Chrome (`<scheme>://<host>/*`), undefined for a local one (the manifest
// grants those already). One rule for both ways a server joins: the build's (`withApiHost` below) and the one a person
// saves in the panel's Settings (asked for on the Save click — manifest `optional_host_permissions`).
export function apiHostPattern(apiUrl: string): string | undefined {
  const api = new URL(apiUrl);
  if (LOCAL_HOSTS.has(api.hostname)) return undefined;
  return `${api.protocol}//${api.host}/*`;
}

// The manifest for a build that talks to `apiUrl` (`san extension build --api …` → VITE_API_URL): a NON-local API's
// origin joins host_permissions, so the panel's calls to it pass without CORS, as the local API's do. Unset, local, or
// already listed: unchanged.
export function withApiHost<T extends WithHosts>(manifest: T, apiUrl: string | undefined): T {
  if (!apiUrl) return manifest;
  const pattern = apiHostPattern(apiUrl);
  if (pattern === undefined) return manifest;
  const hosts = manifest.host_permissions ?? [];
  if (hosts.includes(pattern)) return manifest;
  return { ...manifest, host_permissions: [...hosts, pattern] };
}

// WHICH COPY a build is — vite.extension.config.ts asks these, so the switch is tested here: `--mode development` (npm
// run dev's watch) is the DEV copy; any other mode is the staging / CS build.
export function isDevCopy(mode: string): boolean {
  return mode === "development";
}

// The service worker each copy builds (both emitted as background.js): the dev copy's carries San Remote's attach loop
// (entries/background/dev.ts), the CS build's is main.ts alone — so its bundle carries no San Remote code.
export function backgroundEntry(dev: boolean): string {
  return dev ? "src/extension/entries/background/dev.ts" : "src/extension/entries/background/main.ts";
}

// The manifest.json text a build writes, from extension/public/manifest.json's text: the API's host (`withApiHost`), the
// wallet page's content scripts (`withWalletContentScripts` — both copies), then the dev copy's changes (`devManifest`).
// The CS build with no `--api` writes the public file with `content_scripts` (the wallet pair) added at its end.
export function builtManifestText(publicText: string, build: { dev: boolean; apiUrl: string | undefined }): string {
  let manifest = withWalletContentScripts(withApiHost(JSON.parse(publicText) as Manifest, build.apiUrl));
  if (build.dev) manifest = devManifest(manifest);
  return JSON.stringify(manifest, null, 2) + "\n";
}
