import { describe, expect, it } from "vitest";

import publicManifestText from "../../extension/public/manifest.json?raw";
import {
  DEV_CONTENT_SCRIPTS,
  DEV_HOST_PERMISSIONS,
  DEV_PERMISSIONS,
  SERVICE_CLIENT_MATCHES,
  WALLET_CONTENT_SCRIPTS,
  WALLET_PAGE_MATCHES,
  backgroundEntry,
  builtManifestText,
  contentScriptsOf,
  devManifest,
  isDevCopy,
  withApiHost,
} from "./buildManifest";
import { SHOPEE_SELLER_HOSTS, TIKTOK_SELLER_HOST, TIKTOK_UNCONFIRMED_HOSTS } from "./marketplace";

describe("devManifest", () => {
  const manifest = {
    manifest_version: 3,
    name: "San Warehouse Extension",
    short_name: "San Warehouse",
    action: { default_title: "San Warehouse Extension" },
    options_ui: { page: "options.html", open_in_tab: true },
  };

  it("suffixes every name Chrome shows, and keeps the rest", () => {
    const dev = devManifest(manifest);
    expect(dev.name).toBe("San Warehouse Extension (dev)");
    expect(dev.short_name).toBe("San Warehouse (dev)");
    expect(dev.action.default_title).toBe("San Warehouse Extension (dev)");
    expect(dev.options_ui).toEqual({ page: "options.html", open_in_tab: true });
    expect(dev.manifest_version).toBe(3);
  });

  it("never suffixes twice (a watch rebuild rewrites the same file)", () => {
    expect(devManifest(devManifest(manifest)).name).toBe("San Warehouse Extension (dev)");
  });
});

describe("withApiHost", () => {
  const manifest = {
    name: "San Warehouse Extension",
    host_permissions: ["http://localhost/*", "http://127.0.0.1/*", "https://seller.shopee.co.id/*"],
  };

  it("adds a non-local API's origin, any path", () => {
    expect(withApiHost(manifest, "https://api.example.test/").host_permissions).toEqual([
      ...manifest.host_permissions,
      "https://api.example.test/*",
    ]);
    expect(withApiHost(manifest, "http://192.168.1.100:8095").host_permissions).toContain("http://192.168.1.100:8095/*");
  });

  it("leaves it unchanged for no API, a local one (any port), or one already listed", () => {
    expect(withApiHost(manifest, undefined)).toBe(manifest);
    expect(withApiHost(manifest, "")).toBe(manifest);
    expect(withApiHost(manifest, "http://localhost:8095")).toBe(manifest);
    expect(withApiHost(manifest, "http://127.0.0.1:8080")).toBe(manifest);
    expect(withApiHost(manifest, "https://seller.shopee.co.id")).toBe(manifest);
  });
});

// THE TWO COPIES (the-dev-copy-carries-san-remote): the CS build stays as it is but for the wallet page's two content
// scripts (penyelesaian-lists-shopees-income — both copies); only the dev copy carries San Remote — its permissions
// here, its service worker in entries/background/dev.ts.
describe("the CS build and the dev copy", () => {
  // The checkout may carry it with CRLF; the build has always written it back with LF.
  const publicText = publicManifestText.replace(/\r\n/g, "\n");
  type Built = { name: string; permissions: string[]; host_permissions: string[] } & Record<string, unknown>;
  const parse = (text: string) => JSON.parse(text) as Built;
  const cs = parse(publicText);
  const walletPage = ["https://seller.shopee.co.id/portal/finance/wallet/*"];
  const walletPair = [
    { matches: walletPage, js: ["wallet-filter-main.js"], run_at: "document_start", world: "MAIN" },
    { matches: walletPage, js: ["wallet-filter-bridge.js"], run_at: "document_start", world: "ISOLATED" },
  ];

  it("the CS build writes extension/public/manifest.json with only the wallet page's two content scripts added — no San Remote permission", () => {
    const built = builtManifestText(publicText, { dev: false, apiUrl: undefined });
    const { content_scripts, ...others } = parse(built);

    // Every key of the public file, in its order, byte for byte; `content_scripts` added at the end — the wallet pair.
    expect(JSON.stringify(others, null, 2) + "\n").toBe(publicText);
    expect(Object.keys(parse(built)).at(-1)).toBe("content_scripts");
    expect(cs.content_scripts).toBeUndefined();
    expect(content_scripts).toEqual(walletPair);
    for (const permission of ["userScripts", "alarms", "tabs"]) expect(parse(built).permissions).not.toContain(permission);
    expect(parse(built).host_permissions).not.toContain("<all_urls>");
    expect(built).not.toContain("service-clients");
  });

  // penyelesaian-lists-shopees-income (its 🔄 *On the wallet page, Penyelesaian follows the page's filter*): the pair is
  // not a debugging aid — both copies carry it, on the wallet page alone.
  it("both copies list the wallet pair — MAIN world, then the isolated bridge — on the wallet page only, and nothing twice", () => {
    expect(WALLET_PAGE_MATCHES).toEqual(walletPage);
    for (const dev of [false, true]) {
      const built = parse(builtManifestText(publicText, { dev, apiUrl: undefined }));
      const scripts = built.content_scripts as typeof walletPair;
      const wallet = scripts.filter((s) => s.js.some((js) => js.startsWith("wallet-filter-")));

      expect(wallet, `dev ${dev}`).toEqual(walletPair);
      expect(scripts.slice(0, 2), `dev ${dev}: the wallet pair first`).toEqual(walletPair);
      // A rebuild rewrites the file it wrote before.
      expect(parse(builtManifestText(JSON.stringify(built), { dev, apiUrl: undefined })).content_scripts).toEqual(scripts);
    }
    // The CS build has no other content script: nothing of it runs on another page.
    expect(parse(builtManifestText(publicText, { dev: false, apiUrl: "https://api.example.test" })).content_scripts).toEqual(walletPair);
  });

  it("the dev copy adds exactly userScripts, alarms (storage is there already) and <all_urls>", () => {
    const dev = parse(builtManifestText(publicText, { dev: true, apiUrl: undefined }));

    expect(DEV_PERMISSIONS).toEqual(["userScripts", "alarms", "storage"]);
    expect(DEV_HOST_PERMISSIONS).toEqual(["<all_urls>"]);
    expect(cs.permissions).toContain("storage");
    expect(dev.permissions).toEqual([...cs.permissions, "userScripts", "alarms"]);
    expect(dev.host_permissions).toEqual([...cs.host_permissions, "<all_urls>"]);
    // <all_urls> covers the CS file's optional hosts (a server saved in Settings): the dev copy leaves them out, so
    // Chrome does not warn "Optional permission 'https://*/*' is redundant with the required permissions".
    expect(cs.optional_host_permissions).toEqual(["http://*/*", "https://*/*"]);
    expect(dev).not.toHaveProperty("optional_host_permissions");
    // Everything else is the CS file's, the names suffixed.
    const rest = (m: Built) => {
      const { name, short_name, action, permissions, host_permissions, optional_host_permissions, content_scripts, ...others } = m;
      void [name, short_name, action, permissions, host_permissions, optional_host_permissions, content_scripts];

      return others;
    };
    expect(rest(dev)).toEqual(rest(cs));
    expect(dev.name).toBe(`${cs.name} (dev)`);
  });

  it("the dev copy adds storage when a manifest lacks it, and nothing twice", () => {
    const bare = { name: "X", permissions: ["sidePanel"], host_permissions: [] as string[] };

    expect(devManifest(bare).permissions).toEqual(["sidePanel", "userScripts", "alarms", "storage"]);
    expect(devManifest(devManifest(bare))).toEqual(devManifest(bare));
  });

  it("the dev copy drops optional hosts only because <all_urls> covers them, and keeps any other key", () => {
    const withOptional = { name: "X", host_permissions: ["https://seller.shopee.co.id/*"], optional_host_permissions: ["https://*/*"], minimum_chrome_version: "120" };
    const dev = devManifest(withOptional);

    expect(dev.host_permissions).toContain("<all_urls>");
    expect(dev).not.toHaveProperty("optional_host_permissions");
    expect(dev.minimum_chrome_version).toBe("120");
    expect(devManifest(dev)).toEqual(dev);
    // The CS build keeps them: it has no <all_urls>, and they are how a Settings server is asked for.
    expect(withApiHost(withOptional, undefined).optional_host_permissions).toEqual(["https://*/*"]);
  });

  // the-dev-copy-puts-serviceclient-in-the-page: the page clients (window.shopeeOrderServiceClient) on Seller Centre and
  // this computer's pages only — TikTok Shop's confirmed Seller Center among them since #307.
  it("the dev copy adds the two page-client content scripts — MAIN world, then the isolated bridge — and nothing twice", () => {
    const dev = parse(builtManifestText(publicText, { dev: true, apiUrl: undefined }));
    const pages = ["https://seller.shopee.co.id/*", "https://seller-id.tokopedia.com/*", "http://localhost/*", "http://127.0.0.1/*"];

    expect(SERVICE_CLIENT_MATCHES).toEqual(pages);
    expect(dev.content_scripts).toEqual([
      ...walletPair,
      { matches: pages, js: ["service-clients-main.js"], run_at: "document_start", world: "MAIN" },
      { matches: pages, js: ["service-clients-bridge.js"], run_at: "document_start", world: "ISOLATED" },
    ]);
    // A watch rebuild rewrites the file it wrote before.
    expect(parse(builtManifestText(JSON.stringify(dev), { dev: true, apiUrl: undefined })).content_scripts).toEqual(dev.content_scripts);
  });

  // the-panel-also-reads-tiktok-shop (#307): the CS build sees a tab's address, and runs its readers, only on a host it
  // is granted — Shopee's Seller Centre and TikTok Shop's CONFIRMED Seller Center, never the unconfirmed ones.
  it("the public manifest grants every Seller Centre host the panel reads — Shopee's and TikTok's confirmed one, no unconfirmed host", () => {
    const sellerHosts = cs.host_permissions.filter((pattern) => pattern.startsWith("https://"));

    expect(sellerHosts).toEqual([
      ...SHOPEE_SELLER_HOSTS.map((host) => `https://${host}/*`),
      `https://${TIKTOK_SELLER_HOST}/*`,
    ]);
    for (const host of TIKTOK_UNCONFIRMED_HOSTS) {
      expect(cs.host_permissions).not.toContain(`https://${host}/*`);
      expect(SERVICE_CLIENT_MATCHES).not.toContain(`https://${host}/*`);
    }
  });

  it("each content script is built from an entry that is there, under the file name the manifest lists", () => {
    const entries = Object.keys(import.meta.glob("./entries/content/*.ts")).map((p) => `src/extension/${p.slice(2)}`);

    expect(DEV_CONTENT_SCRIPTS.map((s) => s.file)).toEqual(["service-clients-main.js", "service-clients-bridge.js"]);
    expect(WALLET_CONTENT_SCRIPTS.map((s) => s.file)).toEqual(["wallet-filter-main.js", "wallet-filter-bridge.js"]);
    for (const script of [...WALLET_CONTENT_SCRIPTS, ...DEV_CONTENT_SCRIPTS]) expect(entries).toContain(script.entry);
  });

  it("the build makes the scripts its manifest lists: the wallet pair in both copies, the page clients in the dev copy only", () => {
    const files = (dev: boolean) => contentScriptsOf(dev).map((s) => s.file);
    const listed = (dev: boolean) =>
      (parse(builtManifestText(publicText, { dev, apiUrl: undefined })).content_scripts as typeof walletPair).flatMap((s) => s.js);

    expect(files(false)).toEqual(["wallet-filter-main.js", "wallet-filter-bridge.js"]);
    expect(files(true)).toEqual(["wallet-filter-main.js", "wallet-filter-bridge.js", "service-clients-main.js", "service-clients-bridge.js"]);
    for (const dev of [false, true]) expect(listed(dev), `dev ${dev}`).toEqual(files(dev));
  });

  // the-icon-opens-the-panel-and-settings-is-the-extensions-page (owner C): no popup — the icon's click reaches the
  // service worker (action.onClicked), which opens the panel — and the settings are the extension's own page, in a tab.
  it("the toolbar icon has no popup, the settings page opens in a tab, and every page the manifest names is a page the build makes", () => {
    const action = cs.action as { default_popup?: string; default_title: string };
    const pages = Object.keys(import.meta.glob("../../extension/*.html")).map((p) => p.replace("../../extension/", ""));

    expect(action).not.toHaveProperty("default_popup");
    expect(cs.options_ui).toEqual({ page: "options.html", open_in_tab: true });
    expect((cs.side_panel as { default_path: string }).default_path).toBe("sidepanel.html");
    expect(pages.sort()).toEqual(["options.html", "sidepanel.html"]);
    // No new permission: an options page and the icon's click need none.
    expect(cs.permissions).toEqual(["sidePanel", "storage", "scripting"]);
    // Both copies keep it so.
    for (const dev of [false, true]) {
      const built = parse(builtManifestText(publicText, { dev, apiUrl: undefined }));
      expect(built.action, `dev ${dev}`).not.toHaveProperty("default_popup");
      expect(built.options_ui, `dev ${dev}`).toEqual({ page: "options.html", open_in_tab: true });
    }
  });

  it("only --mode development is the dev copy", () => {
    expect(isDevCopy("development")).toBe(true);
    for (const mode of ["production", "staging", "test", ""]) expect(isDevCopy(mode)).toBe(false);
  });

  it("the dev copy's service worker is dev.ts, the CS build's main.ts — both files there", () => {
    const entries = Object.keys(import.meta.glob("./entries/background/*.ts")).map((p) => `src/extension/${p.slice(2)}`);

    expect(backgroundEntry(true)).toBe("src/extension/entries/background/dev.ts");
    expect(backgroundEntry(false)).toBe("src/extension/entries/background/main.ts");
    expect(entries).toContain(backgroundEntry(true));
    expect(entries).toContain(backgroundEntry(false));
  });
});
